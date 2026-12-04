using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Features;
using OnlineCinema.Api.Infrastructure.KinoApi;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;
using OnlineCinema.Api.Infrastructure.Security;

namespace OnlineCinema.Api.Infrastructure.Seeding;

public sealed class CatalogBootstrapService(
    IServiceScopeFactory scopeFactory,
    IConfiguration configuration,
    ILogger<CatalogBootstrapService> logger) : BackgroundService
{
    public static async Task EnsureDatabaseAndUsersAsync(IServiceProvider services, CancellationToken ct)
    {
        var db = services.GetRequiredService<CinemaDbContext>();
        await db.Database.EnsureCreatedAsync(ct);

        if (!await db.Users.AnyAsync(ct))
        {
            db.Users.AddRange(
                new User
                {
                    Username = "admin",
                    Email = "admin@onlinecinema.local",
                    DisplayName = "Редактор Кинотеки",
                    PasswordHash = PasswordHasher.Hash("Admin123!"),
                    Role = UserRole.Admin
                },
                new User
                {
                    Username = "viewer",
                    Email = "viewer@onlinecinema.local",
                    DisplayName = "Алексей Соколов",
                    PasswordHash = PasswordHasher.Hash("Viewer123!"),
                    Role = UserRole.User
                });
            await db.SaveChangesAsync(ct);
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var enabled = configuration.GetValue("KinoApi:BootstrapEnabled", true);
        if (!enabled) return;

        // Small delay so HTTP server and /health/ready respond immediately
        await Task.Delay(TimeSpan.FromSeconds(1), stoppingToken);

        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
            var kino = scope.ServiceProvider.GetRequiredService<IKinoApiClient>();
            var catalog = scope.ServiceProvider.GetRequiredService<CatalogService>();

            if (!kino.IsConfigured)
            {
                logger.LogInformation("KINO_LIVE_API is not configured; skipping KinoAPI bootstrap seed.");
                return;
            }

            if (await db.Titles.AnyAsync(stoppingToken))
            {
                logger.LogInformation("Catalog already populated; skipping bootstrap.");
                return;
            }

            logger.LogInformation("Bootstrapping initial catalog from KinoAPI...");

            var plan = new (string Slug, int Count)[]
            {
                ("top250-movies", 14),
                ("top250-tv", 8),
                ("popular-movies", 6),
                ("popular-tv", 4)
            };

            var materializedIds = new List<int>();
            foreach (var (slug, count) in plan)
            {
                if (stoppingToken.IsCancellationRequested) break;
                var col = await kino.GetCollectionAsync(slug, 1, count, stoppingToken);
                foreach (var card in col.Items)
                {
                    if (stoppingToken.IsCancellationRequested) break;
                    var lookup = card.BestLookup();
                    if (lookup is null) continue;
                    try
                    {
                        var loadDetails = materializedIds.Count < 8;
                        var detail = await catalog.MaterializeFromKinoAsync(
                            lookup.Value.Source,
                            lookup.Value.ExternalId,
                            card.Kind,
                            importEpisodes: loadDetails && card.Kind == TitleKind.Series,
                            forceRefresh: false,
                            userId: null,
                            stoppingToken);
                        materializedIds.Add(detail.Id);
                    }
                    catch (Exception ex) when (ex is not OperationCanceledException)
                    {
                        logger.LogWarning("Failed to materialize bootstrap title {Title}: {Msg}", card.TitleRu, ex.Message);
                    }
                }
            }

            // Feature first 3 titles with backdrop & add sample viewer engagement
            var featuredCandidates = await db.Titles
                .OrderByDescending(t => t.BackdropUrl != null && t.PosterUrl != null)
                .ThenByDescending(t => t.KinopoiskRating ?? 0)
                .Take(3)
                .ToListAsync(stoppingToken);
            foreach (var t in featuredCandidates)
                t.IsFeatured = true;

            var viewer = await db.Users.FirstOrDefaultAsync(u => u.Username == "viewer", stoppingToken);
            var seededTitles = await db.Titles.OrderBy(t => t.Id).Take(6).ToListAsync(stoppingToken);
            var rnd = new Random(42);
            foreach (var t in seededTitles)
            {
                var views = rnd.Next(14, 95);
                t.ViewCount = views;
                for (var i = 0; i < Math.Min(views, 8); i++)
                {
                    db.TitleViewEvents.Add(new TitleViewEvent
                    {
                        TitleId = t.Id,
                        UserId = viewer?.Id,
                        ViewedAt = DateTimeOffset.UtcNow.AddDays(-rnd.Next(0, 20))
                    });
                }
            }

            if (viewer is not null && seededTitles.Count >= 2)
            {
                var lib = scope.ServiceProvider.GetRequiredService<LibraryService>();
                await lib.SetRatingAsync(viewer.Id, seededTitles[0].Id, 9, stoppingToken);
                await lib.SetRatingAsync(viewer.Id, seededTitles[1].Id, 8, stoppingToken);
                await lib.SetStatusAsync(viewer.Id, seededTitles[0].Id, "Favorite", stoppingToken);
                await lib.SetStatusAsync(viewer.Id, seededTitles[1].Id, "Planned", stoppingToken);
                await lib.AddCommentAsync(
                    viewer.Id,
                    seededTitles[0].Id,
                    null,
                    "Отличная постановка и темп — смотрится на одном дыхании.",
                    false,
                    stoppingToken);
            }

            await db.SaveChangesAsync(stoppingToken);
            logger.LogInformation("KinoAPI bootstrap finished: {Count} titles ready.", materializedIds.Count);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Error during KinoAPI catalog bootstrap.");
        }
    }
}
