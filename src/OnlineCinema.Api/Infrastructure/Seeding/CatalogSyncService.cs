using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Features;
using OnlineCinema.Api.Infrastructure.KinoApi;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;
using OnlineCinema.Api.Infrastructure.Security;

namespace OnlineCinema.Api.Infrastructure.Seeding;

public sealed class CatalogSyncService(
    IServiceScopeFactory scopeFactory,
    IConfiguration configuration,
    ILogger<CatalogSyncService> logger) : BackgroundService
{
    public const string ChangesSyncKey = "kinoapi-changes";

    public static async Task EnsureDatabaseAndEnvAdminAsync(IServiceProvider services, ILogger logger, CancellationToken ct)
    {
        var db = services.GetRequiredService<CinemaDbContext>();
        await db.Database.EnsureCreatedAsync(ct);
        await db.EnsureExtendedSchemaAsync(ct);

        var hasAdmin = await db.Users.AnyAsync(u => u.Role == UserRole.Admin, ct);
        if (!hasAdmin)
        {
            var adminEmail = configurationOrEnv("ADMIN_EMAIL");
            var adminPass = configurationOrEnv("ADMIN_PASSWORD");
            if (!string.IsNullOrWhiteSpace(adminEmail) && !string.IsNullOrWhiteSpace(adminPass) && adminPass.Length >= 8)
            {
                var username = configurationOrEnv("ADMIN_USERNAME") ?? "admin";
                var displayName = configurationOrEnv("ADMIN_DISPLAY_NAME") ?? "Администратор";
                var emailLower = adminEmail.Trim().ToLowerInvariant();
                if (!await db.Users.AnyAsync(u => u.Email == emailLower || u.Username.ToLower() == username.ToLower(), ct))
                {
                    db.Users.Add(new User
                    {
                        Username = username.Trim(),
                        Email = emailLower,
                        DisplayName = displayName.Trim(),
                        PasswordHash = PasswordHasher.Hash(adminPass),
                        Role = UserRole.Admin
                    });
                    await db.SaveChangesAsync(ct);
                    logger.LogInformation("Initial administrator account created from environment variables.");
                }
            }
            else
            {
                logger.LogInformation("No administrator exists yet. Open /setup in the browser to create the initial admin.");
            }
        }

        string? configurationOrEnv(string key) =>
            services.GetRequiredService<IConfiguration>()[key];
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var enabled = configuration.GetValue("KinoApi:BootstrapEnabled", true);
        if (!enabled) return;

        await Task.Delay(TimeSpan.FromSeconds(1), stoppingToken);

        try
        {
            await RunBulkBootstrapIfNeededAsync(stoppingToken);
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
            await UnpublishUnwatchableStubsAsync(db, logger, stoppingToken);
            await DemoCommunitySeeder.SeedIfEnabledAsync(db, configuration, logger, stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            return;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Bulk bootstrap failed.");
        }

        // Periodic incremental cursor sync every 30 minutes
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(TimeSpan.FromMinutes(30), stoppingToken);
                await RunIncrementalCursorSyncAsync(stoppingToken);
                await PruneExpiredCacheAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Periodic KinoAPI incremental sync encountered an error.");
            }
        }
    }

    public async Task<int> RunBulkBootstrapIfNeededAsync(CancellationToken ct)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
        var kino = scope.ServiceProvider.GetRequiredService<IKinoApiClient>();
        var catalog = scope.ServiceProvider.GetRequiredService<CatalogService>();

        if (!kino.IsConfigured) return 0;

        var currentCount = await db.Titles.CountAsync(ct);
        if (currentCount >= 180)
        {
            logger.LogInformation("Catalog already has {Count} titles; skipping bulk bootstrap.", currentCount);
            return 0;
        }

        logger.LogInformation("Running fast bulk KinoAPI bootstrap (current titles: {Count})...", currentCount);

        var imported = 0;
        // 5 pages popular movies (250) + 3 pages popular TV (150) + 2 pages top rated KP classics (100) = ~10 API calls
        var batches = new (TitleKind Kind, string Sort, int? MinVotes, int Pages)[]
        {
            (TitleKind.Movie, "popularity", 1000, 5),
            (TitleKind.Series, "popularity", 300, 3),
            (TitleKind.Movie, "kinopoisk", 50000, 2)
        };

        foreach (var (kind, sort, minVotes, pages) in batches)
        {
            for (var p = 1; p <= pages; p++)
            {
                if (ct.IsCancellationRequested) break;
                var pageResult = await kino.BrowseTitlesAsync(kind, null, null, null, null, null, minVotes, sort, p, 50, ct);
                if (pageResult.Items.Count == 0) break;
                imported += await catalog.UpsertCardsBulkAsync(pageResult.Items, ct);
            }
        }

        // Feature top 4 titles that have crisp backdrops
        if (!await db.Titles.AnyAsync(t => t.IsFeatured, ct))
        {
            var featured = await db.Titles
                .Where(t => t.BackdropUrl != null && t.PosterUrl != null)
                .OrderByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? 0)
                .Take(4)
                .ToListAsync(ct);
            foreach (var f in featured) f.IsFeatured = true;
            await db.SaveChangesAsync(ct);
        }

        // Initialize SyncState cursor if empty
        if (!await db.SyncStates.AnyAsync(s => s.Id == ChangesSyncKey, ct))
        {
            var latestChanges = await kino.GetChangesAsync(null, 50, ct);
            db.SyncStates.Add(new SyncState
            {
                Id = ChangesSyncKey,
                Cursor = latestChanges.NextCursor,
                LastSyncedAt = DateTimeOffset.UtcNow,
                LastBatchCount = 0,
                TotalSyncedTitles = imported
            });
            await db.SaveChangesAsync(ct);
        }

        logger.LogInformation("Bulk KinoAPI bootstrap complete: +{Imported} new/updated titles.", imported);
        return imported;
    }

    public static async Task<int> UnpublishUnwatchableStubsAsync(CinemaDbContext db, ILogger logger, CancellationToken ct)
    {
        var stubs = await db.Titles
            .Where(t =>
                t.Source == TitleSource.KinoApi &&
                !t.ManualOverride &&
                t.IsPublished &&
                t.KinopoiskId == null &&
                t.CustomVideoPath == null &&
                t.CustomHlsPlaylistPath == null)
            .ToListAsync(ct);

        if (stubs.Count == 0) return 0;

        foreach (var s in stubs)
            s.IsPublished = false;

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Unpublished {Count} unwatchable no-KinopoiskId stub titles.", stubs.Count);
        return stubs.Count;
    }

    public static Task EnsureInitialArticlesAsync(CinemaDbContext db, ILogger logger, CancellationToken ct) =>
        DemoCommunitySeeder.EnsureEditorialArticlesAsync(db, logger, ct);

    public async Task<(int UpdatedCount, string? NextCursor)> RunIncrementalCursorSyncAsync(CancellationToken ct)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
        var kino = scope.ServiceProvider.GetRequiredService<IKinoApiClient>();
        var catalog = scope.ServiceProvider.GetRequiredService<CatalogService>();

        if (!kino.IsConfigured) return (0, null);

        var state = await db.SyncStates.SingleOrDefaultAsync(s => s.Id == ChangesSyncKey, ct);
        if (state is null)
        {
            state = new SyncState { Id = ChangesSyncKey };
            db.SyncStates.Add(state);
            await db.SaveChangesAsync(ct);
        }

        var updatedTotal = 0;
        var cursor = state.Cursor;

        // Fetch up to 2 change pages per run (max 1000 changes)
        for (var i = 0; i < 2; i++)
        {
            var changes = await kino.GetChangesAsync(cursor, 500, ct);
            if (changes.Items.Count == 0)
            {
                if (!string.IsNullOrWhiteSpace(changes.NextCursor)) cursor = changes.NextCursor;
                break;
            }

            var tmdbIds = changes.Items.Where(c => c.TmdbId.HasValue).Select(c => c.TmdbId!.Value).Distinct().ToList();
            var kpIds = changes.Items.Where(c => c.KinopoiskId.HasValue).Select(c => c.KinopoiskId!.Value).Distinct().ToList();

            var localToRefresh = await db.Titles
                .AsNoTracking()
                .Where(t => !t.ManualOverride && (
                    (t.TmdbId.HasValue && tmdbIds.Contains(t.TmdbId.Value)) ||
                    (t.KinopoiskId.HasValue && kpIds.Contains(t.KinopoiskId.Value))))
                .Select(t => new { t.TmdbId, t.KinopoiskId, t.Kind })
                .ToListAsync(ct);

            if (localToRefresh.Count > 0)
            {
                var lookupItems = localToRefresh
                    .Select(x => x.TmdbId.HasValue
                        ? new KinoBatchLookupItem("tmdb", x.TmdbId.Value.ToString(), x.Kind)
                        : new KinoBatchLookupItem("kinopoisk", x.KinopoiskId!.Value.ToString(), x.Kind))
                    .ToList();

                foreach (var chunk in lookupItems.Chunk(50))
                {
                    var cards = await kino.GetBatchTitlesAsync(chunk, ct);
                    updatedTotal += await catalog.UpsertCardsBulkAsync(cards, ct);
                }
            }

            cursor = changes.NextCursor ?? cursor;
            if (!changes.HasMore) break;
        }

        state.Cursor = cursor;
        state.LastSyncedAt = DateTimeOffset.UtcNow;
        state.LastBatchCount = updatedTotal;
        state.TotalSyncedTitles += updatedTotal;
        state.LastError = null;
        await db.SaveChangesAsync(ct);

        return (updatedTotal, cursor);
    }

    private async Task PruneExpiredCacheAsync(CancellationToken ct)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
        var now = DateTimeOffset.UtcNow;
        await db.KinoApiCacheEntries.Where(e => e.ExpiresAt <= now).ExecuteDeleteAsync(ct);
    }
}
