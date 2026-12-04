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
            await EnsureInitialArticlesAsync(db, logger, stoppingToken);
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

    public static async Task EnsureInitialArticlesAsync(CinemaDbContext db, ILogger logger, CancellationToken ct)
    {
        if (await db.Articles.AnyAsync(ct)) return;

        var author = await db.Users
            .OrderByDescending(u => u.Role == UserRole.Admin)
            .ThenBy(u => u.Id)
            .FirstOrDefaultAsync(ct);
        if (author is null) return;

        var sampleTitles = await db.Titles.AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Where(t => t.IsPublished && t.BackdropUrl != null)
            .OrderByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? 0)
            .Take(80)
            .ToListAsync(ct);

        if (sampleTitles.Count == 0) return;

        var topMovies = sampleTitles.Where(t => t.Kind == TitleKind.Movie).Take(6).ToList();
        var topSeries = sampleTitles.Where(t => t.Kind == TitleKind.Series).Take(6).ToList();
        var sciFi = sampleTitles
            .Where(t => t.TitleGenres.Any(g => g.Genre.Name.Contains("фантастик", StringComparison.OrdinalIgnoreCase) || g.Genre.Name.Contains("триллер", StringComparison.OrdinalIgnoreCase)))
            .Take(6)
            .ToList();
        var classics = sampleTitles
            .Where(t => t.ReleaseYear is >= 1990 and <= 2010)
            .Take(6)
            .ToList();

        var now = DateTimeOffset.UtcNow;
        var seedArticles = new (string Slug, string Title, string Summary, string Category, string Html, List<Title> Linked, int DaysAgo)[]
        {
            (
                "kak-sobrat-idealnyj-kinovecher",
                "Как собрать идеальный киновечер: гид по жанрам и настроениям",
                "Почему компании друзей сложно договориться о фильме и как система совместного подбора решает этот спор за пару кликов.",
                "editorial",
                """
                <p>Выбор фильма в компании часто занимает больше времени, чем сам просмотр. Чтобы вечер не превратился в бесконечное пролистывание каталога, достаточно разделить предпочтения на три простых критерия: общее настроение, предельная длительность и жанры-исключения.</p>
                <h2>С чего начать подбор</h2>
                <p>Откройте раздел «Кино на вечер» и создайте комнату с приглашением по ссылке. Каждый участник отмечает только один-два желаемых жанра и то, что точно не хочется смотреть сегодня.</p>
                <blockquote>Главное правило хорошего киновечера — сначала убрать неподходящее, а уже потом выбирать лучшее из оставшегося.</blockquote>
                <ul>
                  <li>Для уютного вечера подойдут комедии, приключения и семейное кино до 120 минут.</li>
                  <li>Для динамики — триллеры, детективы и фантастика с рейтингом от 7.5.</li>
                  <li>Спорные новинки лучше оставить для сольного просмотра или отложить в «В планы».</li>
                </ul>
                """,
                sciFi.Count > 0 ? sciFi : topMovies,
                1
            ),
            (
                "zolotoj-fond-serialov",
                "Золотой фонд сериалов: шоу, которые изменили телевидение",
                "От культовых ситкомов 90-х до масштабных драматических саг: подборка сериалов, к которым хочется возвращаться.",
                "selection",
                """
                <p>Хороший сериал держится не только на громкой завязке, но и на ритме внутри каждого сезона. В нашей редакции собраны шоу, которые выдержали проверку временем и отлично смотрятся и в первом, и в пятом сезоне.</p>
                <h2>Почему мы пересматриваем проверенные сезоны</h2>
                <p>Сильные ансамбли персонажей и чёткая драматургия позволяют быстро вернуться в историю с любой серии. В карточке каждого сериала на Кинотеке вы можете переключаться между сезонами прямо возле плеера и сохранять прогресс по каждой серии.</p>
                """,
                topSeries.Count > 0 ? topSeries : topMovies,
                3
            ),
            (
                "glavnye-nakhodki-kataloga",
                "Главные находки каталога: что посмотреть в первую очередь",
                "Свежий разбор самых высоко оценённых фильмов и сериалов каталога по версиям зрителей Кинопоиска и IMDb.",
                "news",
                """
                <p>Гибридный каталог Кинотеки объединяет проверенную базу редакции с полной витриной Kino API. Мы отобрали несколько ярких лент с высокими зрительскими оценками, которые стоит добавить в список «В планах» уже на этих выходных.</p>
                <h2>На что обратить внимание</h2>
                <p>Используйте быстрый поиск <strong>⌘K</strong> или фильтры в каталоге по рейтингу и стране, а понравившиеся карточки добавляйте в библиотеку одной кнопкой прямо с постера.</p>
                """,
                topMovies,
                5
            ),
            (
                "pochemu-klassika-90h-i-2000h-ne-stareet",
                "Почему кино 90-х и 2000-х до сих пор держит зрителя сильнее блокбастеров",
                "Разбираем магию практических эффектов, живых диалогов и камерной режиссуры на примере ключевых лент рубежа веков.",
                "review",
                """
                <p>Конец девяностых и двухтысячные подарили кинематографу редкий баланс авторского высказывания и большого зрительского кино. В этих фильмах почти нет лишнего визуального шума — каждая сцена работает на характер и напряжение.</p>
                <h2>Секрет долговечности</h2>
                <p>Когда сценарий опирается на конфликт характеров, а не только на масштаб графики, фильм остаётся актуальным спустя двадцать и тридцать лет. Ниже — несколько эталонных картин эпохи, доступных в нашем каталоге.</p>
                """,
                classics.Count > 0 ? classics : topMovies,
                8
            )
        };

        foreach (var (slug, title, summary, category, html, linked, daysAgo) in seedArticles)
        {
            var cover = linked.FirstOrDefault(x => !string.IsNullOrWhiteSpace(x.BackdropUrl))?.BackdropUrl
                ?? sampleTitles.FirstOrDefault()?.BackdropUrl;

            var article = new Article
            {
                Slug = slug,
                Title = title,
                Summary = summary,
                Category = category,
                CoverUrl = cover,
                ContentHtml = html.Trim(),
                AuthorId = author.Id,
                IsPublished = true,
                PublishedAt = now.AddDays(-daysAgo),
                CreatedAt = now.AddDays(-daysAgo),
                UpdatedAt = now.AddDays(-daysAgo)
            };
            db.Articles.Add(article);
            await db.SaveChangesAsync(ct);

            foreach (var t in linked.Take(5).DistinctBy(x => x.Id))
            {
                db.ArticleTitles.Add(new ArticleTitle
                {
                    ArticleId = article.Id,
                    TitleId = t.Id
                });
            }
            await db.SaveChangesAsync(ct);
        }

        logger.LogInformation("Seeded {Count} initial editorial articles.", seedArticles.Length);
    }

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
