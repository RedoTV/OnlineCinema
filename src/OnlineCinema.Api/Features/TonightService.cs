using System.Numerics.Tensors;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Features;

public sealed record TonightParticipant(
    string Name,
    List<string> PreferredGenres,
    List<string> ExcludedGenres);

public sealed record TonightRequest(
    string? Mood,
    string? Kind,
    int? MaxRuntimeMinutes,
    int? YearFrom,
    int? YearTo,
    decimal? MinRating,
    bool ExcludeWatched,
    List<TonightParticipant> Participants,
    string? GenreMatchMode = "all",
    string? Prompt = null,
    bool UseAi = true);

public sealed record CreateRoomRequest(
    string Name,
    string? Mood,
    string? Kind,
    int? MaxRuntimeMinutes,
    decimal? MinRating,
    bool ExcludeWatched);

public sealed record JoinRoomParticipantRequest(
    string DisplayName,
    List<string> PreferredGenres,
    List<string> ExcludedGenres,
    bool IncludeWatchHistory);

public sealed record TonightCandidateDto(
    TitleSummaryDto Title,
    int MatchScore,
    List<string> Reasons,
    List<string>? MatchedGenres = null,
    List<string>? MissingGenres = null,
    bool IsExactMatch = true,
    string? AiPitch = null,
    bool UsedAi = false);

public sealed class TonightService(CinemaDbContext db, IAiCuratorClient? aiCurator = null)
{
    private static readonly Dictionary<string, string[]> MoodGenreMap = new(StringComparer.OrdinalIgnoreCase)
    {
        ["cozy"] = ["комедия", "мелодрама", "семейный", "приключения", "мультфильм"],
        ["tense"] = ["триллер", "детектив", "криминал", "боевик", "ужасы"],
        ["mindbend"] = ["фантастика", "триллер", "детектив", "фэнтези"],
        ["deep"] = ["драма", "биография", "история", "военный"],
        ["action"] = ["боевик", "приключения", "фантастика", "фэнтези"]
    };

    public Task<List<TonightCandidateDto>> RecommendAsync(TonightRequest request, int? currentUserId, CancellationToken ct) =>
        ComputeRecommendationsAsync(request, currentUserId.HasValue ? [currentUserId.Value] : [], ct);

    public async Task<SelectionRoomDto> CreateRoomAsync(CreateRoomRequest req, int? creatorUserId, string? creatorName, CancellationToken ct)
    {
        var code = Convert.ToHexString(RandomNumberGenerator.GetBytes(4)).ToLowerInvariant();
        var room = new SelectionRoom
        {
            Code = code,
            Name = string.IsNullOrWhiteSpace(req.Name) ? "Вечерний кинозал" : req.Name.Trim(),
            CreatorUserId = creatorUserId,
            Mood = string.IsNullOrWhiteSpace(req.Mood) ? null : req.Mood.Trim(),
            Kind = string.IsNullOrWhiteSpace(req.Kind) ? null : req.Kind.Trim(),
            MaxRuntimeMinutes = req.MaxRuntimeMinutes,
            MinRating = req.MinRating,
            ExcludeWatched = req.ExcludeWatched,
            CreatedAt = DateTimeOffset.UtcNow,
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(3)
        };
        db.SelectionRooms.Add(room);
        await db.SaveChangesAsync(ct);

        if (!string.IsNullOrWhiteSpace(creatorName))
        {
            db.SelectionRoomParticipants.Add(new SelectionRoomParticipant
            {
                RoomId = room.Id,
                UserId = creatorUserId,
                DisplayName = creatorName.Trim(),
                IncludeWatchHistory = creatorUserId.HasValue
            });
            await db.SaveChangesAsync(ct);
        }

        return (await GetRoomAsync(code, ct))!;
    }

