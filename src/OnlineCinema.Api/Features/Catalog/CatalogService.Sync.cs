using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Mapping;
using OnlineCinema.Infrastructure.KinoApi;

namespace OnlineCinema.Api.Features.Catalog;

public sealed partial class CatalogService
{
    public async Task<int> UpsertCardsBulkAsync(IReadOnlyList<KinoTitleCard> cards, CancellationToken ct)
    {
        if (cards.Count == 0)
            return 0;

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
            if (existingGenres.ContainsKey(gName))
                continue;
            var slug = MediaUrlHelper.Slugify(gName);
            if (string.IsNullOrWhiteSpace(slug))
                slug = $"genre-{Math.Abs(gName.GetHashCode())}";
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
            if (!seenInBatch.Add(dedupeKey))
                continue;

            var existing = existingList.FirstOrDefault(t =>
                (card.TmdbId.HasValue && t.TmdbId == card.TmdbId.Value && t.Kind == card.Kind) ||
                (card.KinopoiskId.HasValue && t.KinopoiskId == card.KinopoiskId.Value));

            if (existing is null)
            {
                var entity = CreateTitleFromCard(card);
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
                ApplyCardUpdate(existing, card, fullDetail: false);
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
            existing = CreateTitleFromCard(card);
            db.Titles.Add(existing);
            await db.SaveChangesAsync(ct);
            await SyncGenresAsync(existing, card.Genres, ct);
        }
        else if (!existing.ManualOverride)
        {
            ApplyCardUpdate(existing, card, fullDetail: true);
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
                    if (title.Countries.Count == 0 && full.Countries.Count > 0)
                        title.Countries = [.. full.Countries];
                    if (title.Voiceovers.Count == 0 && full.Voiceovers.Count > 0)
                        title.Voiceovers = [.. full.Voiceovers];
                    await SyncGenresAsync(title, full.Genres, ct);
                    (source, extId) = BestLookup(title) ?? (source, extId);
                }
            }

