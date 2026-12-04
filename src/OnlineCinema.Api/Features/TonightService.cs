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

            var effectiveRating = new[]
                {
                    (double)(t.KinopoiskRating ?? 0m),
                    (double)(t.ImdbRating ?? 0m),
                    (double)t.LocalRatingAvg
                }
                .Max();

            if (request.MinRating.HasValue && (decimal)effectiveRating < request.MinRating.Value)
                continue;

            var (score, reasons) = CalculateMatchScore(
                t,
                titleGenres,
                participants,
                moodSet,
                effectiveRating,
                historyPreferredGenres,
                request.MaxRuntimeMinutes);

            scored.Add(new TonightCandidateDto(CatalogService.ToSummary(t), score, reasons));
        }

        return scored
            .OrderByDescending(x => x.MatchScore)
            .ThenByDescending(x => x.Title.KinopoiskRating ?? x.Title.ImdbRating ?? x.Title.LocalRatingAvg)
            .Take(8)
            .ToList();
    }

    private static (int Score, List<string> Reasons) CalculateMatchScore(
        Title title,
        HashSet<string> titleGenres,
        List<TonightParticipant> participants,
        HashSet<string> moodGenres,
        double effectiveRating,
        HashSet<string> historyPreferredGenres,
        int? maxRuntimeMinutes)
    {
        var reasons = new List<string>();

        // Criterion 1: Participant genre match (up to 40 pts)
        int genreScore;
        if (participants.Any(p => p.PreferredGenres.Count > 0))
        {
            var matchedParticipants = 0;
            var matchedGenreNames = new HashSet<string>();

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
                    foreach (var h in hits) matchedGenreNames.Add(h);
                }
            }

            genreScore = (int)Math.Round(40.0 * matchedParticipants / participants.Count);
            if (matchedGenreNames.Count > 0)
            {
                reasons.Add(participants.Count > 1
                    ? $"Совпадение для {matchedParticipants} из {participants.Count} участников: {string.Join(", ", matchedGenreNames.Take(3))}"
                    : $"Любимые жанры: {string.Join(", ", matchedGenreNames.Take(3))}");
            }
        }
        else
        {
            genreScore = 20;
        }

        // Criterion 2: Mood fit (up to 25 pts)
        int moodScore;
        if (moodGenres.Count > 0)
        {
            var moodHits = titleGenres.Where(moodGenres.Contains).ToList();
            moodScore = moodHits.Count > 0 ? 25 : 0;
            if (moodHits.Count > 0)
                reasons.Add($"Подходит под настроение ({string.Join(", ", moodHits.Take(2))})");
        }
        else
        {
            moodScore = 15;
        }

        // Criterion 3: Rating quality (up to 25 pts)
        var ratingScore = Math.Min(25, (int)Math.Round(effectiveRating * 2.5));
        if (effectiveRating >= 7.0)
            reasons.Add($"Рейтинг {effectiveRating:0.0}");

        // Criterion 4: History & runtime bonus (up to 10 pts)
        var bonusScore = 0;
        if (historyPreferredGenres.Count > 0 && titleGenres.Overlaps(historyPreferredGenres))
        {
            bonusScore = 10;
            reasons.Add("Близко к вашим высоким оценкам");
        }
        else if (maxRuntimeMinutes.HasValue && title.RuntimeMinutes.HasValue && title.RuntimeMinutes.Value <= maxRuntimeMinutes.Value)
        {
            bonusScore = 10;
            reasons.Add($"Укладывается в {title.RuntimeMinutes} мин");
        }

        if (reasons.Count == 0)
        {
            reasons.Add(title.ReleaseYear.HasValue
                ? $"Выбор из каталога ({title.ReleaseYear})"
                : "Выбор из каталога");
        }

        var totalScore = Math.Clamp(genreScore + moodScore + ratingScore + bonusScore, 0, 100);
        return (totalScore, reasons);
    }
}
