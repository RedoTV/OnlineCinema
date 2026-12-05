using System.Numerics.Tensors;
using System.Text;
using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Mapping;
using OnlineCinema.Infrastructure.KinoApi;

namespace OnlineCinema.Api.Features.Tonight;

public sealed partial class TonightService
{
    private static readonly Dictionary<string, string[]> MoodGenreMap = new(StringComparer.OrdinalIgnoreCase)
    {
        ["cozy"] = ["комедия", "мелодрама", "семейный", "приключения", "мультфильм"],
        ["tense"] = ["триллер", "детектив", "криминал", "боевик", "ужасы"],
        ["mindbend"] = ["фантастика", "триллер", "детектив", "фэнтези"],
        ["deep"] = ["драма", "биография", "история", "военный"],
        ["action"] = ["боевик", "приключения", "фантастика", "фэнтези"]
    };

    private static readonly HashSet<string> RussianStopwords = new(StringComparer.OrdinalIgnoreCase)
    {
        "короче", "мне", "надо", "нужен", "нужно", "нужна", "чтобы", "чтоб", "там",
        "был", "была", "были", "было", "который", "которая", "которое", "которые",
        "как", "что", "всех", "про", "для", "или", "без", "под", "над", "при",
        "его", "её", "они", "очень", "хочу", "хочется", "фильм", "фильмы", "фильма",
        "сериал", "сериалы", "кино", "вечер", "если", "когда", "типа", "какой",
        "какая", "какое", "один", "одна", "одно", "где", "это", "этом", "такой", "пожалуйста"
    };

