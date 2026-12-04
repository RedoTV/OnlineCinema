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

    public async Task<List<TonightCandidateDto>> RecommendAsync(TonightRequest request, int? currentUserId, CancellationToken ct)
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
        if (request.ExcludeWatched && currentUserId.HasValue)
        {
            var ids = await db.UserLibraryEntries.AsNoTracking()
                .Where(e => e.UserId == currentUserId.Value && e.Status == LibraryStatus.Completed)
                .Select(e => e.TitleId)
                .ToListAsync(ct);
            watchedIds = ids.ToHashSet();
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

            var score = 45.0;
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
                score += 5;
                reasons.Add($"Укладывается в {t.RuntimeMinutes} мин");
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
