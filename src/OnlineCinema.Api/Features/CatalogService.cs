using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Infrastructure.KinoApi;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Features;

public sealed record MaterializeTitleRequest(
    string Source,
    string ExternalId,
    string? Kind);

public sealed class CatalogService(
    CinemaDbContext db,
    IKinoApiClient kinoApi,
    ILogger<CatalogService> logger)
{
    public async Task<object> GetStatusAsync(CancellationToken ct)
    {
        var total = await db.Titles.CountAsync(ct);
        var movies = await db.Titles.CountAsync(t => t.Kind == TitleKind.Movie, ct);
        var series = await db.Titles.CountAsync(t => t.Kind == TitleKind.Series, ct);
        var manual = await db.Titles.CountAsync(t => t.Source == TitleSource.Manual, ct);
        var kinoStats = await kinoApi.GetKinoStatsAsync(ct);

        return new
        {
            kinoApiConfigured = kinoApi.IsConfigured,
            totalTitles = total,
            moviesCount = movies,
            seriesCount = series,
            manualCount = manual,
            kinoMetrics = kinoApi.GetMetrics(),
            kinoStats = kinoStats?["data"]
        };
    }

    public async Task<object> GetFiltersAsync(CancellationToken ct)
    {
        var localGenres = await db.Genres
            .Select(g => new { name = g.Name, titles = g.TitleGenres.Count })
            .OrderByDescending(x => x.titles)
            .ThenBy(x => x.name)
            .ToListAsync(ct);

        var localYears = await db.Titles
            .Where(t => t.IsPublished && t.ReleaseYear != null)
            .GroupBy(t => t.ReleaseYear!.Value)
            .Select(g => new { year = g.Key, titles = g.Count() })
            .OrderByDescending(x => x.year)
            .ToListAsync(ct);

        var allCountries = await db.Titles
            .Where(t => t.IsPublished)
            .Select(t => t.Countries)
            .ToListAsync(ct);

        var localCountries = allCountries
            .SelectMany(c => c)
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .GroupBy(c => c, StringComparer.OrdinalIgnoreCase)
            .Select(g => new { name = g.Key, titles = g.Count() })
            .OrderByDescending(x => x.titles)
            .ToList();

        var kinoFilters = kinoApi.IsConfigured
            ? await kinoApi.GetFiltersAsync(ct)
            : new KinoFiltersData([], [], []);

        return new
        {
            localGenres,
            localCountries,
            localYears,
            kinoGenres = kinoFilters.Genres.Take(40),
            kinoCountries = kinoFilters.Countries.Take(40)
        };
    }

    public async Task<PagedResponse<TitleSummaryDto>> BrowseUnifiedAsync(
        string scope,
        string? q,
        string? kind,
        string? genre,
        string? country,
        int? yearFrom,
        int? yearTo,
        decimal? minRating,
        string? sort,
        int page,
        int pageSize,
        int? currentUserId,
        bool includeUnpublished,
        bool includeAll = false,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 50);

        if (scope.Equals("local", StringComparison.OrdinalIgnoreCase) ||
            scope.Equals("manual", StringComparison.OrdinalIgnoreCase) ||
            !kinoApi.IsConfigured)
        {
            var srcFilter = scope.Equals("manual", StringComparison.OrdinalIgnoreCase) ? "manual" : null;
            return await QueryLocalTitlesAsync(
                q, kind, genre, country, yearFrom, yearTo, minRating, srcFilter, sort, page, pageSize,
                currentUserId, includeUnpublished, includeAll, ct);
        }

        // Unified infinite stream powered by KinoAPI + local DB enrichment & manual card injection
        TitleKind? kKind = kind?.ToLowerInvariant() switch
        {
            "movie" => TitleKind.Movie,
            "series" or "tv" => TitleKind.Series,
            _ => null
        };

        KinoPagedResult<KinoTitleCard> remote;
        List<KinoTitleCard> remoteItems;
        if (!string.IsNullOrWhiteSpace(q))
        {
            remote = await kinoApi.SearchTitlesAsync(q, kKind, page, pageSize, ct);
            remoteItems = remote.Items;
        }
        else
        {
            var kinoSort = sort switch
            {
                "year" => "year",
                "rating" => "kinopoisk",
                "newest" => "updated",
                _ => "popularity"
            };
            int? minVotes = !includeAll ? (minRating.HasValue ? 200 : 500) : null;
            remote = await kinoApi.BrowseTitlesAsync(
                kKind, genre, country, yearFrom, yearTo, minRating, minVotes, kinoSort, page, pageSize, ct);
            if (!includeAll)
            {
                var watchable = remote.Items.Where(IsWatchableCatalogCard).ToList();
                remoteItems = watchable.Count > 0 ? watchable : remote.Items;
            }
            else
            {
                remoteItems = remote.Items;
            }
        }

        var enriched = await EnrichCardsAsync(remoteItems, currentUserId, ct);

        // On page 1, inject matching manual editorial cards at the top if they match filters
        if (page == 1)
        {
            var manual = await QueryLocalTitlesAsync(
                q, kind, genre, country, yearFrom, yearTo, minRating, "manual", sort, 1, 6,
                currentUserId, includeUnpublished, true, ct);
            if (manual.Items.Count > 0)
            {
                var seenIds = enriched.Where(x => x.LocalId.HasValue).Select(x => x.LocalId!.Value).ToHashSet();
                var toPrepend = manual.Items.Where(m => m.LocalId.HasValue && !seenIds.Contains(m.LocalId.Value)).ToList();
                if (toPrepend.Count > 0)
                    enriched.InsertRange(0, toPrepend);
            }
        }

        return new(enriched, remote.Total, page, pageSize, remote.HasNext);
    }

    public async Task<PagedResponse<TitleSummaryDto>> QueryLocalTitlesAsync(
        string? q,
        string? kind,
        string? genre,
        string? country,
        int? yearFrom,
        int? yearTo,
        decimal? minRating,
        string? source,
        string? sort,
        int page,
        int pageSize,
        int? currentUserId,
        bool includeUnpublished,
        bool includeAll = false,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 60);

        var query = db.Titles
            .AsNoTracking()
            .Include(t => t.TitleGenres)
            .ThenInclude(tg => tg.Genre)
            .AsQueryable();

        if (!includeUnpublished)
            query = query.Where(t => t.IsPublished);

        if (!includeAll && !includeUnpublished && string.IsNullOrWhiteSpace(q) &&
            !string.Equals(source, "manual", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(t =>
                t.Source == TitleSource.Manual ||
                t.ManualOverride ||
                t.KinopoiskId != null ||
                t.CustomVideoPath != null ||
                t.CustomHlsPlaylistPath != null);
        }

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(t =>
                t.TitleRu.ToLower().Contains(term) ||
                (t.TitleOriginal != null && t.TitleOriginal.ToLower().Contains(term)));
        }

        if (kind?.Equals("movie", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Kind == TitleKind.Movie);
        else if (kind?.Equals("series", StringComparison.OrdinalIgnoreCase) == true ||
                 kind?.Equals("tv", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Kind == TitleKind.Series);

        if (!string.IsNullOrWhiteSpace(genre))
        {
            var gLower = genre.Trim().ToLower();
            query = query.Where(t => t.TitleGenres.Any(tg => tg.Genre.Name.ToLower() == gLower));
        }

        if (yearFrom.HasValue) query = query.Where(t => t.ReleaseYear >= yearFrom.Value);
        if (yearTo.HasValue) query = query.Where(t => t.ReleaseYear <= yearTo.Value);

        if (minRating.HasValue)
        {
            var r = minRating.Value;
            query = query.Where(t =>
                (t.KinopoiskRating ?? 0) >= r ||
                (t.ImdbRating ?? 0) >= r ||
                (t.LocalRatingCount > 0 && t.LocalRatingAvg >= r));
        }

        if (source?.Equals("manual", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Source == TitleSource.Manual);
        else if (source?.Equals("kinoapi", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Source == TitleSource.KinoApi);

        if (!string.IsNullOrWhiteSpace(country))
        {
            var all = await query.ToListAsync(ct);
            var filtered = all
                .Where(t => t.Countries.Any(c => c.Equals(country.Trim(), StringComparison.OrdinalIgnoreCase)))
                .ToList();
            var sortedMem = ApplyMemorySort(filtered, sort);
            var totalMem = sortedMem.Count;
            var pageItems = sortedMem.Skip((page - 1) * pageSize).Take(pageSize).ToList();
            var dtos = await MapLocalWithStatusesAsync(pageItems, currentUserId, ct);
            return new(dtos, totalMem, page, pageSize, page * pageSize < totalMem);
        }

        query = sort switch
        {
            "year" => query.OrderByDescending(t => t.ReleaseYear ?? 0).ThenByDescending(t => t.KinopoiskRating ?? 0),
            "rating" => query.OrderByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg).ThenByDescending(t => t.ViewCount),
            "views" => query.OrderByDescending(t => t.ViewCount).ThenByDescending(t => t.KinopoiskRating ?? 0),
            "newest" => query.OrderByDescending(t => t.CreatedAt),
            _ => query.OrderByDescending(t => t.IsFeatured)
                .ThenByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg)
                .ThenByDescending(t => t.ViewCount)
        };

        var total = await query.CountAsync(ct);
        var items = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        var mapped = await MapLocalWithStatusesAsync(items, currentUserId, ct);
        return new(mapped, total, page, pageSize, page * pageSize < total);
    }

    public async Task<List<SuggestResponseItem>> GetSuggestAsync(string query, string? kind, CancellationToken ct)
    {
        var term = query.Trim();
        if (term.Length < 2) return [];

        TitleKind? kKind = kind?.ToLowerInvariant() switch
        {
            "movie" => TitleKind.Movie,
            "series" or "tv" => TitleKind.Series,
            _ => null
        };

        var local = await db.Titles.AsNoTracking()
            .Where(t => t.IsPublished && (t.TitleRu.ToLower().Contains(term.ToLower()) ||
                                          (t.TitleOriginal != null && t.TitleOriginal.ToLower().Contains(term.ToLower()))))
            .OrderByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? 0)
            .Take(5)
            .Select(t => new
            {
                t.Id,
                t.TmdbId,
                t.Kind,
                t.TitleRu,
                t.TitleOriginal,
                t.ReleaseYear,
                t.PosterUrl,
                Rating = t.KinopoiskRating ?? t.ImdbRating
            })
            .ToListAsync(ct);

        var result = local.Select(l => new SuggestResponseItem(
            l.Id,
            l.TmdbId ?? 0,
            l.Kind == TitleKind.Series ? "series" : "movie",
            l.TitleRu,
            l.TitleOriginal,
            l.ReleaseYear,
            MediaUrlHelper.ToDisplayUrl(l.PosterUrl),
            l.Rating)).ToList();

        if (!kinoApi.IsConfigured) return result;

        var remote = await kinoApi.GetSuggestAsync(term, kKind, 8, ct);
        var tmdbIds = remote.Select(r => r.TmdbId).ToList();
        var localMap = await db.Titles.AsNoTracking()
            .Where(t => t.TmdbId.HasValue && tmdbIds.Contains(t.TmdbId.Value))
            .Select(t => new { t.Id, t.TmdbId, t.Kind })
            .ToListAsync(ct);

        foreach (var r in remote)
        {
            var match = localMap.FirstOrDefault(m => m.TmdbId == r.TmdbId && m.Kind == r.Kind);
            if (match is not null && result.Any(x => x.LocalId == match.Id)) continue;
            result.Add(new SuggestResponseItem(
                match?.Id,
                r.TmdbId,
                r.Kind == TitleKind.Series ? "series" : "movie",
                r.TitleRu,
                r.TitleOriginal,
                r.Year,
                MediaUrlHelper.ToDisplayUrl(r.PosterUrl),
                r.Rating));
        }

        return result.Take(12).ToList();
    }

    public async Task<LiveSearchResponse> LiveSearchAsync(string q, string? kind, int? currentUserId, CancellationToken ct)
    {
        var local = await QueryLocalTitlesAsync(q, kind, null, null, null, null, null, null, "rating", 1, 12, currentUserId, false, true, ct);
        if (!kinoApi.IsConfigured || string.IsNullOrWhiteSpace(q))
            return new(local.Items, [], kinoApi.IsConfigured);

        TitleKind? k = kind?.ToLowerInvariant() switch
        {
            "movie" => TitleKind.Movie,
            "series" or "tv" => TitleKind.Series,
            _ => null
        };

        var remote = await kinoApi.SearchTitlesAsync(q, k, 1, 20, ct);
        var enriched = await EnrichCardsAsync(remote.Items, currentUserId, ct);
        return new(local.Items, enriched, true);
    }

    public async Task<PagedResponse<TitleSummaryDto>> GetCollectionAsync(string slug, int page, int limit, int? currentUserId, CancellationToken ct)
    {
        var remote = await kinoApi.GetCollectionAsync(slug, page, limit, ct);
        var sourceItems = remote.Items;
        if (slug.Equals("latest", StringComparison.OrdinalIgnoreCase))
        {
            var watchable = sourceItems.Where(IsWatchableCatalogCard).ToList();
            if (watchable.Count >= 6) sourceItems = watchable;
        }
        var enriched = await EnrichCardsAsync(sourceItems, currentUserId, ct);
        return new(enriched, remote.Total, remote.Page, remote.Limit, remote.HasNext);
    }

    public async Task<PagedResponse<TitleSummaryDto>> GetAnimeAsync(int page, int limit, int? currentUserId, CancellationToken ct)
    {
        var remote = await kinoApi.GetAnimeAsync(page, limit, ct);
        var enriched = await EnrichCardsAsync(remote.Items, currentUserId, ct);
        return new(enriched, remote.Total, remote.Page, remote.Limit, remote.HasNext);
    }

    public async Task<PagedResponse<TitleSummaryDto>> GetCalendarAsync(string? kind, int page, int limit, int? currentUserId, CancellationToken ct)
    {
        page = Math.Clamp(page, 1, 4);
        limit = Math.Clamp(limit, 1, 50);
        TitleKind? k = kind?.ToLowerInvariant() switch
        {
            "movie" => TitleKind.Movie,
            "series" or "tv" => TitleKind.Series,
            _ => null
        };
        var (startOffset, endOffset) = page switch
        {
            1 => (-7, 30),
            2 => (31, 75),
            3 => (76, 135),
            _ => (136, 210)
        };
        var now = DateTimeOffset.UtcNow;
        var from = now.AddDays(startOffset).ToString("yyyy-MM-dd");
        var to = now.AddDays(endOffset).ToString("yyyy-MM-dd");
        var remote = await kinoApi.GetCalendarAsync(from, to, k, limit, ct);
        var sourceItems = remote.Items;
        var watchable = sourceItems.Where(IsWatchableCatalogCard).ToList();
        if (watchable.Count >= 6) sourceItems = watchable;
        var enriched = await EnrichCardsAsync(sourceItems, currentUserId, ct);
        var hasMore = page < 4 && enriched.Count > 0;
        var total = hasMore ? Math.Max(remote.Total, page * limit + 1) : (page - 1) * limit + enriched.Count;
        return new(enriched, total, page, limit, hasMore);
    }

    private static bool IsWatchableCatalogCard(KinoTitleCard c) =>
        c.KinopoiskId.HasValue ||
        (c.KinopoiskRating.HasValue && c.KinopoiskRating.Value > 0m) ||
        (HasCyrillic(c.TitleRu) && (c.ImdbRating ?? c.TmdbRating ?? 0m) >= 5.5m);

    private static bool HasCyrillic(string? text) =>
        !string.IsNullOrEmpty(text) && text.Any(ch => ch is >= '\u0400' and <= '\u04FF');

    public async Task<List<TitleSummaryDto>> GetSimilarTitlesAsync(int titleId, int? currentUserId, CancellationToken ct)
    {
        var title = await db.Titles.AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .SingleOrDefaultAsync(t => t.Id == titleId, ct);
        if (title is null) return [];

        if (title.TmdbId.HasValue && kinoApi.IsConfigured)
        {
            var sim = await kinoApi.GetSimilarAsync(title.Kind, title.TmdbId.Value, 12, ct);
            if (sim.Count == 0)
                sim = await kinoApi.GetRecommendationsAsync(title.Kind, title.TmdbId.Value, 12, ct);
            if (sim.Count > 0)
                return await EnrichCardsAsync(sim, currentUserId, ct);
        }

        // Local genre fallback
        var genreIds = title.TitleGenres.Select(tg => tg.GenreId).ToList();
        var candidates = await db.Titles.AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Where(t => t.IsPublished && t.Id != titleId && t.TitleGenres.Any(tg => genreIds.Contains(tg.GenreId)))
            .OrderByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg)
            .Take(12)
            .ToListAsync(ct);

        return await MapLocalWithStatusesAsync(candidates, currentUserId, ct);
    }

    public async Task<KinoSkipMarkers?> GetSkipMarkersAsync(int titleId, int? season, int? episode, CancellationToken ct)
    {
        if (!kinoApi.IsConfigured) return null;
        var title = await db.Titles.AsNoTracking()
            .Where(t => t.Id == titleId)
            .Select(t => new { t.TmdbId, t.KinopoiskId, t.ImdbId, t.Kind })
            .SingleOrDefaultAsync(ct);
        if (title is null) return null;

        if (title.TmdbId.HasValue)
            return await kinoApi.GetSkipMarkersAsync("tmdb", title.TmdbId.Value.ToString(), title.Kind, season, episode, ct);
        if (title.KinopoiskId.HasValue)
            return await kinoApi.GetSkipMarkersAsync("kinopoisk", title.KinopoiskId.Value.ToString(), title.Kind, season, episode, ct);
        if (!string.IsNullOrWhiteSpace(title.ImdbId))
            return await kinoApi.GetSkipMarkersAsync("imdb", title.ImdbId, title.Kind, season, episode, ct);
        return null;
    }

    public async Task<List<TitleSummaryDto>> GetPersonalizedPicksAsync(int userId, CancellationToken ct)
    {
        var userLikedTitleIds = await db.UserRatings.AsNoTracking()
            .Where(r => r.UserId == userId && r.Score >= 7)
            .Select(r => r.TitleId)
            .Concat(db.UserLibraryEntries.AsNoTracking()
                .Where(e => e.UserId == userId && (e.Status == LibraryStatus.Favorite || e.Status == LibraryStatus.Completed))
                .Select(e => e.TitleId))
            .Distinct()
            .ToListAsync(ct);

        if (userLikedTitleIds.Count == 0) return [];

        var preferredGenreIds = await db.TitleGenres.AsNoTracking()
            .Where(tg => userLikedTitleIds.Contains(tg.TitleId))
            .GroupBy(tg => tg.GenreId)
            .OrderByDescending(g => g.Count())
            .Take(4)
            .Select(g => g.Key)
            .ToListAsync(ct);

        var excludedIds = await db.UserLibraryEntries.AsNoTracking()
            .Where(e => e.UserId == userId)
            .Select(e => e.TitleId)
            .ToListAsync(ct);

        var picks = await db.Titles.AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Where(t => t.IsPublished && !excludedIds.Contains(t.Id) &&
                        t.TitleGenres.Any(tg => preferredGenreIds.Contains(tg.GenreId)))
            .OrderByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg)
            .Take(12)
            .ToListAsync(ct);

        return await MapLocalWithStatusesAsync(picks, userId, ct);
    }

    public async Task<object> GetFeaturedHomeAsync(int? currentUserId, CancellationToken ct)
    {
        var titles = await db.Titles
            .AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Where(t => t.IsPublished)
            .OrderByDescending(t => t.IsFeatured)
            .ThenByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg)
            .ThenByDescending(t => t.ViewCount)
            .Take(36)
            .ToListAsync(ct);

        // Curate up to 5 spotlights with distinct backdrops, preferring widescreen cinematic movies first
        var spotlightEntities = titles
            .Where(t => !string.IsNullOrWhiteSpace(t.BackdropUrl) && !string.IsNullOrWhiteSpace(t.PosterUrl))
            .OrderByDescending(t => t.Kind == TitleKind.Movie)
            .ThenByDescending(t => (t.RuntimeMinutes ?? 90) >= 60)
            .ThenByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg)
            .ThenByDescending(t => t.ViewCount)
            .DistinctBy(t => t.BackdropUrl)
            .Take(5)
            .ToList();

        if (spotlightEntities.Count == 0 && titles.Count > 0)
            spotlightEntities = titles.Take(1).ToList();

        var recentManual = await db.Titles
            .AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Where(t => t.IsPublished && t.Source == TitleSource.Manual)
            .OrderByDescending(t => t.CreatedAt)
            .Take(10)
            .ToListAsync(ct);

        var combinedForMap = spotlightEntities
            .Concat(titles)
            .DistinctBy(t => t.Id)
            .ToList();

        var mappedAll = await MapLocalWithStatusesAsync(combinedForMap, currentUserId, ct);
        var mappedById = mappedAll.Where(x => x.LocalId.HasValue).ToDictionary(x => x.LocalId!.Value);

        var spotlightDtos = spotlightEntities
            .Select(e => mappedById.GetValueOrDefault(e.Id))
            .Where(x => x is not null)
            .Cast<TitleSummaryDto>()
            .ToList();

        var catalogDtos = titles
            .Take(18)
            .Select(e => mappedById.GetValueOrDefault(e.Id))
            .Where(x => x is not null)
            .Cast<TitleSummaryDto>()
            .ToList();

        var manualDtos = await MapLocalWithStatusesAsync(recentManual, currentUserId, ct);

        return new
        {
            spotlight = spotlightDtos.FirstOrDefault(),
            spotlights = spotlightDtos,
            catalog = catalogDtos,
            manualPicks = manualDtos,
            kinoApiConfigured = kinoApi.IsConfigured
        };
    }

    public async Task<TitleDetailDto?> GetTitleDetailAsync(int id, int? currentUserId, CancellationToken ct)
    {
        var title = await db.Titles
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Include(t => t.Credits).ThenInclude(c => c.Person)
            .Include(t => t.Seasons).ThenInclude(s => s.Episodes)
            .SingleOrDefaultAsync(t => t.Id == id, ct);

        if (title is null) return null;

        if (title.Source == TitleSource.KinoApi && !title.DetailsLoaded && kinoApi.IsConfigured)
            await EnrichExistingTitleDetailsAsync(title, ct);

        string? myStatus = null;
        int? myRating = null;
        PlaybackProgressDto? myProgress = null;
        if (currentUserId.HasValue)
        {
            var entry = await db.UserLibraryEntries.AsNoTracking()
                .SingleOrDefaultAsync(x => x.UserId == currentUserId.Value && x.TitleId == id, ct);
            myStatus = entry?.Status.ToString();

            var rating = await db.UserRatings.AsNoTracking()
                .SingleOrDefaultAsync(x => x.UserId == currentUserId.Value && x.TitleId == id, ct);
            myRating = rating?.Score;

            var progress = (await db.PlaybackProgresses.AsNoTracking()
                .Where(p => p.UserId == currentUserId.Value && p.TitleId == id && p.PositionSeconds > 0)
                .Include(p => p.Episode).ThenInclude(e => e!.Season)
                .ToListAsync(ct))
                .OrderByDescending(p => p.UpdatedAt)
                .FirstOrDefault();
            if (progress is not null)
            {
                myProgress = new PlaybackProgressDto(
                    progress.EpisodeId,
                    progress.SeasonNumber ?? progress.Episode?.Season.SeasonNumber,
                    progress.EpisodeNumber ?? progress.Episode?.EpisodeNumber,
                    progress.PositionSeconds,
                    progress.DurationSeconds,
                    progress.UpdatedAt);
            }
        }

        return ToDetail(title, myStatus, myRating, myProgress);
    }

    public async Task<int> UpsertCardsBulkAsync(IReadOnlyList<KinoTitleCard> cards, CancellationToken ct)
    {
        if (cards.Count == 0) return 0;

        var tmdbIds = cards.Where(c => c.TmdbId.HasValue).Select(c => c.TmdbId!.Value).Distinct().ToList();
        var kpIds = cards.Where(c => c.KinopoiskId.HasValue).Select(c => c.KinopoiskId!.Value).Distinct().ToList();

        var existingList = await db.Titles
            .Include(t => t.TitleGenres)
            .Where(t => (t.TmdbId.HasValue && tmdbIds.Contains(t.TmdbId.Value)) ||
                        (t.KinopoiskId.HasValue && kpIds.Contains(t.KinopoiskId.Value)))
            .ToListAsync(ct);

        var genreNames = cards.SelectMany(c => c.Genres)
            .Where(g => !string.IsNullOrWhiteSpace(g))
            .Select(g => g.Trim().ToLowerInvariant())
            .Distinct()
            .ToList();

        var existingGenres = await db.Genres
            .Where(g => genreNames.Contains(g.Name))
            .ToDictionaryAsync(g => g.Name, StringComparer.OrdinalIgnoreCase, ct);

        foreach (var gName in genreNames)
        {
            if (existingGenres.ContainsKey(gName)) continue;
            var slug = MediaUrlHelper.Slugify(gName);
            if (string.IsNullOrWhiteSpace(slug)) slug = $"genre-{Math.Abs(gName.GetHashCode())}";
            var bySlug = await db.Genres.FirstOrDefaultAsync(g => g.Slug == slug, ct);
            if (bySlug is not null)
            {
                existingGenres[gName] = bySlug;
                continue;
            }
            var gEntity = new Genre { Name = gName, Slug = slug };
            db.Genres.Add(gEntity);
            existingGenres[gName] = gEntity;
        }
        await db.SaveChangesAsync(ct);

        var count = 0;
        var seenInBatch = new HashSet<string>(StringComparer.Ordinal);

        foreach (var card in cards)
        {
            var dedupeKey = $"{card.Kind}:{card.TmdbId?.ToString() ?? ""}:{card.KinopoiskId?.ToString() ?? ""}:{card.ImdbId ?? ""}";
            if (!seenInBatch.Add(dedupeKey)) continue;

            var existing = existingList.FirstOrDefault(t =>
                (card.TmdbId.HasValue && t.TmdbId == card.TmdbId.Value && t.Kind == card.Kind) ||
                (card.KinopoiskId.HasValue && t.KinopoiskId == card.KinopoiskId.Value));

            if (existing is null)
            {
                var entity = new Title
                {
                    Kind = card.Kind,
                    Source = TitleSource.KinoApi,
                    ManualOverride = false,
                    TmdbId = card.TmdbId,
                    KinopoiskId = card.KinopoiskId,
                    ImdbId = card.ImdbId,
                    TitleRu = card.TitleRu,
                    TitleOriginal = card.TitleOriginal,
                    Tagline = card.Tagline,
                    ShortDescription = card.ShortDescription,
                    Description = card.Description,
                    ReleaseYear = card.ReleaseYear,
                    ReleaseDate = card.ReleaseDate,
                    RuntimeMinutes = card.RuntimeMinutes,
                    AgeRating = card.AgeRating,
                    Status = card.Status,
                    PosterUrl = card.PosterUrl,
                    BackdropUrl = card.BackdropUrl,
                    LogoUrl = card.LogoUrl,
                    TrailerYoutubeId = card.TrailerYoutubeId,
                    KinopoiskRating = card.KinopoiskRating,
                    KinopoiskVotes = card.KinopoiskVotes,
                    ImdbRating = card.ImdbRating,
                    ImdbVotes = card.ImdbVotes,
                    TmdbRating = card.TmdbRating,
                    Countries = [.. card.Countries],
                    Voiceovers = [.. card.Voiceovers],
                    IsPublished = true,
                    LastSyncedAt = DateTimeOffset.UtcNow
                };
                foreach (var g in card.Genres.Select(x => x.Trim().ToLowerInvariant()).Distinct())
                {
                    if (existingGenres.TryGetValue(g, out var gEnt))
                        entity.TitleGenres.Add(new TitleGenre { Genre = gEnt });
                }
                db.Titles.Add(entity);
                existingList.Add(entity);
                count++;
            }
            else if (!existing.ManualOverride)
            {
                existing.TmdbId ??= card.TmdbId;
                existing.KinopoiskId ??= card.KinopoiskId;
                existing.ImdbId ??= card.ImdbId;
                existing.TitleRu = card.TitleRu;
                existing.TitleOriginal ??= card.TitleOriginal;
                existing.ShortDescription ??= card.ShortDescription;
                if (string.IsNullOrWhiteSpace(existing.Description) && !string.IsNullOrWhiteSpace(card.Description))
                    existing.Description = card.Description;
                existing.PosterUrl ??= card.PosterUrl;
                existing.BackdropUrl ??= card.BackdropUrl;
                existing.TrailerYoutubeId ??= card.TrailerYoutubeId;
                existing.KinopoiskRating = card.KinopoiskRating ?? existing.KinopoiskRating;
                existing.ImdbRating = card.ImdbRating ?? existing.ImdbRating;
                existing.TmdbRating = card.TmdbRating ?? existing.TmdbRating;
                existing.LastSyncedAt = DateTimeOffset.UtcNow;
                existing.UpdatedAt = DateTimeOffset.UtcNow;
                count++;
            }
        }

        await db.SaveChangesAsync(ct);
        return count;
    }

    public async Task<TitleDetailDto> MaterializeFromKinoAsync(
        string source, string externalId, TitleKind? kindHint, bool importEpisodes, bool forceRefresh, int? userId, CancellationToken ct)
    {
        var existing = await FindByExternalIdAsync(source, externalId, kindHint, ct);
        if (existing is not null && !forceRefresh)
        {
            if (!existing.DetailsLoaded && kinoApi.IsConfigured)
                await EnrichExistingTitleDetailsAsync(existing, ct);
            return (await GetTitleDetailAsync(existing.Id, userId, ct))!;
        }

        var card = await kinoApi.GetTitleByExternalIdAsync(source, externalId, kindHint, ct)
            ?? throw new KeyNotFoundException("Тайтл не найден в Kino API.");

        existing ??= await FindByAnyCardIdAsync(card, ct);

        if (existing is null)
        {
            existing = new Title
            {
                Kind = card.Kind,
                Source = TitleSource.KinoApi,
                ManualOverride = false,
                TmdbId = card.TmdbId,
                KinopoiskId = card.KinopoiskId,
                ImdbId = card.ImdbId,
                TitleRu = card.TitleRu,
                TitleOriginal = card.TitleOriginal,
                Tagline = card.Tagline,
                ShortDescription = card.ShortDescription,
                Description = card.Description,
                ReleaseYear = card.ReleaseYear,
                ReleaseDate = card.ReleaseDate,
                RuntimeMinutes = card.RuntimeMinutes,
                AgeRating = card.AgeRating,
                Status = card.Status,
                PosterUrl = card.PosterUrl,
                BackdropUrl = card.BackdropUrl,
                LogoUrl = card.LogoUrl,
                TrailerYoutubeId = card.TrailerYoutubeId,
                KinopoiskRating = card.KinopoiskRating,
                KinopoiskVotes = card.KinopoiskVotes,
                ImdbRating = card.ImdbRating,
                ImdbVotes = card.ImdbVotes,
                TmdbRating = card.TmdbRating,
                Countries = [.. card.Countries],
                Voiceovers = [.. card.Voiceovers],
                IsPublished = true,
                LastSyncedAt = DateTimeOffset.UtcNow
            };
            db.Titles.Add(existing);
            await db.SaveChangesAsync(ct);
            await SyncGenresAsync(existing, card.Genres, ct);
        }
        else if (!existing.ManualOverride)
        {
            existing.TmdbId ??= card.TmdbId;
            existing.KinopoiskId ??= card.KinopoiskId;
            existing.ImdbId ??= card.ImdbId;
            existing.TitleRu = card.TitleRu;
            existing.TitleOriginal = card.TitleOriginal ?? existing.TitleOriginal;
            existing.Tagline = card.Tagline ?? existing.Tagline;
            existing.ShortDescription = card.ShortDescription ?? existing.ShortDescription;
            if (!string.IsNullOrWhiteSpace(card.Description)) existing.Description = card.Description;
            existing.ReleaseYear = card.ReleaseYear ?? existing.ReleaseYear;
            existing.ReleaseDate = card.ReleaseDate ?? existing.ReleaseDate;
            existing.RuntimeMinutes = card.RuntimeMinutes ?? existing.RuntimeMinutes;
            existing.AgeRating = card.AgeRating ?? existing.AgeRating;
            existing.Status = card.Status ?? existing.Status;
            existing.PosterUrl = card.PosterUrl ?? existing.PosterUrl;
            existing.BackdropUrl = card.BackdropUrl ?? existing.BackdropUrl;
            existing.LogoUrl = card.LogoUrl ?? existing.LogoUrl;
            existing.TrailerYoutubeId = card.TrailerYoutubeId ?? existing.TrailerYoutubeId;
            existing.KinopoiskRating = card.KinopoiskRating ?? existing.KinopoiskRating;
            existing.KinopoiskVotes = card.KinopoiskVotes ?? existing.KinopoiskVotes;
            existing.ImdbRating = card.ImdbRating ?? existing.ImdbRating;
            existing.ImdbVotes = card.ImdbVotes ?? existing.ImdbVotes;
            existing.TmdbRating = card.TmdbRating ?? existing.TmdbRating;
            if (card.Countries.Count > 0) existing.Countries = [.. card.Countries];
            if (card.Voiceovers.Count > 0) existing.Voiceovers = [.. card.Voiceovers];
            existing.LastSyncedAt = DateTimeOffset.UtcNow;
            existing.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
            await SyncGenresAsync(existing, card.Genres, ct);
        }

        if (!existing.DetailsLoaded || forceRefresh)
            await EnrichExistingTitleDetailsAsync(existing, ct, loadEpisodes: importEpisodes);

        return (await GetTitleDetailAsync(existing.Id, userId, ct))!;
    }

    public async Task EnrichExistingTitleDetailsAsync(Title title, CancellationToken ct, bool loadEpisodes = true)
    {
        var lookup = BestLookup(title);
        if (lookup is null)
        {
            title.DetailsLoaded = true;
            await db.SaveChangesAsync(ct);
            return;
        }

        var (source, extId) = lookup.Value;

        try
        {
            if (string.IsNullOrWhiteSpace(title.Description) && !title.ManualOverride)
            {
                var full = await kinoApi.GetTitleByExternalIdAsync(source, extId, title.Kind, ct);
                if (full is not null)
                {
                    title.TmdbId ??= full.TmdbId;
                    title.KinopoiskId ??= full.KinopoiskId;
                    title.ImdbId ??= full.ImdbId;
                    title.Description = full.Description;
                    title.ShortDescription ??= full.ShortDescription;
                    title.Tagline ??= full.Tagline;
                    title.BackdropUrl ??= full.BackdropUrl;
                    title.LogoUrl ??= full.LogoUrl;
                    title.TrailerYoutubeId ??= full.TrailerYoutubeId;
                    title.RuntimeMinutes ??= full.RuntimeMinutes;
                    title.AgeRating ??= full.AgeRating;
                    title.Status ??= full.Status;
                    if (title.Countries.Count == 0 && full.Countries.Count > 0) title.Countries = [.. full.Countries];
                    if (title.Voiceovers.Count == 0 && full.Voiceovers.Count > 0) title.Voiceovers = [.. full.Voiceovers];
                    await SyncGenresAsync(title, full.Genres, ct);
                    lookup = BestLookup(title) ?? lookup;
                    (source, extId) = lookup.Value;
                }
            }

            if (!title.Credits.Any())
            {
                var credits = await kinoApi.GetTitleCreditsAsync(source, extId, title.Kind, ct);
                foreach (var c in credits.Take(24))
                {
                    var person = c.TmdbPersonId.HasValue
                        ? await db.People.SingleOrDefaultAsync(p => p.TmdbPersonId == c.TmdbPersonId.Value, ct)
                        : await db.People.FirstOrDefaultAsync(p => p.NameRu == c.NameRu, ct);

                    if (person is null)
                    {
                        person = new Person
                        {
                            TmdbPersonId = c.TmdbPersonId,
                            NameRu = c.NameRu,
                            NameEn = c.NameEn,
                            PhotoUrl = c.PhotoUrl,
                            BirthDate = c.BirthDate
                        };
                        db.People.Add(person);
                        await db.SaveChangesAsync(ct);
                    }
                    else if (string.IsNullOrWhiteSpace(person.PhotoUrl) && !string.IsNullOrWhiteSpace(c.PhotoUrl))
                    {
                        person.PhotoUrl = c.PhotoUrl;
                    }

                    var existsCredit = await db.TitleCredits.AnyAsync(
                        tc => tc.TitleId == title.Id && tc.PersonId == person.Id && tc.Profession == c.Profession, ct);
                    if (!existsCredit)
                    {
                        db.TitleCredits.Add(new TitleCredit
                        {
                            TitleId = title.Id,
                            PersonId = person.Id,
                            Profession = c.Profession,
                            Character = c.Character,
                            OrderIndex = c.OrderIndex
                        });
                    }
                }
            }

            if (title.Kind == TitleKind.Series && loadEpisodes && !title.Seasons.Any())
            {
                var seasons = await kinoApi.GetSeasonsAsync(source, extId, ct);
                foreach (var s in seasons.Where(x => x.SeasonNumber > 0).Take(12))
                {
                    var seasonEntity = new Season
                    {
                        TitleId = title.Id,
                        SeasonNumber = s.SeasonNumber,
                        Name = s.Name,
                        Overview = s.Overview,
                        AirDate = s.AirDate,
                        PosterUrl = s.PosterUrl,
                        EpisodeCount = s.EpisodeCount
                    };
                    db.Seasons.Add(seasonEntity);
                    await db.SaveChangesAsync(ct);

                    var episodes = await kinoApi.GetSeasonEpisodesAsync(source, extId, s.SeasonNumber, ct);
                    foreach (var ep in episodes.Take(60))
                    {
                        db.Episodes.Add(new Episode
                        {
                            SeasonId = seasonEntity.Id,
                            EpisodeNumber = ep.EpisodeNumber,
                            Name = ep.Name,
                            Overview = ep.Overview,
                            AirDate = ep.AirDate,
                            RuntimeMinutes = ep.RuntimeMinutes,
                            Rating = ep.Rating,
                            StillUrl = ep.StillUrl
                        });
                    }
                    if (episodes.Count > 0 && seasonEntity.EpisodeCount == 0)
                        seasonEntity.EpisodeCount = episodes.Count;
                }
            }

            title.DetailsLoaded = true;
            title.LastSyncedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Partial enrichment failure for title {Id}", title.Id);
            title.DetailsLoaded = true;
            await db.SaveChangesAsync(ct);
        }
    }

    public async Task<PersonDetailDto?> GetPersonDetailAsync(int personId, int? currentUserId, CancellationToken ct)
    {
        var person = await db.People
            .Include(p => p.Credits)
            .ThenInclude(c => c.Title)
            .ThenInclude(t => t.TitleGenres)
            .ThenInclude(tg => tg.Genre)
            .SingleOrDefaultAsync(p => p.Id == personId, ct);

        if (person is null) return null;

        if (person.TmdbPersonId.HasValue && string.IsNullOrWhiteSpace(person.PhotoUrl) && kinoApi.IsConfigured)
        {
            var fresh = await kinoApi.GetPersonAsync(person.TmdbPersonId.Value, ct);
            if (fresh is not null)
            {
                person.PhotoUrl ??= fresh.PhotoUrl;
                person.BirthDate ??= fresh.BirthDate;
                person.NameEn ??= fresh.NameEn;
                await db.SaveChangesAsync(ct);
            }
        }

        var localTitles = person.Credits
            .Select(c => c.Title)
            .Where(t => t.IsPublished)
            .DistinctBy(t => t.Id)
            .ToList();

        var combined = await MapLocalWithStatusesAsync(localTitles, currentUserId, ct);
        if (person.TmdbPersonId.HasValue && kinoApi.IsConfigured)
        {
            var remote = await kinoApi.GetPersonFilmographyAsync(person.TmdbPersonId.Value, 20, ct);
            var enriched = await EnrichCardsAsync(remote, currentUserId, ct);
            foreach (var item in enriched)
            {
                var already = combined.Any(x =>
                    (x.LocalId.HasValue && x.LocalId == item.LocalId) ||
                    (x.TmdbId.HasValue && x.TmdbId == item.TmdbId && x.Kind == item.Kind));
                if (!already) combined.Add(item);
            }
        }

        return new PersonDetailDto(
            person.Id,
            person.TmdbPersonId,
            person.NameRu,
            person.NameEn,
            MediaUrlHelper.ToDisplayUrl(person.PhotoUrl),
            person.BirthDate,
            person.Bio,
            combined);
    }

    public async Task RecordViewAsync(int titleId, int? userId, CancellationToken ct)
    {
        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == titleId, ct);
        if (title is null) return;
        title.ViewCount += 1;
        db.TitleViewEvents.Add(new TitleViewEvent
        {
            TitleId = titleId,
            UserId = userId,
            ViewedAt = DateTimeOffset.UtcNow
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task SyncGenresAsync(Title title, IEnumerable<string> genreNames, CancellationToken ct)
    {
        var cleaned = genreNames
            .Where(g => !string.IsNullOrWhiteSpace(g))
            .Select(g => g.Trim().ToLowerInvariant())
            .Distinct()
            .ToList();

        var existingLinks = await db.TitleGenres.Where(tg => tg.TitleId == title.Id).ToListAsync(ct);
        db.TitleGenres.RemoveRange(existingLinks);

        foreach (var name in cleaned)
        {
            var slug = MediaUrlHelper.Slugify(name);
            if (string.IsNullOrWhiteSpace(slug)) slug = $"genre-{Math.Abs(name.GetHashCode())}";
            var genre = await db.Genres.FirstOrDefaultAsync(g => g.Name == name || g.Slug == slug, ct);
            if (genre is null)
            {
                genre = new Genre { Name = name, Slug = slug };
                db.Genres.Add(genre);
                await db.SaveChangesAsync(ct);
            }

            db.TitleGenres.Add(new TitleGenre { TitleId = title.Id, GenreId = genre.Id });
        }

        await db.SaveChangesAsync(ct);
    }

    public async Task<List<TitleSummaryDto>> EnrichCardsAsync(List<KinoTitleCard> cards, int? currentUserId, CancellationToken ct)
    {
        if (cards.Count == 0) return [];

        var tmdbIds = cards.Where(c => c.TmdbId.HasValue).Select(c => c.TmdbId!.Value).Distinct().ToList();
        var kpIds = cards.Where(c => c.KinopoiskId.HasValue).Select(c => c.KinopoiskId!.Value).Distinct().ToList();
        var imdbIds = cards.Where(c => !string.IsNullOrWhiteSpace(c.ImdbId)).Select(c => c.ImdbId!).Distinct().ToList();

        var localMatches = await db.Titles
            .AsNoTracking()
            .Where(t =>
                (t.TmdbId.HasValue && tmdbIds.Contains(t.TmdbId.Value)) ||
                (t.KinopoiskId.HasValue && kpIds.Contains(t.KinopoiskId.Value)) ||
                (t.ImdbId != null && imdbIds.Contains(t.ImdbId)))
            .Select(t => new { t.Id, t.TmdbId, t.KinopoiskId, t.ImdbId, t.Kind, t.PosterUrl, t.BackdropUrl, t.LocalRatingAvg, t.LocalRatingCount, t.ViewCount, t.CustomVideoPath, t.CustomHlsPlaylistPath })
            .ToListAsync(ct);

        Dictionary<int, string> myStatuses = [];
        if (currentUserId.HasValue && localMatches.Count > 0)
        {
            var ids = localMatches.Select(m => m.Id).ToList();
            myStatuses = await db.UserLibraryEntries.AsNoTracking()
                .Where(e => e.UserId == currentUserId.Value && ids.Contains(e.TitleId))
                .ToDictionaryAsync(e => e.TitleId, e => e.Status.ToString(), ct);
        }

        return cards.Select(c =>
        {
            var m = localMatches.FirstOrDefault(l =>
                (c.TmdbId.HasValue && l.TmdbId == c.TmdbId && l.Kind == c.Kind) ||
                (c.KinopoiskId.HasValue && l.KinopoiskId == c.KinopoiskId) ||
                (!string.IsNullOrWhiteSpace(c.ImdbId) && l.ImdbId == c.ImdbId && l.Kind == c.Kind));

            string? status = m is not null && myStatuses.TryGetValue(m.Id, out var st) ? st : null;

            return new TitleSummaryDto(
                m?.Id,
                c.TmdbId,
                c.KinopoiskId,
                c.ImdbId,
                c.Kind == TitleKind.Series ? "series" : "movie",
                "kinoapi",
                c.TitleRu,
                c.TitleOriginal,
                c.ShortDescription,
                c.ReleaseYear,
                c.RuntimeMinutes,
                c.AgeRating,
                MediaUrlHelper.ToDisplayUrl(m?.PosterUrl ?? c.PosterUrl),
                MediaUrlHelper.ToDisplayUrl(m?.BackdropUrl ?? c.BackdropUrl),
                c.KinopoiskRating,
                c.ImdbRating,
                m?.LocalRatingAvg ?? 0m,
                m?.LocalRatingCount ?? 0,
                m?.ViewCount ?? 0,
                c.Genres,
                c.Countries,
                !string.IsNullOrWhiteSpace(m?.CustomVideoPath) || !string.IsNullOrWhiteSpace(m?.CustomHlsPlaylistPath),
                false,
                status);
        }).ToList();
    }

    public async Task<List<TitleSummaryDto>> MapLocalWithStatusesAsync(List<Title> items, int? currentUserId, CancellationToken ct)
    {
        if (items.Count == 0) return [];
        Dictionary<int, string> myStatuses = [];
        if (currentUserId.HasValue)
        {
            var ids = items.Select(t => t.Id).ToList();
            myStatuses = await db.UserLibraryEntries.AsNoTracking()
                .Where(e => e.UserId == currentUserId.Value && ids.Contains(e.TitleId))
                .ToDictionaryAsync(e => e.TitleId, e => e.Status.ToString(), ct);
        }

        return items.Select(t => ToSummary(t, myStatuses.TryGetValue(t.Id, out var st) ? st : null)).ToList();
    }

    public static TitleSummaryDto FromKinoCard(KinoTitleCard c) => new(
        null,
        c.TmdbId,
        c.KinopoiskId,
        c.ImdbId,
        c.Kind == TitleKind.Series ? "series" : "movie",
        "kinoapi",
        c.TitleRu,
        c.TitleOriginal,
        c.ShortDescription,
        c.ReleaseYear,
        c.RuntimeMinutes,
        c.AgeRating,
        MediaUrlHelper.ToDisplayUrl(c.PosterUrl),
        MediaUrlHelper.ToDisplayUrl(c.BackdropUrl),
        c.KinopoiskRating,
        c.ImdbRating,
        0m,
        0,
        0,
        c.Genres,
        c.Countries,
        false,
        false,
        null);

    public static TitleSummaryDto ToSummary(Title t, string? myStatus = null) => new(
        t.Id,
        t.TmdbId,
        t.KinopoiskId,
        t.ImdbId,
        t.Kind == TitleKind.Series ? "series" : "movie",
        t.Source == TitleSource.Manual ? "manual" : "kinoapi",
        t.TitleRu,
        t.TitleOriginal,
        t.ShortDescription,
        t.ReleaseYear,
        t.RuntimeMinutes,
        t.AgeRating,
        MediaUrlHelper.ToDisplayUrl(t.PosterUrl),
        MediaUrlHelper.ToDisplayUrl(t.BackdropUrl),
        t.KinopoiskRating,
        t.ImdbRating,
        t.LocalRatingAvg,
        t.LocalRatingCount,
        t.ViewCount,
        t.TitleGenres.Select(tg => tg.Genre.Name).OrderBy(n => n).ToList(),
        t.Countries,
        !string.IsNullOrWhiteSpace(t.CustomVideoPath) || !string.IsNullOrWhiteSpace(t.CustomHlsPlaylistPath),
        t.IsFeatured,
        myStatus);

    public static TitleDetailDto ToDetail(Title t, string? myStatus, int? myRating, PlaybackProgressDto? myProgress = null) => new(
        t.Id,
        t.TmdbId,
        t.KinopoiskId,
        t.ImdbId,
        t.Kind == TitleKind.Series ? "series" : "movie",
        t.Source == TitleSource.Manual ? "manual" : "kinoapi",
        t.ManualOverride,
        t.TitleRu,
        t.TitleOriginal,
        t.Tagline,
        t.ShortDescription,
        t.Description,
        t.ReleaseYear,
        t.ReleaseDate,
        t.RuntimeMinutes,
        t.AgeRating,
        t.Status,
        MediaUrlHelper.ToDisplayUrl(t.PosterUrl),
        MediaUrlHelper.ToDisplayUrl(t.BackdropUrl),
        MediaUrlHelper.ToDisplayUrl(t.LogoUrl),
        t.TrailerYoutubeId,
        string.IsNullOrWhiteSpace(t.CustomVideoPath) ? null : "/api/media/files/" + t.CustomVideoPath.TrimStart('/'),
        t.CustomHlsPlaylistPath,
        t.VideoTranscodeStatus.ToString(),
        t.ExternalPlayerUrl,
        t.KinopoiskRating,
        t.KinopoiskVotes,
        t.ImdbRating,
        t.ImdbVotes,
        t.TmdbRating,
        t.LocalRatingAvg,
        t.LocalRatingCount,
        t.ViewCount,
        t.IsPublished,
        t.IsFeatured,
        t.TitleGenres.Select(tg => tg.Genre.Name).OrderBy(n => n).ToList(),
        t.Countries,
        t.Voiceovers,
        t.Credits
            .OrderBy(c => c.OrderIndex)
            .Select(c => new CreditDto(
                c.PersonId,
                c.Person.TmdbPersonId,
                c.Person.NameRu,
                c.Person.NameEn,
                MediaUrlHelper.ToDisplayUrl(c.Person.PhotoUrl),
                c.Profession,
                c.Character))
            .ToList(),
        t.Seasons
            .OrderBy(s => s.SeasonNumber)
            .Select(s => new SeasonDto(
                s.Id,
                s.SeasonNumber,
                s.Name,
                s.Overview,
                s.AirDate,
                MediaUrlHelper.ToDisplayUrl(s.PosterUrl),
                s.EpisodeCount,
                s.Episodes
                    .OrderBy(e => e.EpisodeNumber)
                    .Select(e => new EpisodeDto(
                        e.Id,
                        e.EpisodeNumber,
                        e.Name,
                        e.Overview,
                        e.AirDate,
                        e.RuntimeMinutes,
                        e.Rating,
                        MediaUrlHelper.ToDisplayUrl(e.StillUrl),
                        string.IsNullOrWhiteSpace(e.CustomVideoPath) ? null : "/api/media/files/" + e.CustomVideoPath.TrimStart('/'),
                        e.CustomHlsPlaylistPath,
                        e.VideoTranscodeStatus.ToString()))
                    .ToList()))
            .ToList(),
        myStatus,
        myRating,
        myProgress);

    private async Task<Title?> FindByExternalIdAsync(string source, string externalId, TitleKind? kindHint, CancellationToken ct)
    {
        var q = db.Titles
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Include(t => t.Credits).ThenInclude(c => c.Person)
            .Include(t => t.Seasons).ThenInclude(s => s.Episodes);

        return source.ToLowerInvariant() switch
        {
            "tmdb" when int.TryParse(externalId, out var tmdbId) =>
                await q.FirstOrDefaultAsync(t => t.TmdbId == tmdbId && (!kindHint.HasValue || t.Kind == kindHint.Value), ct),
            "kinopoisk" when long.TryParse(externalId, out var kpId) =>
                await q.FirstOrDefaultAsync(t => t.KinopoiskId == kpId, ct),
            "imdb" =>
                await q.FirstOrDefaultAsync(t => t.ImdbId == externalId && (!kindHint.HasValue || t.Kind == kindHint.Value), ct),
            _ => null
        };
    }

    private async Task<Title?> FindByAnyCardIdAsync(KinoTitleCard card, CancellationToken ct)
    {
        var q = db.Titles
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Include(t => t.Credits).ThenInclude(c => c.Person)
            .Include(t => t.Seasons).ThenInclude(s => s.Episodes);

        if (card.TmdbId.HasValue)
        {
            var found = await q.FirstOrDefaultAsync(t => t.TmdbId == card.TmdbId.Value && t.Kind == card.Kind, ct);
            if (found is not null) return found;
        }
        if (card.KinopoiskId.HasValue)
        {
            var found = await q.FirstOrDefaultAsync(t => t.KinopoiskId == card.KinopoiskId.Value, ct);
            if (found is not null) return found;
        }
        if (!string.IsNullOrWhiteSpace(card.ImdbId))
        {
            var found = await q.FirstOrDefaultAsync(t => t.ImdbId == card.ImdbId && t.Kind == card.Kind, ct);
            if (found is not null) return found;
        }
        return null;
    }

    private static (string Source, string ExternalId)? BestLookup(Title t)
    {
        if (t.TmdbId.HasValue) return ("tmdb", t.TmdbId.Value.ToString());
        if (t.KinopoiskId.HasValue) return ("kinopoisk", t.KinopoiskId.Value.ToString());
        if (!string.IsNullOrWhiteSpace(t.ImdbId)) return ("imdb", t.ImdbId);
        return null;
    }

    private static List<Title> ApplyMemorySort(List<Title> items, string? sort) => sort switch
    {
        "year" => items.OrderByDescending(t => t.ReleaseYear ?? 0).ThenByDescending(t => t.KinopoiskRating ?? 0).ToList(),
        "rating" => items.OrderByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg).ToList(),
        "views" => items.OrderByDescending(t => t.ViewCount).ToList(),
        "newest" => items.OrderByDescending(t => t.CreatedAt).ToList(),
        _ => items.OrderByDescending(t => t.IsFeatured).ThenByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg).ToList()
    };
}