    private async Task<List<TonightCandidateDto>> ComputeRecommendationsAsync(
        TonightRequest request, List<int> historyUserIds, CancellationToken ct)
    {
        var hasPrompt = !string.IsNullOrWhiteSpace(request.Prompt);
        AiPromptAnalysis? promptAnalysis = null;
        if (hasPrompt && request.UseAi && aiCurator is { IsConfigured: true })
            promptAnalysis = await aiCurator.AnalyzePromptAsync(request.Prompt!, request, ct);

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

        var hasAiTitleLeads = promptAnalysis is not null && (promptAnalysis.Recommendations.Count > 0 || promptAnalysis.Keywords.Count > 0);
        if (!hasPrompt && request.MaxRuntimeMinutes is > 0)
            query = query.Where(t => t.RuntimeMinutes == null || t.RuntimeMinutes <= request.MaxRuntimeMinutes.Value);

        var candidates = await query.ToListAsync(ct);

        HashSet<int> watchedIds = [];
        if (request.ExcludeWatched && historyUserIds.Count > 0)
        {
            watchedIds = (await db.UserLibraryEntries.AsNoTracking()
                .Where(e => historyUserIds.Contains(e.UserId) && e.Status == LibraryStatus.Completed)
                .Select(e => e.TitleId)
                .ToListAsync(ct)).ToHashSet();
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
            .Select(p => new TonightParticipant(p.Name, NormalizeGenreList(p.PreferredGenres), NormalizeGenreList(p.ExcludedGenres)))
            .ToList();

        var excludedAll = participants.SelectMany(p => p.ExcludedGenres).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var strictAllMode = !string.Equals(request.GenreMatchMode, "any", StringComparison.OrdinalIgnoreCase);
        var allRequestedGenres = participants.SelectMany(p => p.PreferredGenres).Distinct(StringComparer.OrdinalIgnoreCase).ToList();

        MoodGenreMap.TryGetValue(request.Mood ?? string.Empty, out var moodGenres);
        var moodSet = moodGenres?.ToHashSet(StringComparer.OrdinalIgnoreCase) ?? [];

        var featureWeights = new Dictionary<string, float>(StringComparer.OrdinalIgnoreCase);
        foreach (var g in participants.SelectMany(p => p.PreferredGenres))
            featureWeights[g] = featureWeights.GetValueOrDefault(g) + 1.0f;

        if (allRequestedGenres.Count == 0 && promptAnalysis is { Genres.Count: > 0 })
        {
            foreach (var g in promptAnalysis.Genres)
            {
                if (!excludedAll.Contains(g) && !featureWeights.ContainsKey(g))
                    featureWeights[g] = 0.90f;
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

        var normalizedRecs = (promptAnalysis?.Recommendations ?? [])
            .Select((r, idx) => new { Rec = r, Index = idx, NormRu = NormalizeForMatch(r.TitleRu), NormOrig = NormalizeForMatch(r.TitleOriginal) })
            .ToList();

        var keywordTokens = ExtractPromptTokens(request.Prompt, promptAnalysis?.Keywords);
        var matchedRecIndices = new HashSet<int>();
        var localMatchedKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        var evaluated = new List<RankedCandidate>();
        var titleVector = hasTargetFeatures ? new float[vocab.Count] : [];

        foreach (var t in candidates)
        {
            if (watchedIds.Contains(t.Id))
                continue;

            var titleGenres = t.TitleGenres.Select(tg => tg.Genre.Name.ToLowerInvariant()).ToHashSet();
            if (excludedAll.Overlaps(titleGenres))
                continue;

            var effectiveRating = Math.Max(Math.Max((double)(t.KinopoiskRating ?? 0m), (double)(t.ImdbRating ?? 0m)), (double)t.LocalRatingAvg);
            var normTitleRu = NormalizeForMatch(t.TitleRu);
            var normTitleOrig = NormalizeForMatch(t.TitleOriginal);
            var normCorpus = $"{normTitleRu} {normTitleOrig} {NormalizeForMatch(t.ShortDescription)} {NormalizeForMatch(t.Description)}";

            var aiMatchRank = 0;
            string? aiPitch = null;
            var aiUsed = false;
            var recMatched = false;

            foreach (var r in normalizedRecs)
            {
                var isExact = (!string.IsNullOrEmpty(r.NormRu) && normTitleRu == r.NormRu)
                    || (!string.IsNullOrEmpty(r.NormOrig) && !string.IsNullOrEmpty(normTitleOrig) && normTitleOrig == r.NormOrig);

                var isContains = !isExact && (
                    (r.NormRu.Length >= 4 && (normTitleRu.Contains(r.NormRu, StringComparison.Ordinal) || (normTitleRu.Length >= 4 && r.NormRu.Contains(normTitleRu, StringComparison.Ordinal)))) ||
                    (r.NormOrig.Length >= 4 && !string.IsNullOrEmpty(normTitleOrig) && (normTitleOrig.Contains(r.NormOrig, StringComparison.Ordinal) || (normTitleOrig.Length >= 4 && r.NormOrig.Contains(normTitleOrig, StringComparison.Ordinal)))));

                if (!isExact && !isContains)
                    continue;

                var candidateRank = (isExact ? (r.Rec.Exact ? 1100 : 950) : (r.Rec.Exact ? 850 : 750)) - r.Index * 10;
                if (candidateRank > aiMatchRank)
                {
                    aiMatchRank = candidateRank;
                    aiPitch = string.IsNullOrWhiteSpace(r.Rec.Pitch) ? null : r.Rec.Pitch;
                    aiUsed = !string.IsNullOrWhiteSpace(aiPitch);
                    recMatched = true;
                    matchedRecIndices.Add(r.Index);
                }
            }

            if (keywordTokens.Count > 0)
            {
                var tokenHits = keywordTokens.Count(tok => normCorpus.Contains(tok, StringComparison.Ordinal));
                if (tokenHits > 0)
                    aiMatchRank += Math.Min(tokenHits, 3) * 180;
            }

            if (hasAiTitleLeads && !string.IsNullOrWhiteSpace(promptAnalysis?.Kind))
            {
                if ((promptAnalysis.Kind == "movie" && t.Kind == TitleKind.Movie) ||
                    (promptAnalysis.Kind == "series" && t.Kind == TitleKind.Series))
                    aiMatchRank += 40;
            }

            if (!recMatched)
            {
                if (request.MaxRuntimeMinutes is > 0 && t.RuntimeMinutes.HasValue && t.RuntimeMinutes.Value > request.MaxRuntimeMinutes.Value)
                    continue;
                if (request.MinRating.HasValue && (decimal)effectiveRating < request.MinRating.Value)
                    continue;
            }

            var matchedGenres = allRequestedGenres.Where(titleGenres.Contains).ToList();
            var missingGenres = allRequestedGenres.Where(g => !titleGenres.Contains(g)).ToList();

            var participantsSatisfied = activeParticipants.Count(p => p.PreferredGenres.Any(titleGenres.Contains));
            var isExactMatch = activeParticipants.Count <= 1
                ? (allRequestedGenres.Count == 0 || missingGenres.Count == 0)
                : (activeParticipants.Count == 0 || participantsSatisfied == activeParticipants.Count);

            var cosine = 0f;
            if (hasTargetFeatures)
            {
                for (var i = 0; i < vocab.Count; i++)
                    titleVector[i] = titleGenres.Contains(vocab[i]) ? 1.0f : 0.0f;

                cosine = TensorPrimitives.Norm(titleVector) > 0f
                    ? TensorPrimitives.CosineSimilarity(targetVector, titleVector)
                    : 0f;
            }

            var matchScore = recMatched
                ? Math.Clamp(aiMatchRank >= 1000 ? 98 : 92, 82, 99)
                : hasTargetFeatures
                    ? Math.Clamp((int)Math.Round(cosine * 100f), 1, 100)
                    : Math.Clamp((int)Math.Round(effectiveRating * 10.0), 1, 100);

            var reasons = BuildReasons(
                t, titleGenres, allRequestedGenres, matchedGenres, missingGenres,
                activeParticipants.Count, participantsSatisfied, moodSet, historyPreferredGenres,
                effectiveRating, request.MaxRuntimeMinutes);

            if (recMatched)
                reasons.Insert(0, "Совпадает с описанием запроса");

            var dto = new TonightCandidateDto(
                CinemaMapper.ToSummary(t),
                matchScore,
                reasons,
                matchedGenres,
                missingGenres,
                isExactMatch || recMatched,
                aiPitch,
                aiUsed);

            if (recMatched)
            {
                if (!string.IsNullOrEmpty(normTitleRu))
                    localMatchedKeys.Add(normTitleRu);
                if (t.TmdbId.HasValue)
                    localMatchedKeys.Add($"tmdb:{t.TmdbId.Value}");
                if (t.KinopoiskId.HasValue)
                    localMatchedKeys.Add($"kp:{t.KinopoiskId.Value}");
            }

            evaluated.Add(new RankedCandidate(dto, aiMatchRank, allRequestedGenres.Count == 0 || missingGenres.Count == 0, cosine, effectiveRating, t.ViewCount));
        }

        if (normalizedRecs.Count > 0 && kinoApi is { IsConfigured: true })
        {
            var unmatchedRecs = normalizedRecs.Where(r => !matchedRecIndices.Contains(r.Index)).Take(4).ToList();
            if (unmatchedRecs.Count > 0)
            {
                TitleKind? kindHint = request.Kind?.ToLowerInvariant() switch
                {
                    "movie" => TitleKind.Movie,
                    "series" => TitleKind.Series,
                    _ => null
                };

                var foundCards = await Task.WhenAll(unmatchedRecs.Select(async r =>
                {
                    try
                    {
                        using var searchCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                        searchCts.CancelAfter(TimeSpan.FromSeconds(5));
                        var res = await kinoApi.SearchTitlesAsync(r.Rec.TitleRu, kindHint, 1, 3, searchCts.Token);
                        if (res.Items.Count == 0 && !string.IsNullOrWhiteSpace(r.Rec.TitleOriginal))
                            res = await kinoApi.SearchTitlesAsync(r.Rec.TitleOriginal, kindHint, 1, 3, searchCts.Token);
                        return (r, Card: PickBestKinoCard(res.Items, r.NormRu, r.NormOrig));
                    }
                    catch
                    {
                        return (r, Card: (KinoTitleCard?)null);
                    }
                }));

                foreach (var (r, card) in foundCards)
                {
                    if (card is null)
                        continue;

                    var normCardRu = NormalizeForMatch(card.TitleRu);
                    if ((!string.IsNullOrEmpty(normCardRu) && !localMatchedKeys.Add(normCardRu))
                        || (card.TmdbId.HasValue && !localMatchedKeys.Add($"tmdb:{card.TmdbId.Value}"))
                        || (card.KinopoiskId.HasValue && !localMatchedKeys.Add($"kp:{card.KinopoiskId.Value}")))
                    {
                        continue;
                    }

                    var cardGenres = card.Genres.Select(g => g.ToLowerInvariant()).ToHashSet();
                    if (excludedAll.Overlaps(cardGenres))
                        continue;

                    var rating = (double)(card.KinopoiskRating ?? card.ImdbRating ?? 0m);
                    var dto = new TonightCandidateDto(
                        CinemaMapper.ToSummary(card),
                        Math.Clamp(96 - r.Index * 2, 84, 97),
                        ["Найдено AI-куратором в каталоге Kino API"],
                        allRequestedGenres.Where(cardGenres.Contains).ToList(),
                        allRequestedGenres.Where(g => !cardGenres.Contains(g)).ToList(),
                        true,
                        string.IsNullOrWhiteSpace(r.Rec.Pitch) ? null : r.Rec.Pitch,
                        true);

                    evaluated.Add(new RankedCandidate(dto, (r.Rec.Exact ? 980 : 880) - r.Index * 10, true, 1.0f, rating, 0));
                }
            }
        }

        var pool = strictAllMode && allRequestedGenres.Count > 0
            ? evaluated.Where(x => x.Dto.IsExactMatch).ToList() is { Count: > 0 } exactHits ? exactHits : evaluated
            : evaluated;

        var ranked = OrderRanked(pool).Take(24).ToList();

        var aiMatchedCount = ranked.Count(x => x.Dto.UsedAi);
        var hasSignals = hasPrompt || allRequestedGenres.Count > 0 || !string.IsNullOrWhiteSpace(request.Mood);

        if (request.UseAi && aiCurator is { IsConfigured: true } && hasSignals && aiMatchedCount < 3 && ranked.Count > 0)
        {
            var aiPicks = await aiCurator.CurateAsync(request.Prompt, request, ranked.Select(x => x.Dto).ToList(), ct);
            if (aiPicks.Count > 0)
            {
                var pickById = aiPicks.ToDictionary(p => p.TitleId);
                return OrderRanked(ranked.Select(x =>
                {
                    var localId = x.Dto.Title.LocalId ?? 0;
                    if (!x.Dto.UsedAi && localId > 0 && pickById.TryGetValue(localId, out var ai))
                    {
                        var nextDto = x.Dto with
                        {
                            MatchScore = Math.Clamp(x.Dto.MatchScore + ai.ScoreAdjustment, 1, 100),
                            AiPitch = ai.Pitch,
                            UsedAi = true
                        };
                        return x with { Dto = nextDto, AiMatchRank = Math.Max(x.AiMatchRank, 100 + ai.ScoreAdjustment) };
                    }
                    return x;
                })).Take(12).Select(x => x.Dto).ToList();
            }
        }

        return ranked.Take(12).Select(x => x.Dto).ToList();
    }

    private sealed record RankedCandidate(
        TonightCandidateDto Dto,
        int AiMatchRank,
        bool AllRequestedPresent,
        float Cosine,
        double Rating,
        int Views);

    private static IEnumerable<RankedCandidate> OrderRanked(IEnumerable<RankedCandidate> source) =>
        source.OrderByDescending(x => x.AiMatchRank)
            .ThenByDescending(x => x.AllRequestedPresent)
            .ThenByDescending(x => x.Dto.IsExactMatch)
            .ThenByDescending(x => x.Cosine)
            .ThenByDescending(x => x.Rating)
            .ThenByDescending(x => x.Views);

    private static KinoTitleCard? PickBestKinoCard(IReadOnlyList<KinoTitleCard> items, string normRu, string normOrig)
    {
        if (items.Count == 0)
            return null;
        return items.FirstOrDefault(c =>
        {
            var cRu = NormalizeForMatch(c.TitleRu);
            var cOrig = NormalizeForMatch(c.TitleOriginal);
            return (!string.IsNullOrEmpty(normRu) && (cRu == normRu || cRu.Contains(normRu, StringComparison.Ordinal)))
                || (!string.IsNullOrEmpty(normOrig) && (cOrig == normOrig || cOrig.Contains(normOrig, StringComparison.Ordinal)));
        }) ?? items[0];
    }

    private static List<string> ExtractPromptTokens(string? rawPrompt, IEnumerable<string>? aiKeywords)
    {
        var tokens = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);

        void Collect(string? text, bool filterStopwords)
        {
            var norm = NormalizeForMatch(text);
            if (string.IsNullOrEmpty(norm))
                return;
            foreach (var part in norm.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            {
                if (part.Length < 4 || (filterStopwords && RussianStopwords.Contains(part)))
                    continue;
                if (seen.Add(part))
                {
                    tokens.Add(part);
                    if (tokens.Count >= 12)
                        break;
                }
            }
        }

        if (aiKeywords is not null)
        {
            foreach (var kw in aiKeywords)
                Collect(kw, filterStopwords: false);
        }
        Collect(rawPrompt, filterStopwords: true);
        return tokens;
    }

    public static string NormalizeForMatch(string? input)
    {
        if (string.IsNullOrWhiteSpace(input))
            return string.Empty;
        var sb = new StringBuilder(input.Length);
        var prevSpace = true;
        foreach (var rawCh in input)
        {
            var ch = char.ToLowerInvariant(rawCh);
            if (ch == 'ё')
                ch = 'е';
            if (char.IsLetterOrDigit(ch))
            {
                sb.Append(ch);
                prevSpace = false;
            }
            else if (!prevSpace)
            {
                sb.Append(' ');
                prevSpace = true;
            }
        }
        return sb.ToString().Trim();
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
                reasons.Add($"Все выбранные жанры: {string.Join(", ", matchedGenres.Take(4))}");
            else if (matchedGenres.Count > 0)
                reasons.Add($"Совпали {matchedGenres.Count} из {allRequestedGenres.Count} жанров: {string.Join(", ", matchedGenres.Take(3))}");

            if (activeParticipantsCount > 1)
                reasons.Add($"Учитывает интересы {participantsSatisfied} из {activeParticipantsCount} участников");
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
