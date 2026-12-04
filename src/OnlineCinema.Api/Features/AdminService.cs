using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Infrastructure.KinoApi;
using OnlineCinema.Api.Infrastructure.Media;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;
using OnlineCinema.Api.Infrastructure.Seeding;

namespace OnlineCinema.Api.Features;

public sealed record UpsertManualTitleRequest(
    string Kind,
    string TitleRu,
    string? TitleOriginal,
    string? Tagline,
    string? ShortDescription,
    string Description,
    int? ReleaseYear,
    int? RuntimeMinutes,
    string? AgeRating,
    string? PosterUrl,
    string? BackdropUrl,
    string? TrailerYoutubeId,
    string? ExternalPlayerUrl,
    decimal? KinopoiskRating,
    decimal? ImdbRating,
    List<string> Genres,
    List<string> Countries,
    bool IsPublished,
    bool IsFeatured);

public sealed record CreateSeasonRequest(int SeasonNumber, string Name, string? Overview, string? AirDate);
public sealed record CreateEpisodeRequest(int EpisodeNumber, string Name, string? Overview, string? AirDate, int? RuntimeMinutes);
public sealed record ImportCollectionRequest(string CollectionSlug, int Count, bool ImportEpisodes);
public sealed record BulkSyncRequest(string Kind, int Pages);
public sealed record UpsertPersonRequest(string NameRu, string? NameEn, string? PhotoUrl, string? BirthDate, string? Bio);