    public async Task<SelectionRoomDto?> GetRoomAsync(string code, CancellationToken ct)
    {
        var room = await db.SelectionRooms
            .AsNoTracking()
            .Include(r => r.Participants)
            .SingleOrDefaultAsync(r => r.Code == code.Trim().ToLowerInvariant(), ct);
        if (room is null) return null;

        return new SelectionRoomDto(
            room.Id,
            room.Code,
            room.Name,
            room.Mood,
            room.Kind,
            room.MaxRuntimeMinutes,
            room.MinRating,
            room.ExcludeWatched,
            room.CreatedAt,
            room.Participants.OrderBy(p => p.JoinedAt).Select(p => new SelectionParticipantDto(
                p.Id,
                p.UserId,
                p.DisplayName,
                p.PreferredGenres,
                p.ExcludedGenres,
                p.IncludeWatchHistory)).ToList());
    }

    public async Task<SelectionRoomDto> UpsertParticipantAsync(string code, int? userId, JoinRoomParticipantRequest req, CancellationToken ct)
    {
        var room = await db.SelectionRooms
            .Include(r => r.Participants)
            .SingleOrDefaultAsync(r => r.Code == code.Trim().ToLowerInvariant(), ct)
            ?? throw new KeyNotFoundException("Комната не найдена.");

        if (string.IsNullOrWhiteSpace(req.DisplayName))
            throw new ArgumentException("Укажите имя участника.");

        var existing = userId.HasValue
            ? room.Participants.FirstOrDefault(p => p.UserId == userId.Value)
            : room.Participants.FirstOrDefault(p => p.DisplayName.Equals(req.DisplayName.Trim(), StringComparison.OrdinalIgnoreCase));

        if (existing is null)
        {
            if (room.Participants.Count >= 5)
                throw new ArgumentException("В комнате уже максимум участников (5).");

            db.SelectionRoomParticipants.Add(new SelectionRoomParticipant
            {
                RoomId = room.Id,
                UserId = userId,
                DisplayName = req.DisplayName.Trim(),
                PreferredGenres = req.PreferredGenres.Where(g => !string.IsNullOrWhiteSpace(g)).Select(g => g.Trim().ToLowerInvariant()).Distinct().ToList(),
                ExcludedGenres = req.ExcludedGenres.Where(g => !string.IsNullOrWhiteSpace(g)).Select(g => g.Trim().ToLowerInvariant()).Distinct().ToList(),
                IncludeWatchHistory = userId.HasValue && req.IncludeWatchHistory,
                JoinedAt = DateTimeOffset.UtcNow
            });
        }
        else
        {
            existing.DisplayName = req.DisplayName.Trim();
            existing.PreferredGenres = req.PreferredGenres.Where(g => !string.IsNullOrWhiteSpace(g)).Select(g => g.Trim().ToLowerInvariant()).Distinct().ToList();
            existing.ExcludedGenres = req.ExcludedGenres.Where(g => !string.IsNullOrWhiteSpace(g)).Select(g => g.Trim().ToLowerInvariant()).Distinct().ToList();
            existing.IncludeWatchHistory = userId.HasValue && req.IncludeWatchHistory;
        }

        await db.SaveChangesAsync(ct);
        return (await GetRoomAsync(code, ct))!;
    }

    public async Task<SelectionRoomDto> RemoveParticipantAsync(string code, int participantId, CancellationToken ct)
    {
        var room = await db.SelectionRooms
            .Include(r => r.Participants)
            .SingleOrDefaultAsync(r => r.Code == code.Trim().ToLowerInvariant(), ct)
            ?? throw new KeyNotFoundException("Комната не найдена.");

        var p = room.Participants.FirstOrDefault(x => x.Id == participantId);
        if (p is not null)
        {
            db.SelectionRoomParticipants.Remove(p);
            await db.SaveChangesAsync(ct);
        }
        return (await GetRoomAsync(code, ct))!;
    }

    public Task<List<TonightCandidateDto>> RecommendForRoomAsync(string code, CancellationToken ct) =>
        RecommendForRoomAsync(code, null, ct);

