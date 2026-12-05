using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Mapping;

namespace OnlineCinema.Api.Features.Admin;

public sealed partial class AdminService
{
    public async Task<TitleDetailDto> CreateManualTitleAsync(UpsertManualTitleRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.TitleRu))
            throw new ArgumentException("Укажите название фильма или сериала.");

        var title = new Title
        {
            Source = TitleSource.Manual,
            DetailsLoaded = true,
            CreatedAt = DateTimeOffset.UtcNow
        };
        ApplyTitleRequest(title, req, overwriteEmptyMediaOnly: false);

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

        ApplyTitleRequest(title, req, overwriteEmptyMediaOnly: true);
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

        if (await db.Seasons.AnyAsync(s => s.TitleId == titleId && s.SeasonNumber == req.SeasonNumber, ct))
            throw new ArgumentException($"Сезон {req.SeasonNumber} уже существует.");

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

        return CinemaMapper.ToSeason(season);
    }

    public async Task<EpisodeDto> AddEpisodeAsync(int seasonId, CreateEpisodeRequest req, CancellationToken ct)
    {
        var season = await db.Seasons.SingleOrDefaultAsync(s => s.Id == seasonId, ct)
            ?? throw new KeyNotFoundException("Сезон не найден.");

        if (await db.Episodes.AnyAsync(e => e.SeasonId == seasonId && e.EpisodeNumber == req.EpisodeNumber, ct))
            throw new ArgumentException($"Эпизод {req.EpisodeNumber} уже существует.");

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

        return CinemaMapper.ToEpisode(ep);
    }

    public async Task<EpisodeDto> UpdateEpisodeAsync(int episodeId, CreateEpisodeRequest req, CancellationToken ct)
    {
        var ep = await db.Episodes.SingleOrDefaultAsync(e => e.Id == episodeId, ct)
            ?? throw new KeyNotFoundException("Эпизод не найден.");

        if (req.EpisodeNumber > 0 && req.EpisodeNumber != ep.EpisodeNumber)
        {
            var conflict = await db.Episodes.AnyAsync(
                e => e.SeasonId == ep.SeasonId && e.EpisodeNumber == req.EpisodeNumber && e.Id != episodeId, ct);
            if (conflict)
                throw new ArgumentException($"Эпизод {req.EpisodeNumber} уже существует в этом сезоне.");
            ep.EpisodeNumber = req.EpisodeNumber;
        }

        if (!string.IsNullOrWhiteSpace(req.Name))
            ep.Name = req.Name.Trim();
        ep.Overview = req.Overview?.Trim();
        ep.AirDate = req.AirDate?.Trim();
        ep.RuntimeMinutes = req.RuntimeMinutes;
        await db.SaveChangesAsync(ct);

        return CinemaMapper.ToEpisode(ep);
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

        var added = new List<Episode>(count);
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

        return added.Select(CinemaMapper.ToEpisode).ToList();
    }

    public async Task DeleteSeasonAsync(int seasonId, CancellationToken ct)
    {
        var season = await db.Seasons.SingleOrDefaultAsync(s => s.Id == seasonId, ct)
            ?? throw new KeyNotFoundException("Сезон не найден.");
        db.Seasons.Remove(season);
        await db.SaveChangesAsync(ct);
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

    public async Task<object> SearchAdminTitlesAsync(
        string? q, string? kind, string? source, bool? published, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 50);

        var query = db.Titles.AsNoTracking().AsQueryable();

        if (kind?.Equals("movie", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Kind == TitleKind.Movie);
        else if (kind?.Equals("series", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Kind == TitleKind.Series);

        if (source?.Equals("manual", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Source == TitleSource.Manual || t.ManualOverride);
        else if (source?.Equals("kinoapi", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Source == TitleSource.KinoApi);

        if (published.HasValue)
            query = query.Where(t => t.IsPublished == published.Value);

        if (!string.IsNullOrWhiteSpace(q))
        {
            var trimmed = q.Trim();
            var term = trimmed.ToLower();
            var hasId = int.TryParse(trimmed.TrimStart('#'), out var parsedId);
            query = query.Where(t =>
                (hasId && t.Id == parsedId) ||
                t.TitleRu.ToLower().Contains(term) ||
                (t.TitleOriginal != null && t.TitleOriginal.ToLower().Contains(term)));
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
        await transcodeQueue.EnqueueAsync(new(false, title.Id, rel), ct);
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
        await transcodeQueue.EnqueueAsync(new(true, ep.Id, rel), ct);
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
            if (lookup is null)
                continue;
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

    private static void ApplyTitleRequest(Title title, UpsertManualTitleRequest req, bool overwriteEmptyMediaOnly)
    {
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
        if (!overwriteEmptyMediaOnly || !string.IsNullOrWhiteSpace(req.PosterUrl))
            title.PosterUrl = string.IsNullOrWhiteSpace(req.PosterUrl) ? null : req.PosterUrl.Trim();
        if (!overwriteEmptyMediaOnly || !string.IsNullOrWhiteSpace(req.BackdropUrl))
            title.BackdropUrl = string.IsNullOrWhiteSpace(req.BackdropUrl) ? null : req.BackdropUrl.Trim();
        title.TrailerYoutubeId = string.IsNullOrWhiteSpace(req.TrailerYoutubeId) ? null : req.TrailerYoutubeId.Trim();
        title.ExternalPlayerUrl = string.IsNullOrWhiteSpace(req.ExternalPlayerUrl) ? null : req.ExternalPlayerUrl.Trim();
        title.KinopoiskRating = req.KinopoiskRating;
        title.ImdbRating = req.ImdbRating;
        title.Countries = req.Countries.Where(c => !string.IsNullOrWhiteSpace(c)).Select(c => c.Trim()).Distinct().ToList();
        title.IsPublished = req.IsPublished;
        title.IsFeatured = req.IsFeatured;
        title.UpdatedAt = DateTimeOffset.UtcNow;
    }
}