            if (title.Credits.Count == 0)
            {
                foreach (var c in (await kinoApi.GetTitleCreditsAsync(source, extId, title.Kind, ct)).Take(24))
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

                    if (!await db.TitleCredits.AnyAsync(
                        tc => tc.TitleId == title.Id && tc.PersonId == person.Id && tc.Profession == c.Profession, ct))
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

            if (title.Kind == TitleKind.Series && loadEpisodes && title.Seasons.Count == 0)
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
            if (string.IsNullOrWhiteSpace(slug))
                slug = $"genre-{Math.Abs(name.GetHashCode())}";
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
        if (cards.Count == 0)
            return [];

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

            var status = m is not null && myStatuses.TryGetValue(m.Id, out var st) ? st : null;

            return CinemaMapper.ToSummary(c) with
            {
                LocalId = m?.Id,
                PosterUrl = MediaUrlHelper.ToDisplayUrl(m?.PosterUrl ?? c.PosterUrl),
                BackdropUrl = MediaUrlHelper.ToDisplayUrl(m?.BackdropUrl ?? c.BackdropUrl),
                LocalRatingAvg = m?.LocalRatingAvg ?? 0m,
                LocalRatingCount = m?.LocalRatingCount ?? 0,
                ViewCount = m?.ViewCount ?? 0,
                HasLocalVideo = !string.IsNullOrWhiteSpace(m?.CustomVideoPath) || !string.IsNullOrWhiteSpace(m?.CustomHlsPlaylistPath),
                MyStatus = status
            };
        }).ToList();
    }

    public async Task<List<TitleSummaryDto>> MapLocalWithStatusesAsync(List<Title> items, int? currentUserId, CancellationToken ct)
    {
        if (items.Count == 0)
            return [];

        Dictionary<int, string> myStatuses = [];
        if (currentUserId.HasValue)
        {
            var ids = items.Select(t => t.Id).ToList();
            myStatuses = await db.UserLibraryEntries.AsNoTracking()
                .Where(e => e.UserId == currentUserId.Value && ids.Contains(e.TitleId))
                .ToDictionaryAsync(e => e.TitleId, e => e.Status.ToString(), ct);
        }

        return items.Select(t => CinemaMapper.ToSummary(t, myStatuses.TryGetValue(t.Id, out var st) ? st : null)).ToList();
    }

    private static Title CreateTitleFromCard(KinoTitleCard card) => new()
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

    private static void ApplyCardUpdate(Title existing, KinoTitleCard card, bool fullDetail)
    {
        existing.TmdbId ??= card.TmdbId;
        existing.KinopoiskId ??= card.KinopoiskId;
        existing.ImdbId ??= card.ImdbId;
        existing.TitleRu = card.TitleRu;
        existing.TitleOriginal = fullDetail ? card.TitleOriginal ?? existing.TitleOriginal : existing.TitleOriginal ?? card.TitleOriginal;
        existing.ShortDescription = fullDetail ? card.ShortDescription ?? existing.ShortDescription : existing.ShortDescription ?? card.ShortDescription;
        if (!string.IsNullOrWhiteSpace(card.Description) && (fullDetail || string.IsNullOrWhiteSpace(existing.Description)))
            existing.Description = card.Description;

        if (fullDetail)
        {
            existing.Tagline = card.Tagline ?? existing.Tagline;
            existing.ReleaseYear = card.ReleaseYear ?? existing.ReleaseYear;
            existing.ReleaseDate = card.ReleaseDate ?? existing.ReleaseDate;
            existing.RuntimeMinutes = card.RuntimeMinutes ?? existing.RuntimeMinutes;
            existing.AgeRating = card.AgeRating ?? existing.AgeRating;
            existing.Status = card.Status ?? existing.Status;
            existing.PosterUrl = card.PosterUrl ?? existing.PosterUrl;
            existing.BackdropUrl = card.BackdropUrl ?? existing.BackdropUrl;
            existing.LogoUrl = card.LogoUrl ?? existing.LogoUrl;
            existing.TrailerYoutubeId = card.TrailerYoutubeId ?? existing.TrailerYoutubeId;
            existing.KinopoiskVotes = card.KinopoiskVotes ?? existing.KinopoiskVotes;
            existing.ImdbVotes = card.ImdbVotes ?? existing.ImdbVotes;
            if (card.Countries.Count > 0)
                existing.Countries = [.. card.Countries];
            if (card.Voiceovers.Count > 0)
                existing.Voiceovers = [.. card.Voiceovers];
        }
        else
        {
            existing.PosterUrl ??= card.PosterUrl;
            existing.BackdropUrl ??= card.BackdropUrl;
            existing.TrailerYoutubeId ??= card.TrailerYoutubeId;
        }

        existing.KinopoiskRating = card.KinopoiskRating ?? existing.KinopoiskRating;
        existing.ImdbRating = card.ImdbRating ?? existing.ImdbRating;
        existing.TmdbRating = card.TmdbRating ?? existing.TmdbRating;
        existing.LastSyncedAt = DateTimeOffset.UtcNow;
        existing.UpdatedAt = DateTimeOffset.UtcNow;
    }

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
            if (found is not null)
                return found;
        }
        if (card.KinopoiskId.HasValue)
        {
            var found = await q.FirstOrDefaultAsync(t => t.KinopoiskId == card.KinopoiskId.Value, ct);
            if (found is not null)
                return found;
        }
        if (!string.IsNullOrWhiteSpace(card.ImdbId))
        {
            var found = await q.FirstOrDefaultAsync(t => t.ImdbId == card.ImdbId && t.Kind == card.Kind, ct);
            if (found is not null)
                return found;
        }
        return null;
    }

    private static (string Source, string ExternalId)? BestLookup(Title t)
    {
        if (t.TmdbId.HasValue)
            return ("tmdb", t.TmdbId.Value.ToString());
        if (t.KinopoiskId.HasValue)
            return ("kinopoisk", t.KinopoiskId.Value.ToString());
        return !string.IsNullOrWhiteSpace(t.ImdbId) ? ("imdb", t.ImdbId) : null;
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
