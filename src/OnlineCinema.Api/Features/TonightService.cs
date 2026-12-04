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
    List<TonightParticipant> Participants);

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
    List<string> Reasons);

public sealed class TonightService(CinemaDbContext db)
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

    public async Task<List<TonightCandidateDto>> RecommendForRoomAsync(string code, CancellationToken ct)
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
            participants);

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

        // Pull high-rated genres from consenting participants' watch history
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

        var participants = request.Participants.Count > 0
            ? request.Participants.Take(5).ToList()
            : [new TonightParticipant("Вы", [], [])];

        var excludedAll = participants
            .SelectMany(p => p.ExcludedGenres)
            .Where(g => !string.IsNullOrWhiteSpace(g))
            .Select(g => g.Trim().ToLowerInvariant())
            .ToHashSet();

        MoodGenreMap.TryGetValue(request.Mood ?? string.Empty, out var moodGenres);
        var moodSet = moodGenres?.ToHashSet(StringComparer.OrdinalIgnoreCase) ?? [];

        var scored = new List<TonightCandidateDto>();
        foreach (var t in candidates)
        {
            if (watchedIds.Contains(t.Id)) continue;

            var titleGenres = t.TitleGenres.Select(tg => tg.Genre.Name.ToLowerInvariant()).ToHashSet();
            if (excludedAll.Overlaps(titleGenres)) continue;

            var bestExtRating = Math.Max((double)(t.KinopoiskRating ?? 0m), (double)(t.ImdbRating ?? 0m));
            var effectiveRating = t.LocalRatingCount > 0 && bestExtRating > 0
                ? (bestExtRating * 0.75 + (double)t.LocalRatingAvg * 0.25)
                : bestExtRating > 0 ? bestExtRating : (double)t.LocalRatingAvg;

            if (request.MinRating.HasValue && (decimal)effectiveRating < request.MinRating.Value)
                continue;

            var score = 44.0;
            var reasons = new List<string>();

            if (effectiveRating >= 8.0)
            {
                score += 18;
                reasons.Add($"Высокий рейтинг {effectiveRating:0.0}");
            }
            else if (effectiveRating >= 7.0)
            {
                score += 10;
                reasons.Add($"Уверенная оценка {effectiveRating:0.0}");
            }

            if (moodSet.Count > 0)
            {
                var moodHits = titleGenres.Where(g => moodSet.Contains(g)).ToList();
                if (moodHits.Count > 0)
                {
                    score += Math.Min(16, moodHits.Count * 8);
                    reasons.Add($"Подходит под настроение ({string.Join(", ", moodHits.Take(2))})");
                }
            }

            if (historyPreferredGenres.Count > 0 && titleGenres.Overlaps(historyPreferredGenres))
            {
                score += 6;
                reasons.Add("Близко к вашим высоким оценкам");
            }

            var matchedParticipants = 0;
            var matchedGenresSet = new HashSet<string>();
            foreach (var p in participants)
            {
                var pGenres = p.PreferredGenres
                    .Where(g => !string.IsNullOrWhiteSpace(g))
                    .Select(g => g.Trim().ToLowerInvariant())
                    .ToList();
                if (pGenres.Count == 0)
                {
                    matchedParticipants++;
                    continue;
                }

                var hits = pGenres.Where(titleGenres.Contains).ToList();
                if (hits.Count > 0)
                {
                    matchedParticipants++;
                    foreach (var h in hits) matchedGenresSet.Add(h);
                }
            }

            if (participants.Any(p => p.PreferredGenres.Count > 0))
            {
                var ratio = (double)matchedParticipants / participants.Count;
                score += ratio * 24.0;
                if (matchedGenresSet.Count > 0)
                {
                    reasons.Add(participants.Count > 1
                        ? $"Совпадение для {matchedParticipants}/{participants.Count} участников: {string.Join(", ", matchedGenresSet.Take(3))}"
                        : $"Любимые жанры: {string.Join(", ", matchedGenresSet.Take(3))}");
                }
            }

            if (request.MaxRuntimeMinutes.HasValue && t.RuntimeMinutes.HasValue)
            {
                score += 4;
                reasons.Add($"Хронометраж {t.RuntimeMinutes} мин");
            }

            if (reasons.Count == 0)
            {
                reasons.Add(t.ReleaseYear.HasValue
                    ? $"Актуальный выбор из каталога ({t.ReleaseYear})"
                    : "Редакционный выбор из каталога");
            }

            var clamped = Math.Clamp((int)Math.Round(score), 40, 99);
            scored.Add(new TonightCandidateDto(CatalogService.ToSummary(t), clamped, reasons));
        }

        return scored
            .OrderByDescending(x => x.MatchScore)
            .ThenByDescending(x => x.Title.KinopoiskRating ?? x.Title.ImdbRating ?? x.Title.LocalRatingAvg)
            .Take(8)
            .ToList();
    }
}