public sealed class AdminService(
    CinemaDbContext db,
    CatalogService catalogService,
    IKinoApiClient kinoApi,
    LocalMediaService mediaService,
    VideoTranscodeQueue transcodeQueue,
    CatalogSyncService syncService)
{
    public async Task<object> GetDashboardAsync(CancellationToken ct)
    {
        var totalTitles = await db.Titles.CountAsync(ct);
        var manualTitles = await db.Titles.CountAsync(t => t.Source == TitleSource.Manual, ct);
        var kinoTitles = await db.Titles.CountAsync(t => t.Source == TitleSource.KinoApi, ct);
        var usersCount = await db.Users.CountAsync(ct);
        var commentsCount = await db.Comments.CountAsync(ct);
        var hiddenComments = await db.Comments.CountAsync(c => c.IsHidden, ct);
        var articlesCount = await db.Articles.CountAsync(ct);
        var transcodingCount = await db.Titles.CountAsync(t =>
            t.VideoTranscodeStatus == VideoTranscodeStatus.Pending ||
            t.VideoTranscodeStatus == VideoTranscodeStatus.Processing, ct);

        return new
        {
            totalTitles,
            manualTitles,
            kinoTitles,
            usersCount,
            commentsCount,
            hiddenComments,
            articlesCount,
            transcodingCount,
            kinoApiConfigured = kinoApi.IsConfigured
        };
    }

    public async Task<object> GetSyncStatusAsync(CancellationToken ct)
    {
        var state = await db.SyncStates.AsNoTracking()
            .SingleOrDefaultAsync(s => s.Id == CatalogSyncService.ChangesSyncKey, ct);
        var cacheCount = await db.KinoApiCacheEntries.CountAsync(ct);
        var totalTitles = await db.Titles.CountAsync(ct);

        return new
        {
            totalTitles,
            cacheEntries = cacheCount,
            metrics = kinoApi.GetMetrics(),
            cursor = state?.Cursor,
            lastSyncedAt = state?.LastSyncedAt,
            lastBatchCount = state?.LastBatchCount ?? 0,
            totalSyncedTitles = state?.TotalSyncedTitles ?? 0,
            lastError = state?.LastError
        };
    }

    public async Task<object> TriggerCursorSyncAsync(CancellationToken ct)
    {
        var (updatedCount, nextCursor) = await syncService.RunIncrementalCursorSyncAsync(ct);
        return new { updatedCount, nextCursor };
    }

    public async Task<object> TriggerBulkPagesAsync(BulkSyncRequest req, CancellationToken ct)
    {
        var pages = Math.Clamp(req.Pages, 1, 6);
        var kind = req.Kind?.Equals("series", StringComparison.OrdinalIgnoreCase) == true
            ? TitleKind.Series
            : TitleKind.Movie;

        var startPage = Math.Max(1, (await db.Titles.CountAsync(t => t.Kind == kind, ct) / 50) + 1);
        var added = 0;
        for (var i = 0; i < pages; i++)
        {
            var res = await kinoApi.BrowseTitlesAsync(kind, null, null, null, null, null, null, "popularity", startPage + i, 50, ct);
            if (res.Items.Count == 0) break;
            added += await catalogService.UpsertCardsBulkAsync(res.Items, ct);
        }
        return new { added, kind = kind == TitleKind.Series ? "series" : "movie", startPage, pages };
    }

    public async Task<TitleDetailDto> CreateManualTitleAsync(UpsertManualTitleRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.TitleRu))
            throw new ArgumentException("Укажите название фильма или сериала.");

        var kind = req.Kind.Equals("series", StringComparison.OrdinalIgnoreCase)
            ? TitleKind.Series
            : TitleKind.Movie;

        var title = new Title
        {
            Kind = kind,
            Source = TitleSource.Manual,
            ManualOverride = true,
            TitleRu = req.TitleRu.Trim(),
            TitleOriginal = req.TitleOriginal?.Trim(),
            Tagline = req.Tagline?.Trim(),
            ShortDescription = req.ShortDescription?.Trim(),
            Description = req.Description?.Trim() ?? string.Empty,
            ReleaseYear = req.ReleaseYear,
            RuntimeMinutes = req.RuntimeMinutes,
            AgeRating = req.AgeRating?.Trim(),
            PosterUrl = string.IsNullOrWhiteSpace(req.PosterUrl) ? null : req.PosterUrl.Trim(),
            BackdropUrl = string.IsNullOrWhiteSpace(req.BackdropUrl) ? null : req.BackdropUrl.Trim(),
            TrailerYoutubeId = string.IsNullOrWhiteSpace(req.TrailerYoutubeId) ? null : req.TrailerYoutubeId.Trim(),
            ExternalPlayerUrl = string.IsNullOrWhiteSpace(req.ExternalPlayerUrl) ? null : req.ExternalPlayerUrl.Trim(),
            KinopoiskRating = req.KinopoiskRating,
            ImdbRating = req.ImdbRating,
            Countries = req.Countries.Where(c => !string.IsNullOrWhiteSpace(c)).Select(c => c.Trim()).Distinct().ToList(),
            IsPublished = req.IsPublished,
            IsFeatured = req.IsFeatured,
            DetailsLoaded = true,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };

        db.Titles.Add(title);
        await db.SaveChangesAsync(ct);
        await catalogService.SyncGenresAsync(title, req.Genres, ct);
        return (await catalogService.GetTitleDetailAsync(title.Id, null, ct))!;
    }

    public async Task<TitleDetailDto> UpdateTitleAsync(int id, UpsertManualTitleRequest req, CancellationToken ct)
    {
        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new KeyNotFoundException("Тайтл не найден.");

        if (string.IsNullOrWhiteSpace(req.TitleRu))
            throw new ArgumentException("Название не может быть пустым.");

        title.Kind = req.Kind.Equals("series", StringComparison.OrdinalIgnoreCase) ? TitleKind.Series : TitleKind.Movie;
        title.ManualOverride = true;
        title.TitleRu = req.TitleRu.Trim();
        title.TitleOriginal = req.TitleOriginal?.Trim();
        title.Tagline = req.Tagline?.Trim();
        title.ShortDescription = req.ShortDescription?.Trim();
        title.Description = req.Description?.Trim() ?? string.Empty;
        title.ReleaseYear = req.ReleaseYear;
        title.RuntimeMinutes = req.RuntimeMinutes;
        title.AgeRating = req.AgeRating?.Trim();
        if (!string.IsNullOrWhiteSpace(req.PosterUrl)) title.PosterUrl = req.PosterUrl.Trim();
        if (!string.IsNullOrWhiteSpace(req.BackdropUrl)) title.BackdropUrl = req.BackdropUrl.Trim();
        title.TrailerYoutubeId = string.IsNullOrWhiteSpace(req.TrailerYoutubeId) ? null : req.TrailerYoutubeId.Trim();
        title.ExternalPlayerUrl = string.IsNullOrWhiteSpace(req.ExternalPlayerUrl) ? null : req.ExternalPlayerUrl.Trim();
        title.KinopoiskRating = req.KinopoiskRating;
        title.ImdbRating = req.ImdbRating;
        title.Countries = req.Countries.Where(c => !string.IsNullOrWhiteSpace(c)).Select(c => c.Trim()).Distinct().ToList();
        title.IsPublished = req.IsPublished;
        title.IsFeatured = req.IsFeatured;
        title.UpdatedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(ct);
        await catalogService.SyncGenresAsync(title, req.Genres, ct);
        return (await catalogService.GetTitleDetailAsync(title.Id, null, ct))!;
    }

    public async Task DeleteTitleAsync(int id, CancellationToken ct)
    {
        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new KeyNotFoundException("Тайтл не найден.");
        db.Titles.Remove(title);
        await db.SaveChangesAsync(ct);
    }

    public async Task<SeasonDto> AddSeasonAsync(int titleId, CreateSeasonRequest req, CancellationToken ct)
    {
        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == titleId, ct)
            ?? throw new KeyNotFoundException("Сериал не найден.");
        if (title.Kind != TitleKind.Series)
            throw new ArgumentException("Сезоны можно добавлять только к сериалам.");

        var exists = await db.Seasons.AnyAsync(s => s.TitleId == titleId && s.SeasonNumber == req.SeasonNumber, ct);
        if (exists) throw new ArgumentException($"Сезон {req.SeasonNumber} уже существует.");

        var season = new Season
        {
            TitleId = titleId,
            SeasonNumber = req.SeasonNumber,
            Name = string.IsNullOrWhiteSpace(req.Name) ? $"Сезон {req.SeasonNumber}" : req.Name.Trim(),
            Overview = req.Overview?.Trim(),
            AirDate = req.AirDate?.Trim()
        };
        db.Seasons.Add(season);
        await db.SaveChangesAsync(ct);

        return new SeasonDto(season.Id, season.SeasonNumber, season.Name, season.Overview, season.AirDate, null, 0, []);
    }

    public async Task<EpisodeDto> AddEpisodeAsync(int seasonId, CreateEpisodeRequest req, CancellationToken ct)
    {
        var season = await db.Seasons.SingleOrDefaultAsync(s => s.Id == seasonId, ct)
            ?? throw new KeyNotFoundException("Сезон не найден.");

        var exists = await db.Episodes.AnyAsync(e => e.SeasonId == seasonId && e.EpisodeNumber == req.EpisodeNumber, ct);
        if (exists) throw new ArgumentException($"Эпизод {req.EpisodeNumber} уже существует.");

        var ep = new Episode
        {
            SeasonId = seasonId,
            EpisodeNumber = req.EpisodeNumber,
            Name = string.IsNullOrWhiteSpace(req.Name) ? $"Серия {req.EpisodeNumber}" : req.Name.Trim(),
            Overview = req.Overview?.Trim(),
            AirDate = req.AirDate?.Trim(),
            RuntimeMinutes = req.RuntimeMinutes
        };
        db.Episodes.Add(ep);
        season.EpisodeCount = await db.Episodes.CountAsync(e => e.SeasonId == seasonId, ct) + 1;
        await db.SaveChangesAsync(ct);

        return new EpisodeDto(ep.Id, ep.EpisodeNumber, ep.Name, ep.Overview, ep.AirDate, ep.RuntimeMinutes, ep.Rating, null, null, null, ep.VideoTranscodeStatus.ToString());
    }

    public async Task<EpisodeDto> UpdateEpisodeAsync(int episodeId, CreateEpisodeRequest req, CancellationToken ct)
    {
        var ep = await db.Episodes.SingleOrDefaultAsync(e => e.Id == episodeId, ct)
            ?? throw new KeyNotFoundException("Эпизод не найден.");

        if (req.EpisodeNumber > 0 && req.EpisodeNumber != ep.EpisodeNumber)
        {
            var conflict = await db.Episodes.AnyAsync(e => e.SeasonId == ep.SeasonId && e.EpisodeNumber == req.EpisodeNumber && e.Id != episodeId, ct);
            if (conflict) throw new ArgumentException($"Эпизод {req.EpisodeNumber} уже существует в этом сезоне.");
            ep.EpisodeNumber = req.EpisodeNumber;
        }

        if (!string.IsNullOrWhiteSpace(req.Name)) ep.Name = req.Name.Trim();
        ep.Overview = req.Overview?.Trim();
        ep.AirDate = req.AirDate?.Trim();
        ep.RuntimeMinutes = req.RuntimeMinutes;
        await db.SaveChangesAsync(ct);

        return new EpisodeDto(
            ep.Id,
            ep.EpisodeNumber,
            ep.Name,
            ep.Overview,
            ep.AirDate,
            ep.RuntimeMinutes,
            ep.Rating,
            MediaUrlHelper.ToDisplayUrl(ep.StillUrl),
            ep.CustomVideoPath != null ? "/api/media/files/" + ep.CustomVideoPath : null,
            ep.CustomHlsPlaylistPath != null ? "/api/media/files/" + ep.CustomHlsPlaylistPath : null,
            ep.VideoTranscodeStatus.ToString());
    }

    public async Task<List<EpisodeDto>> AddEpisodesBatchAsync(int seasonId, int count, CancellationToken ct)
    {
        var season = await db.Seasons.SingleOrDefaultAsync(s => s.Id == seasonId, ct)
            ?? throw new KeyNotFoundException("Сезон не найден.");

        count = Math.Clamp(count, 1, 50);
        var maxNum = await db.Episodes
            .Where(e => e.SeasonId == seasonId)
            .Select(e => (int?)e.EpisodeNumber)
            .MaxAsync(ct) ?? 0;

        var added = new List<Episode>();
        for (var i = 1; i <= count; i++)
        {
            var num = maxNum + i;
            var ep = new Episode
            {
                SeasonId = seasonId,
                EpisodeNumber = num,
                Name = $"Серия {num}"
            };
            db.Episodes.Add(ep);
            added.Add(ep);
        }

        await db.SaveChangesAsync(ct);
        season.EpisodeCount = await db.Episodes.CountAsync(e => e.SeasonId == seasonId, ct);
        await db.SaveChangesAsync(ct);

        return added.Select(ep => new EpisodeDto(
            ep.Id, ep.EpisodeNumber, ep.Name, ep.Overview, ep.AirDate, ep.RuntimeMinutes, ep.Rating, null, null, null, ep.VideoTranscodeStatus.ToString())).ToList();
    }

    public async Task DeleteSeasonAsync(int seasonId, CancellationToken ct)
    {
        var season = await db.Seasons.SingleOrDefaultAsync(s => s.Id == seasonId, ct)
            ?? throw new KeyNotFoundException("Сезон не найден.");
        db.Seasons.Remove(season);
        await db.SaveChangesAsync(ct);
    }

    public async Task<object> SearchAdminTitlesAsync(
        string? q, string? kind, string? source, bool? published, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 50);

        var query = db.Titles.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(kind))
        {
            if (kind.Equals("movie", StringComparison.OrdinalIgnoreCase))
                query = query.Where(t => t.Kind == TitleKind.Movie);
            else if (kind.Equals("series", StringComparison.OrdinalIgnoreCase))
                query = query.Where(t => t.Kind == TitleKind.Series);
        }

        if (!string.IsNullOrWhiteSpace(source))
        {
            if (source.Equals("manual", StringComparison.OrdinalIgnoreCase))
                query = query.Where(t => t.Source == TitleSource.Manual || t.ManualOverride);
            else if (source.Equals("kinoapi", StringComparison.OrdinalIgnoreCase))
                query = query.Where(t => t.Source == TitleSource.KinoApi);
        }

        if (published.HasValue)
            query = query.Where(t => t.IsPublished == published.Value);

        if (!string.IsNullOrWhiteSpace(q))
        {
            var trimmed = q.Trim();
            if (int.TryParse(trimmed.TrimStart('#'), out var parsedId))
            {
                var term = trimmed.ToLower();
                query = query.Where(t =>
                    t.Id == parsedId ||
                    t.TitleRu.ToLower().Contains(term) ||
                    (t.TitleOriginal != null && t.TitleOriginal.ToLower().Contains(term)));
            }
            else
            {
                var term = trimmed.ToLower();
                query = query.Where(t =>
                    t.TitleRu.ToLower().Contains(term) ||
                    (t.TitleOriginal != null && t.TitleOriginal.ToLower().Contains(term)));
            }
        }

        query = query.OrderByDescending(t => t.UpdatedAt).ThenByDescending(t => t.Id);
        var total = await query.CountAsync(ct);
        var rows = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(t => new
            {
                id = t.Id,
                titleRu = t.TitleRu,
                titleOriginal = t.TitleOriginal,
                kind = t.Kind == TitleKind.Series ? "series" : "movie",
                source = t.Source == TitleSource.Manual ? "manual" : "kinoapi",
                releaseYear = t.ReleaseYear,
                posterUrl = t.PosterUrl,
                kinopoiskRating = t.KinopoiskRating,
                isPublished = t.IsPublished,
                isFeatured = t.IsFeatured,
                manualOverride = t.ManualOverride,
                videoTranscodeStatus = t.VideoTranscodeStatus.ToString(),
                hasLocalVideo = t.CustomHlsPlaylistPath != null || t.CustomVideoPath != null,
                seasonsCount = t.Seasons.Count(),
                episodesCount = t.Seasons.SelectMany(s => s.Episodes).Count()
            })
            .ToListAsync(ct);

        var items = rows.Select(r => new
        {
            r.id,
            r.titleRu,
            r.titleOriginal,
            r.kind,
            r.source,
            r.releaseYear,
            posterUrl = MediaUrlHelper.ToDisplayUrl(r.posterUrl),
            r.kinopoiskRating,
            r.isPublished,
            r.isFeatured,
            r.manualOverride,
            r.videoTranscodeStatus,
            r.hasLocalVideo,
            r.seasonsCount,
            r.episodesCount
        }).ToList();

        return new { items, total, page, pageSize, hasMore = page * pageSize < total };
    }

    public async Task DeleteEpisodeAsync(int episodeId, CancellationToken ct)
    {
        var ep = await db.Episodes.Include(e => e.Season).SingleOrDefaultAsync(e => e.Id == episodeId, ct)
            ?? throw new KeyNotFoundException("Эпизод не найден.");
        var season = ep.Season;
        db.Episodes.Remove(ep);
        await db.SaveChangesAsync(ct);
        season.EpisodeCount = await db.Episodes.CountAsync(e => e.SeasonId == season.Id, ct);
        await db.SaveChangesAsync(ct);
    }

    public async Task<string> UploadTitlePosterAsync(int titleId, IFormFile file, CancellationToken ct)
    {
        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == titleId, ct)
            ?? throw new KeyNotFoundException("Тайтл не найден.");
        var url = await mediaService.SavePosterAsync(file, ct);
        title.PosterUrl = url;
        title.ManualOverride = true;
        title.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return url;
    }

    public async Task<string> UploadTitleBackdropAsync(int titleId, IFormFile file, CancellationToken ct)
    {
        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == titleId, ct)
            ?? throw new KeyNotFoundException("Тайтл не найден.");
        var url = await mediaService.SaveImageAsync(file, "backdrops", ct);
        title.BackdropUrl = url;
        title.ManualOverride = true;
        title.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return url;
    }

    public async Task<object> UploadTitleVideoAsync(int titleId, IFormFile file, CancellationToken ct)
    {
        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == titleId, ct)
            ?? throw new KeyNotFoundException("Тайтл не найден.");
        var rel = await mediaService.SaveVideoAsync(file, ct);
        title.CustomVideoPath = rel;
        title.CustomHlsPlaylistPath = null;
        title.VideoTranscodeStatus = VideoTranscodeStatus.Pending;
        title.ManualOverride = true;
        title.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await transcodeQueue.EnqueueAsync(new TranscodeJob(false, title.Id, rel), ct);
        return new { customVideoUrl = "/api/media/files/" + rel, status = title.VideoTranscodeStatus.ToString() };
    }

    public async Task<object> UploadEpisodeVideoAsync(int episodeId, IFormFile file, CancellationToken ct)
    {
        var ep = await db.Episodes.SingleOrDefaultAsync(e => e.Id == episodeId, ct)
            ?? throw new KeyNotFoundException("Эпизод не найден.");
        var rel = await mediaService.SaveVideoAsync(file, ct);
        ep.CustomVideoPath = rel;
        ep.CustomHlsPlaylistPath = null;
        ep.VideoTranscodeStatus = VideoTranscodeStatus.Pending;
        await db.SaveChangesAsync(ct);
        await transcodeQueue.EnqueueAsync(new TranscodeJob(true, ep.Id, rel), ct);
        return new { customVideoUrl = "/api/media/files/" + rel, status = ep.VideoTranscodeStatus.ToString() };
    }

    public async Task<object> ImportCollectionBatchAsync(ImportCollectionRequest req, CancellationToken ct)
    {
        var limit = Math.Clamp(req.Count, 1, 20);
        var collection = await kinoApi.GetCollectionAsync(req.CollectionSlug, 1, limit, ct);
        var imported = new List<TitleSummaryDto>();

        foreach (var card in collection.Items)
        {
            var lookup = card.BestLookup();
            if (lookup is null) continue;
            try
            {
                var detail = await catalogService.MaterializeFromKinoAsync(
                    lookup.Value.Source, lookup.Value.ExternalId, card.Kind, req.ImportEpisodes, false, null, ct);
                imported.Add(new TitleSummaryDto(
                    detail.Id, detail.TmdbId, detail.KinopoiskId, detail.ImdbId, detail.Kind, detail.Source,
                    detail.TitleRu, detail.TitleOriginal, detail.ShortDescription, detail.ReleaseYear, detail.RuntimeMinutes,
                    detail.AgeRating, detail.PosterUrl, detail.BackdropUrl, detail.KinopoiskRating, detail.ImdbRating,
                    detail.LocalRatingAvg, detail.LocalRatingCount, detail.ViewCount, detail.Genres, detail.Countries,
                    !string.IsNullOrWhiteSpace(detail.CustomVideoUrl) || !string.IsNullOrWhiteSpace(detail.CustomHlsUrl),
                    detail.IsFeatured));
            }
            catch
            {
                // Continue importing remaining items if one lookup fails
            }
        }

        return new { requested = limit, importedCount = imported.Count, items = imported };
    }

    public async Task<object> GetGenresAsync(CancellationToken ct)
    {
        return await db.Genres.AsNoTracking()
            .OrderBy(g => g.Name)
            .Select(g => new { id = g.Id, name = g.Name, slug = g.Slug, titlesCount = g.TitleGenres.Count })
            .ToListAsync(ct);
    }

    public async Task<object> CreateGenreAsync(string name, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new ArgumentException("Укажите название жанра.");
        var clean = name.Trim().ToLowerInvariant();
        var slug = MediaUrlHelper.Slugify(clean);
        if (await db.Genres.AnyAsync(g => g.Name == clean || g.Slug == slug, ct))
            throw new ArgumentException("Такой жанр уже существует.");
        var g = new Genre { Name = clean, Slug = slug };
        db.Genres.Add(g);
        await db.SaveChangesAsync(ct);
        return new { id = g.Id, name = g.Name, slug = g.Slug, titlesCount = 0 };
    }

    public async Task DeleteGenreAsync(int id, CancellationToken ct)
    {
        var g = await db.Genres.SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new KeyNotFoundException("Жанр не найден.");
        db.Genres.Remove(g);
        await db.SaveChangesAsync(ct);
    }

    public async Task<object> GetPeopleAsync(string? q, CancellationToken ct)
    {
        var query = db.People.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(p => p.NameRu.ToLower().Contains(term) || (p.NameEn != null && p.NameEn.ToLower().Contains(term)));
        }
        return await query.OrderBy(p => p.NameRu).Take(120)
            .Select(p => new
            {
                id = p.Id,
                nameRu = p.NameRu,
                nameEn = p.NameEn,
                birthDate = p.BirthDate,
                creditsCount = p.Credits.Count
            })
            .ToListAsync(ct);
    }

    public async Task<object> CreatePersonAsync(UpsertPersonRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.NameRu)) throw new ArgumentException("Укажите имя персоны.");
        var p = new Person
        {
            NameRu = req.NameRu.Trim(),
            NameEn = req.NameEn?.Trim(),
            PhotoUrl = string.IsNullOrWhiteSpace(req.PhotoUrl) ? null : req.PhotoUrl.Trim(),
            BirthDate = req.BirthDate?.Trim(),
            Bio = req.Bio?.Trim()
        };
        db.People.Add(p);
        await db.SaveChangesAsync(ct);
        return new { id = p.Id, nameRu = p.NameRu, nameEn = p.NameEn, birthDate = p.BirthDate, creditsCount = 0 };
    }

    public async Task DeletePersonAsync(int id, CancellationToken ct)
    {
        var p = await db.People.SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new KeyNotFoundException("Персона не найдена.");
        db.People.Remove(p);
        await db.SaveChangesAsync(ct);
    }

    public async Task<object> GetCommentsModerationAsync(CancellationToken ct)
    {
        return await db.Comments
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Title)
            .OrderByDescending(c => c.CreatedAt)
            .Take(100)
            .Select(c => new
            {
                id = c.Id,
                titleId = c.TitleId,
                titleRu = c.Title.TitleRu,
                username = c.User.Username,
                displayName = c.User.DisplayName,
                body = c.Body,
                isSpoiler = c.IsSpoiler,
                isHidden = c.IsHidden,
                likesCount = c.LikesCount,
                createdAt = c.CreatedAt
            })
            .ToListAsync(ct);
    }

    public async Task SetCommentVisibilityAsync(int commentId, bool isHidden, CancellationToken ct)
    {
        var c = await db.Comments.SingleOrDefaultAsync(x => x.Id == commentId, ct)
            ?? throw new KeyNotFoundException("Комментарий не найден.");
        c.IsHidden = isHidden;
        await db.SaveChangesAsync(ct);
    }

    public async Task<object> GetUsersAsync(CancellationToken ct)
    {
        return await db.Users
            .AsNoTracking()
            .OrderBy(u => u.Id)
            .Select(u => new
            {
                id = u.Id,
                username = u.Username,
                email = u.Email,
                displayName = u.DisplayName,
                role = u.Role.ToString(),
                createdAt = u.CreatedAt,
                libraryCount = u.LibraryEntries.Count,
                ratingsCount = u.Ratings.Count,
                commentsCount = u.Comments.Count
            })
            .ToListAsync(ct);
    }

    public async Task UpdateUserRoleAsync(int currentAdminId, int userId, string roleRaw, CancellationToken ct)
    {
        if (!Enum.TryParse<UserRole>(roleRaw, true, out var role))
            throw new ArgumentException("Недопустимая роль.");
        if (currentAdminId == userId && role != UserRole.Admin)
            throw new ArgumentException("Нельзя понизить собственную роль администратора.");
        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new KeyNotFoundException("Пользователь не найден.");
        user.Role = role;
        await db.SaveChangesAsync(ct);
    }

    public async Task DeleteUserAsync(int currentAdminId, int userId, CancellationToken ct)
    {
        if (currentAdminId == userId)
            throw new ArgumentException("Нельзя удалить собственный аккаунт.");

        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new KeyNotFoundException("Пользователь не найден.");

        if (user.Role == UserRole.Admin && await db.Users.CountAsync(u => u.Role == UserRole.Admin, ct) <= 1)
            throw new ArgumentException("Нельзя удалить последнего администратора.");

        if (await db.Articles.AnyAsync(a => a.AuthorId == userId, ct))
            throw new ArgumentException("У пользователя есть статьи в журнале — сначала удалите их.");

        db.Users.Remove(user);
        await db.SaveChangesAsync(ct);
    }
}