    public async Task<List<TonightCandidateDto>> RecommendForRoomAsync(string code, string? genreMatchMode, CancellationToken ct)
    {
        var room = await db.SelectionRooms
            .AsNoTracking()
            .Include(r => r.Participants)
            .SingleOrDefaultAsync(r => r.Code == code.Trim().ToLowerInvariant(), ct)
            ?? throw new KeyNotFoundException("Комната не найдена.");

        var participants = room.Participants
            .Select(p => new TonightParticipant(p.DisplayName, p.PreferredGenres, p.ExcludedGenres))
            .ToList();

        var historyUserIds = room.Participants
            .Where(p => p.IncludeWatchHistory && p.UserId.HasValue)
            .Select(p => p.UserId!.Value)
            .Distinct()
            .ToList();

        var req = new TonightRequest(
            room.Mood,
            room.Kind,
            room.MaxRuntimeMinutes,
            room.YearFrom,
            room.YearTo,
            room.MinRating,
            room.ExcludeWatched,
            participants,
            string.IsNullOrWhiteSpace(genreMatchMode) ? "all" : genreMatchMode.Trim().ToLowerInvariant());

        return await ComputeRecommendationsAsync(req, historyUserIds, ct);
    }

    private async Task<List<TonightCandidateDto>> ComputeRecommendationsAsync(
        TonightRequest request, List<int> historyUserIds, CancellationToken ct)
    {
        var query = db.Titles
            .AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Where(t => t.IsPublished);

        if (request.Kind?.Equals("movie", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Kind == TitleKind.Movie);
        else if (request.Kind?.Equals("series", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(t => t.Kind == TitleKind.Series);

        if (request.YearFrom.HasValue)
            query = query.Where(t => t.ReleaseYear >= request.YearFrom.Value);
        if (request.YearTo.HasValue)
            query = query.Where(t => t.ReleaseYear <= request.YearTo.Value);
        if (request.MaxRuntimeMinutes is > 0)
            query = query.Where(t => t.RuntimeMinutes == null || t.RuntimeMinutes <= request.MaxRuntimeMinutes.Value);

        var candidates = await query.ToListAsync(ct);

        HashSet<int> watchedIds = [];
        if (request.ExcludeWatched && historyUserIds.Count > 0)
        {
            var ids = await db.UserLibraryEntries.AsNoTracking()
                .Where(e => historyUserIds.Contains(e.UserId) && e.Status == LibraryStatus.Completed)
                .Select(e => e.TitleId)
                .ToListAsync(ct);
            watchedIds = ids.ToHashSet();
        }

        HashSet<string> historyPreferredGenres = [];
        if (historyUserIds.Count > 0)
        {
            var likedTitles = await db.UserRatings.AsNoTracking()
                .Where(r => historyUserIds.Contains(r.UserId) && r.Score >= 7)
                .Select(r => r.TitleId)
                .ToListAsync(ct);
            if (likedTitles.Count > 0)
            {
                historyPreferredGenres = (await db.TitleGenres.AsNoTracking()
                    .Where(tg => likedTitles.Contains(tg.TitleId))
                    .Select(tg => tg.Genre.Name.ToLower())
                    .Distinct()
                    .ToListAsync(ct)).ToHashSet();
            }
        }

        var participants = (request.Participants.Count > 0
                ? request.Participants.Take(5)
                : [new TonightParticipant("Вы", [], [])])
            .Select(p => new TonightParticipant(
                p.Name,
                p.PreferredGenres.Where(g => !string.IsNullOrWhiteSpace(g)).Select(g => g.Trim().ToLowerInvariant()).Distinct().ToList(),
                p.ExcludedGenres.Where(g => !string.IsNullOrWhiteSpace(g)).Select(g => g.Trim().ToLowerInvariant()).Distinct().ToList()))
            .ToList();

        var excludedAll = participants.SelectMany(p => p.ExcludedGenres).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var strictAllMode = !string.Equals(request.GenreMatchMode, "any", StringComparison.OrdinalIgnoreCase);

        // Build shared genre taste vector using participant votes, mood weights, and personal history
        var allRequestedGenres = participants
            .SelectMany(p => p.PreferredGenres)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        MoodGenreMap.TryGetValue(request.Mood ?? string.Empty, out var moodGenres);
        var moodSet = moodGenres?.ToHashSet(StringComparer.OrdinalIgnoreCase) ?? [];

        var featureWeights = new Dictionary<string, float>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in participants)
        {
            foreach (var g in p.PreferredGenres)
            {
                featureWeights[g] = featureWeights.GetValueOrDefault(g) + 1.0f;
            }
        }
        foreach (var g in moodSet)
        {
            if (!excludedAll.Contains(g) && !featureWeights.ContainsKey(g))
                featureWeights[g] = 0.45f;
        }
        foreach (var g in historyPreferredGenres)
        {
            if (!excludedAll.Contains(g) && !featureWeights.ContainsKey(g))
                featureWeights[g] = 0.30f;
        }

        var vocab = featureWeights.Keys.ToList();
        var targetVector = vocab.Select(g => featureWeights[g]).ToArray();
        var hasTargetFeatures = vocab.Count > 0;
        var activeParticipants = participants.Where(p => p.PreferredGenres.Count > 0).ToList();

        var evaluated = new List<(TonightCandidateDto Dto, bool AllRequestedPresent, float Cosine, double Rating, int Views)>();
        var titleVector = hasTargetFeatures ? new float[vocab.Count] : [];

        foreach (var t in candidates)
        {
            if (watchedIds.Contains(t.Id)) continue;

            var titleGenres = t.TitleGenres.Select(tg => tg.Genre.Name.ToLowerInvariant()).ToHashSet();
            if (excludedAll.Overlaps(titleGenres)) continue;

            var effectiveRating = new[]
            {
                (double)(t.KinopoiskRating ?? 0m),
                (double)(t.ImdbRating ?? 0m),
                (double)t.LocalRatingAvg
            }.Max();

            if (request.MinRating.HasValue && (decimal)effectiveRating < request.MinRating.Value)
                continue;

            var matchedGenres = allRequestedGenres.Where(titleGenres.Contains).ToList();
            var missingGenres = allRequestedGenres.Where(g => !titleGenres.Contains(g)).ToList();

            var participantsSatisfied = activeParticipants.Count(p => p.PreferredGenres.Any(titleGenres.Contains));
            var allParticipantsSatisfied = activeParticipants.Count == 0 || participantsSatisfied == activeParticipants.Count;
            var allRequestedPresent = allRequestedGenres.Count == 0 || missingGenres.Count == 0;

            // Solo user or multi-genre strict check requires all selected genres to be present;
            // multi-participant group requires every participant satisfied and strongly prefers all selected genres together.
            var isExactMatch = activeParticipants.Count <= 1
                ? allRequestedPresent
                : allParticipantsSatisfied;

            float cosine = 0f;
            if (hasTargetFeatures)
            {
                for (var i = 0; i < vocab.Count; i++)
                    titleVector[i] = titleGenres.Contains(vocab[i]) ? 1.0f : 0.0f;

                cosine = TensorPrimitives.Norm(titleVector) > 0f
                    ? TensorPrimitives.CosineSimilarity(targetVector, titleVector)
                    : 0f;
            }

            var matchScore = hasTargetFeatures
                ? Math.Clamp((int)Math.Round(cosine * 100f), 1, 100)
                : Math.Clamp((int)Math.Round(effectiveRating * 10.0), 1, 100);

            var reasons = BuildReasons(
                t,
                titleGenres,
                allRequestedGenres,
                matchedGenres,
                missingGenres,
                activeParticipants.Count,
                participantsSatisfied,
                moodSet,
                historyPreferredGenres,
                effectiveRating,
                request.MaxRuntimeMinutes);

            var dto = new TonightCandidateDto(
                CatalogService.ToSummary(t),
                matchScore,
                reasons,
                matchedGenres,
                missingGenres,
                isExactMatch);

            evaluated.Add((dto, allRequestedPresent, cosine, effectiveRating, t.ViewCount));
        }

        List<(TonightCandidateDto Dto, bool AllRequestedPresent, float Cosine, double Rating, int Views)> pool;
        if (strictAllMode && allRequestedGenres.Count > 0)
        {
            var exactHits = evaluated.Where(x => x.Dto.IsExactMatch).ToList();
            pool = exactHits.Count > 0 ? exactHits : evaluated;
        }
        else
        {
            pool = evaluated;
        }

        var ranked = pool
            .OrderByDescending(x => x.AllRequestedPresent)
            .ThenByDescending(x => x.Dto.IsExactMatch)
            .ThenByDescending(x => x.Cosine)
            .ThenByDescending(x => x.Rating)
            .ThenByDescending(x => x.Views)
            .Take(24)
            .ToList();

        var hasSignals = !string.IsNullOrWhiteSpace(request.Prompt)
            || allRequestedGenres.Count > 0
            || !string.IsNullOrWhiteSpace(request.Mood);

        if (request.UseAi && aiCurator is { IsConfigured: true } && hasSignals && ranked.Count > 0)
        {
            var prelist = ranked.Select(x => x.Dto).ToList();
            var aiPicks = await aiCurator.CurateAsync(request.Prompt, request, prelist, ct);
            if (aiPicks.Count > 0)
            {
                var pickById = aiPicks.ToDictionary(p => p.TitleId);
                return ranked
                    .Select(x =>
                    {
                        var localId = x.Dto.Title.LocalId ?? 0;
                        if (pickById.TryGetValue(localId, out var ai))
                        {
                            var adjustedScore = Math.Clamp(x.Dto.MatchScore + ai.ScoreAdjustment, 1, 100);
                            var nextDto = x.Dto with
                            {
                                MatchScore = adjustedScore,
                                AiPitch = ai.Pitch,
                                UsedAi = true
                            };
                            return (Dto: nextDto, x.AllRequestedPresent, AiBoost: 100 + ai.ScoreAdjustment, x.Cosine, x.Rating, x.Views);
                        }
                        return (x.Dto, x.AllRequestedPresent, AiBoost: 0, x.Cosine, x.Rating, x.Views);
                    })
                    .OrderByDescending(x => x.AllRequestedPresent)
                    .ThenByDescending(x => x.Dto.IsExactMatch)
                    .ThenByDescending(x => x.AiBoost)
                    .ThenByDescending(x => x.Cosine)
                    .ThenByDescending(x => x.Rating)
                    .ThenByDescending(x => x.Views)
                    .Take(12)
                    .Select(x => x.Dto)
                    .ToList();
            }
        }

        return ranked
            .Take(12)
            .Select(x => x.Dto)
            .ToList();
    }

    private static List<string> BuildReasons(
        Title title,
        HashSet<string> titleGenres,
        List<string> allRequestedGenres,
        List<string> matchedGenres,
        List<string> missingGenres,
        int activeParticipantsCount,
        int participantsSatisfied,
        HashSet<string> moodGenres,
        HashSet<string> historyPreferredGenres,
        double effectiveRating,
        int? maxRuntimeMinutes)
    {
        var reasons = new List<string>();

        if (allRequestedGenres.Count > 0)
        {
            if (missingGenres.Count == 0)
            {
                reasons.Add($"Все выбранные жанры: {string.Join(", ", matchedGenres.Take(4))}");
            }
            else if (matchedGenres.Count > 0)
            {
                reasons.Add($"Совпали {matchedGenres.Count} из {allRequestedGenres.Count} жанров: {string.Join(", ", matchedGenres.Take(3))}");
            }

            if (activeParticipantsCount > 1)
            {
                reasons.Add($"Учитывает интересы {participantsSatisfied} из {activeParticipantsCount} участников");
            }
        }

        if (moodGenres.Count > 0)
        {
            var moodHits = titleGenres.Where(moodGenres.Contains).ToList();
            if (moodHits.Count > 0)
                reasons.Add($"Подходит под настроение ({string.Join(", ", moodHits.Take(2))})");
        }

        if (historyPreferredGenres.Count > 0 && titleGenres.Overlaps(historyPreferredGenres))
            reasons.Add("Близко к вашим высоким оценкам");

        if (effectiveRating >= 7.0)
            reasons.Add($"Рейтинг {effectiveRating:0.0}");

        if (maxRuntimeMinutes.HasValue && title.RuntimeMinutes.HasValue && title.RuntimeMinutes.Value <= maxRuntimeMinutes.Value)
            reasons.Add($"Длительность {title.RuntimeMinutes} мин");

        if (reasons.Count == 0)
        {
            reasons.Add(title.ReleaseYear.HasValue
                ? $"Популярно в каталоге ({title.ReleaseYear})"
                : "Выбор из каталога");
        }

        return reasons;
    }
}
