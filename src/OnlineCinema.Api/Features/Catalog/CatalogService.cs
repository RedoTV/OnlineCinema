using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Mapping;
using OnlineCinema.Infrastructure.KinoApi;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Api.Features.Catalog;

public sealed partial class CatalogService(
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

        var kKind = ParseKind(kind);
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
            remoteItems = includeAll ? remote.Items : PreferWatchable(remote.Items);
        }

        var enriched = await EnrichCardsAsync(remoteItems, currentUserId, ct);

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

        var parsedKind = ParseKind(kind);
        if (parsedKind.HasValue)
            query = query.Where(t => t.Kind == parsedKind.Value);

        if (!string.IsNullOrWhiteSpace(genre))
        {
            var gLower = genre.Trim().ToLower();
            query = query.Where(t => t.TitleGenres.Any(tg => tg.Genre.Name.ToLower() == gLower));
        }

        if (yearFrom.HasValue)
            query = query.Where(t => t.ReleaseYear >= yearFrom.Value);
        if (yearTo.HasValue)
            query = query.Where(t => t.ReleaseYear <= yearTo.Value);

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
            var pageItems = sortedMem.Skip((page - 1) * pageSize).Take(pageSize).ToList();
            var dtos = await MapLocalWithStatusesAsync(pageItems, currentUserId, ct);
            return new(dtos, sortedMem.Count, page, pageSize, page * pageSize < sortedMem.Count);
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
        if (term.Length < 2)
            return [];

        var kKind = ParseKind(kind);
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
            CinemaMapper.KindToString(l.Kind),
            l.TitleRu,
            l.TitleOriginal,
            l.ReleaseYear,
            MediaUrlHelper.ToDisplayUrl(l.PosterUrl),
            l.Rating)).ToList();

        if (!kinoApi.IsConfigured)
            return result;

        var remote = await kinoApi.GetSuggestAsync(term, kKind, 8, ct);
        var tmdbIds = remote.Select(r => r.TmdbId).ToList();
        var localMap = await db.Titles.AsNoTracking()
            .Where(t => t.TmdbId.HasValue && tmdbIds.Contains(t.TmdbId.Value))
            .Select(t => new { t.Id, t.TmdbId, t.Kind })
            .ToListAsync(ct);

        foreach (var r in remote)
        {
            var match = localMap.FirstOrDefault(m => m.TmdbId == r.TmdbId && m.Kind == r.Kind);
            if (match is not null && result.Any(x => x.LocalId == match.Id))
                continue;
            result.Add(new SuggestResponseItem(
                match?.Id,
                r.TmdbId,
                CinemaMapper.KindToString(r.Kind),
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

        var remote = await kinoApi.SearchTitlesAsync(q, ParseKind(kind), 1, 20, ct);
        return new(local.Items, await EnrichCardsAsync(remote.Items, currentUserId, ct), true);
    }

    public async Task<PagedResponse<TitleSummaryDto>> GetCollectionAsync(string slug, int page, int limit, int? currentUserId, CancellationToken ct)
    {
        var remote = await kinoApi.GetCollectionAsync(slug, page, limit, ct);
        var sourceItems = slug.Equals("latest", StringComparison.OrdinalIgnoreCase)
            ? PreferWatchable(remote.Items, 6)
            : remote.Items;
        return new(await EnrichCardsAsync(sourceItems, currentUserId, ct), remote.Total, remote.Page, remote.Limit, remote.HasNext);
    }

    public async Task<PagedResponse<TitleSummaryDto>> GetAnimeAsync(int page, int limit, int? currentUserId, CancellationToken ct)
    {
        var remote = await kinoApi.GetAnimeAsync(page, limit, ct);
        return new(await EnrichCardsAsync(remote.Items, currentUserId, ct), remote.Total, remote.Page, remote.Limit, remote.HasNext);
    }

    public async Task<PagedResponse<TitleSummaryDto>> GetCalendarAsync(string? kind, int page, int limit, int? currentUserId, CancellationToken ct)
    {
        page = Math.Clamp(page, 1, 4);
        limit = Math.Clamp(limit, 1, 50);
        var (startOffset, endOffset) = page switch
        {
            1 => (-7, 30),
            2 => (31, 75),
            3 => (76, 135),
            _ => (136, 210)
        };

        var now = DateTimeOffset.UtcNow;
        var remote = await kinoApi.GetCalendarAsync(
            now.AddDays(startOffset).ToString("yyyy-MM-dd"),
            now.AddDays(endOffset).ToString("yyyy-MM-dd"),
            ParseKind(kind),
            limit,
            ct);

        var enriched = await EnrichCardsAsync(PreferWatchable(remote.Items, 6), currentUserId, ct);
        var hasMore = page < 4 && enriched.Count > 0;
        var total = hasMore ? Math.Max(remote.Total, page * limit + 1) : (page - 1) * limit + enriched.Count;
        return new(enriched, total, page, limit, hasMore);
    }

    public async Task<List<TitleSummaryDto>> GetSimilarTitlesAsync(int titleId, int? currentUserId, CancellationToken ct)
    {
        var title = await db.Titles.AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .SingleOrDefaultAsync(t => t.Id == titleId, ct);
        if (title is null)
            return [];

        if (title.TmdbId.HasValue && kinoApi.IsConfigured)
        {
            var sim = await kinoApi.GetSimilarAsync(title.Kind, title.TmdbId.Value, 12, ct);
            if (sim.Count == 0)
                sim = await kinoApi.GetRecommendationsAsync(title.Kind, title.TmdbId.Value, 12, ct);
            if (sim.Count > 0)
                return await EnrichCardsAsync(sim, currentUserId, ct);
        }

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
        if (!kinoApi.IsConfigured)
            return null;
        var title = await db.Titles.AsNoTracking()
            .Where(t => t.Id == titleId)
            .Select(t => new { t.TmdbId, t.KinopoiskId, t.ImdbId, t.Kind })
            .SingleOrDefaultAsync(ct);
        if (title is null)
            return null;

        if (title.TmdbId.HasValue)
            return await kinoApi.GetSkipMarkersAsync("tmdb", title.TmdbId.Value.ToString(), title.Kind, season, episode, ct);
        if (title.KinopoiskId.HasValue)
            return await kinoApi.GetSkipMarkersAsync("kinopoisk", title.KinopoiskId.Value.ToString(), title.Kind, season, episode, ct);
        return !string.IsNullOrWhiteSpace(title.ImdbId)
            ? await kinoApi.GetSkipMarkersAsync("imdb", title.ImdbId, title.Kind, season, episode, ct)
            : null;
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

        if (userLikedTitleIds.Count == 0)
            return [];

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

        var combinedForMap = spotlightEntities.Concat(titles).DistinctBy(t => t.Id).ToList();
        var mappedById = (await MapLocalWithStatusesAsync(combinedForMap, currentUserId, ct))
            .Where(x => x.LocalId.HasValue)
            .ToDictionary(x => x.LocalId!.Value);

        var spotlightDtos = spotlightEntities
            .Select(e => mappedById.GetValueOrDefault(e.Id))
            .OfType<TitleSummaryDto>()
            .ToList();

        var catalogDtos = titles
            .Take(18)
            .Select(e => mappedById.GetValueOrDefault(e.Id))
            .OfType<TitleSummaryDto>()
            .ToList();

        return new
        {
            spotlight = spotlightDtos.FirstOrDefault(),
            spotlights = spotlightDtos,
            catalog = catalogDtos,
            manualPicks = await MapLocalWithStatusesAsync(recentManual, currentUserId, ct),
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

        if (title is null)
            return null;

        if (title.Source == TitleSource.KinoApi && !title.DetailsLoaded && kinoApi.IsConfigured)
            await EnrichExistingTitleDetailsAsync(title, ct);

        string? myStatus = null;
        int? myRating = null;
        PlaybackProgressDto? myProgress = null;

        if (currentUserId.HasValue)
        {
            myStatus = (await db.UserLibraryEntries.AsNoTracking()
                .SingleOrDefaultAsync(x => x.UserId == currentUserId.Value && x.TitleId == id, ct))
                ?.Status.ToString();

            myRating = (await db.UserRatings.AsNoTracking()
                .SingleOrDefaultAsync(x => x.UserId == currentUserId.Value && x.TitleId == id, ct))
                ?.Score;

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

        return CinemaMapper.ToDetail(title, myStatus, myRating, myProgress);
    }

    public async Task<PersonDetailDto?> GetPersonDetailAsync(int personId, int? currentUserId, CancellationToken ct)
    {
        var person = await db.People
            .Include(p => p.Credits)
            .ThenInclude(c => c.Title)
            .ThenInclude(t => t.TitleGenres)
            .ThenInclude(tg => tg.Genre)
            .SingleOrDefaultAsync(p => p.Id == personId, ct);

        if (person is null)
            return null;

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
            foreach (var item in await EnrichCardsAsync(remote, currentUserId, ct))
            {
                var exists = combined.Any(x =>
                    (x.LocalId.HasValue && x.LocalId == item.LocalId) ||
                    (x.TmdbId.HasValue && x.TmdbId == item.TmdbId && x.Kind == item.Kind));
                if (!exists)
                    combined.Add(item);
            }
        }

        return CinemaMapper.ToPersonDetail(person, combined);
    }

    public async Task RecordViewAsync(int titleId, int? userId, CancellationToken ct)
    {
        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == titleId, ct);
        if (title is null)
            return;

        title.ViewCount += 1;
        db.TitleViewEvents.Add(new TitleViewEvent
        {
            TitleId = titleId,
            UserId = userId,
            ViewedAt = DateTimeOffset.UtcNow
        });
        await db.SaveChangesAsync(ct);
    }

    public static TitleKind? ParseKind(string? kind) => kind?.ToLowerInvariant() switch
    {
        "movie" => TitleKind.Movie,
        "series" or "tv" => TitleKind.Series,
        _ => null
    };

    private static List<KinoTitleCard> PreferWatchable(List<KinoTitleCard> items, int minCount = 1)
    {
        var watchable = items.Where(IsWatchableCatalogCard).ToList();
        return watchable.Count >= minCount ? watchable : items;
    }

    private static bool IsWatchableCatalogCard(KinoTitleCard c) =>
        c.KinopoiskId.HasValue ||
        (c.KinopoiskRating.HasValue && c.KinopoiskRating.Value > 0m) ||
        (HasCyrillic(c.TitleRu) && (c.ImdbRating ?? c.TmdbRating ?? 0m) >= 5.5m);

    private static bool HasCyrillic(string? text) =>
        !string.IsNullOrEmpty(text) && text.Any(ch => ch is >= '\u0400' and <= '\u04FF');
}
