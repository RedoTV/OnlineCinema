using System.Diagnostics;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Features;

public sealed record AiCuratedPick(int TitleId, string Pitch, int ScoreAdjustment);

public sealed record AiRuntimeSettings(
    bool Configured,
    bool Enabled,
    string PrimaryModel,
    string FallbackModel,
    string? BaseUrlHost,
    DateTimeOffset? UpdatedAt);

public sealed record AiModelOption(string Id, string? OwnedBy, bool Recommended);

public sealed record AiTestResult(bool Success, string Model, long LatencyMs, string Message);

public sealed record AiPromptRecommendation(string TitleRu, string? TitleOriginal, string Pitch, bool Exact);

public sealed record AiPromptAnalysis(
    List<AiPromptRecommendation> Recommendations,
    List<string> Keywords,
    List<string> Genres,
    string? Kind);

public interface IAiCuratorClient
{
    bool IsConfigured { get; }
    string ActiveModel { get; }
    Task<AiRuntimeSettings> GetSettingsAsync(CancellationToken ct = default);
    Task<AiRuntimeSettings> UpdateSettingsAsync(bool enabled, string primaryModel, string? fallbackModel, CancellationToken ct = default);
    Task<List<AiModelOption>> ListAvailableModelsAsync(bool forceRefresh = false, CancellationToken ct = default);
    Task<AiTestResult> TestModelAsync(string? modelOverride, CancellationToken ct = default);
    Task<AiPromptAnalysis?> AnalyzePromptAsync(string prompt, TonightRequest request, CancellationToken ct);
    Task<List<AiCuratedPick>> CurateAsync(
        string? prompt,
        TonightRequest request,
        IReadOnlyList<TonightCandidateDto> candidates,
        CancellationToken ct);
}

public sealed partial class AiRecommendationService(
    HttpClient http,
    IConfiguration configuration,
    IServiceScopeFactory scopeFactory,
    IMemoryCache cache,
    ILogger<AiRecommendationService> logger) : IAiCuratorClient
{
    public const string KeyEnabled = "ai.enabled";
    public const string KeyPrimaryModel = "ai.model";
    public const string KeyFallbackModel = "ai.fallback_model";

    private const string RuntimeSettingsCacheKey = "ai:runtime-settings";
    private const string ModelsListCacheKey = "ai:models-list";

    private static readonly HashSet<string> RecommendedModelIds = new(StringComparer.OrdinalIgnoreCase)
    {
        "gemini-2.5-flash",
        "gpt-4o-mini",
        "claude-opus-4-6",
        "deepseek-v4.1-flash-1017",
        "gemini-2.5-pro",
        "gemini-2.0-flash"
    };

    private static readonly string[] ExcludedModelTokens =
    [
        "embedding", "whisper", "tts", "dall-e", "image", "flux", "midjourney",
        "seedance", "vidu", "sora", "veo", "kling", "runway", "audio",
        "realtime", "moderation", "rerank", "transcribe"
    ];

    private readonly string _baseUrl = (configuration["AI_API_BASE_URL"] ?? string.Empty).Trim().TrimEnd('/');
    private readonly string _apiKey = (configuration["AI_API_KEY"] ?? string.Empty).Trim();
    private readonly string _defaultPrimaryModel = string.IsNullOrWhiteSpace(configuration["AI_MODEL"])
        ? "gemini-2.5-flash"
        : configuration["AI_MODEL"]!.Trim();
    private readonly string _defaultFallbackModel = string.IsNullOrWhiteSpace(configuration["AI_FALLBACK_MODEL"])
        ? "gpt-4o-mini"
        : configuration["AI_FALLBACK_MODEL"]!.Trim();

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_baseUrl) && !string.IsNullOrWhiteSpace(_apiKey);

    public string ActiveModel =>
        cache.TryGetValue(RuntimeSettingsCacheKey, out AiRuntimeSettings? cached) && cached is not null
            ? cached.PrimaryModel
            : _defaultPrimaryModel;

    private string? BaseUrlHost =>
        Uri.TryCreate(_baseUrl, UriKind.Absolute, out var uri) ? uri.Host : null;

    public async Task<AiRuntimeSettings> GetSettingsAsync(CancellationToken ct = default)
    {
        if (cache.TryGetValue(RuntimeSettingsCacheKey, out AiRuntimeSettings? cached) && cached is not null)
            return cached;

        var rows = new Dictionary<string, AppSetting>(StringComparer.Ordinal);
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
            var items = await db.AppSettings
                .AsNoTracking()
                .Where(s => s.Key == KeyEnabled || s.Key == KeyPrimaryModel || s.Key == KeyFallbackModel)
                .ToListAsync(ct);

            foreach (var item in items)
                rows[item.Key] = item;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not read AI runtime settings from AppSettings; falling back to configuration defaults.");
        }

        var enabled = IsConfigured;
        if (rows.TryGetValue(KeyEnabled, out var enabledSetting) && bool.TryParse(enabledSetting.Value, out var parsedEnabled))
            enabled = parsedEnabled;

        var primaryModel = rows.TryGetValue(KeyPrimaryModel, out var primarySetting) && !string.IsNullOrWhiteSpace(primarySetting.Value)
            ? primarySetting.Value.Trim()
            : _defaultPrimaryModel;

        var fallbackModel = rows.TryGetValue(KeyFallbackModel, out var fallbackSetting)
            ? fallbackSetting.Value.Trim()
            : _defaultFallbackModel;

        DateTimeOffset? updatedAt = rows.Count > 0 ? rows.Values.Max(x => x.UpdatedAt) : null;

        var settings = new AiRuntimeSettings(
            IsConfigured,
            enabled,
            primaryModel,
            fallbackModel,
            BaseUrlHost,
            updatedAt);

        cache.Set(RuntimeSettingsCacheKey, settings, TimeSpan.FromMinutes(5));
        return settings;
    }

    public async Task<AiRuntimeSettings> UpdateSettingsAsync(
        bool enabled,
        string primaryModel,
        string? fallbackModel,
        CancellationToken ct = default)
    {
        var primary = ValidateModelId(primaryModel, required: true, "Основная модель");
        var fallback = ValidateModelId(fallbackModel, required: false, "Резервная модель");

        var now = DateTimeOffset.UtcNow;
        using (var scope = scopeFactory.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
            await UpsertSettingAsync(db, KeyEnabled, enabled ? "true" : "false", now, ct);
            await UpsertSettingAsync(db, KeyPrimaryModel, primary, now, ct);
            await UpsertSettingAsync(db, KeyFallbackModel, fallback, now, ct);
            await db.SaveChangesAsync(ct);
        }

        var updated = new AiRuntimeSettings(
            IsConfigured,
            enabled,
            primary,
            fallback,
            BaseUrlHost,
            now);

        cache.Set(RuntimeSettingsCacheKey, updated, TimeSpan.FromMinutes(5));
        cache.Remove(ModelsListCacheKey);
        return updated;
    }

    public async Task<List<AiModelOption>> ListAvailableModelsAsync(bool forceRefresh = false, CancellationToken ct = default)
    {
        var settings = await GetSettingsAsync(ct);

        if (!forceRefresh && cache.TryGetValue(ModelsListCacheKey, out List<AiModelOption>? cached) && cached is not null)
            return EnsureActiveModelsIncluded(cached, settings);

        var fetched = new List<AiModelOption>();
        if (IsConfigured)
        {
            try
            {
                using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeoutCts.CancelAfter(TimeSpan.FromSeconds(10));

                using var req = new HttpRequestMessage(HttpMethod.Get, $"{_baseUrl}/models");
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);

                using var resp = await http.SendAsync(req, timeoutCts.Token);
                if (resp.IsSuccessStatusCode)
                {
                    var raw = await resp.Content.ReadAsStringAsync(timeoutCts.Token);
                    var root = JsonNode.Parse(raw);
                    if (root?["data"] is JsonArray arr)
                    {
                        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                        foreach (var item in arr)
                        {
                            var id = item?["id"]?.GetValue<string>()?.Trim();
                            if (string.IsNullOrWhiteSpace(id) || IsExcludedModel(id) || !seen.Add(id))
                                continue;

                            var ownedBy = item?["owned_by"]?.GetValue<string>()?.Trim();
                            fetched.Add(new AiModelOption(id, string.IsNullOrWhiteSpace(ownedBy) ? null : ownedBy, RecommendedModelIds.Contains(id)));
                        }
                    }
                }
                else
                {
                    logger.LogWarning("AI provider /models returned HTTP {Status}", (int)resp.StatusCode);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Failed to fetch models list from AI provider");
            }
        }

        var result = EnsureActiveModelsIncluded(fetched, settings);
        if (fetched.Count > 0)
            cache.Set(ModelsListCacheKey, result, TimeSpan.FromMinutes(10));

        return result;
    }

    public async Task<AiTestResult> TestModelAsync(string? modelOverride, CancellationToken ct = default)
    {
        var settings = await GetSettingsAsync(ct);
        var targetModel = string.IsNullOrWhiteSpace(modelOverride)
            ? settings.PrimaryModel
            : ValidateModelId(modelOverride, required: true, "Модель для проверки");

        if (!IsConfigured)
            return new AiTestResult(false, targetModel, 0, "AI_API_BASE_URL или AI_API_KEY не настроены в .env.");

        var sw = Stopwatch.StartNew();
        try
        {
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(15));

            using var req = new HttpRequestMessage(HttpMethod.Post, $"{_baseUrl}/chat/completions");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);
            req.Content = new StringContent(
                JsonSerializer.Serialize(new
                {
                    model = targetModel,
                    temperature = 0,
                    max_tokens = 128,
                    messages = new[]
                    {
                        new { role = "user", content = "Ответь одним словом: OK" }
                    }
                }),
                Encoding.UTF8,
                "application/json");

            using var resp = await http.SendAsync(req, timeoutCts.Token);
            sw.Stop();

            if (!resp.IsSuccessStatusCode)
            {
                return new AiTestResult(false, targetModel, sw.ElapsedMilliseconds, $"Провайдер вернул HTTP {(int)resp.StatusCode}.");
            }

            var raw = await resp.Content.ReadAsStringAsync(timeoutCts.Token);
            var root = JsonNode.Parse(raw);
            var content = root?["choices"]?[0]?["message"]?["content"]?.GetValue<string>();
            if (string.IsNullOrWhiteSpace(content))
            {
                return new AiTestResult(false, targetModel, sw.ElapsedMilliseconds, "Модель вернула пустой ответ.");
            }

            return new AiTestResult(true, targetModel, sw.ElapsedMilliseconds, $"Ответ получен за {sw.ElapsedMilliseconds} мс");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            sw.Stop();
            return new AiTestResult(false, targetModel, sw.ElapsedMilliseconds, "Таймаут ожидания ответа от модели (15 с).");
        }
        catch (Exception ex)
        {
            sw.Stop();
            logger.LogWarning(ex, "TestModelAsync failed for model {Model}", targetModel);
            return new AiTestResult(false, targetModel, sw.ElapsedMilliseconds, $"Ошибка запроса: {ex.Message}");
        }
    }

    public async Task<AiPromptAnalysis?> AnalyzePromptAsync(string prompt, TonightRequest request, CancellationToken ct)
    {
        var settings = await GetSettingsAsync(ct);
        if (!settings.Configured || !settings.Enabled || string.IsNullOrWhiteSpace(prompt))
            return null;

        var participantsSummary = request.Participants
            .Where(p => p.PreferredGenres.Count > 0 || p.ExcludedGenres.Count > 0)
            .Select(p => $"{p.Name}: любит [{string.Join(", ", p.PreferredGenres)}], исключил [{string.Join(", ", p.ExcludedGenres)}]")
            .ToList();

        var userPayload = JsonSerializer.Serialize(new
        {
            prompt = prompt.Trim(),
            mood = string.IsNullOrWhiteSpace(request.Mood) ? null : request.Mood,
            kind = string.IsNullOrWhiteSpace(request.Kind) ? null : request.Kind,
            participants = participantsSummary
        });

        const string systemPrompt = """
            Ты киновед-энциклопедист онлайн-кинотеатра «Ракурс».
            По описанию пользователя (сюжет, персонаж, внешность, костюм, мем, атмосфера, сленг) определи конкретные фильмы, сериалы или аниме.
            Верни СТРОГО валидный JSON без пояснений:
            {"recommendations":[{"titleRu":"Русское название (как на Кинопоиске)","titleOriginal":"Original Title or Romaji","pitch":"1 короткое живое предложение на русском, почему это идеально подходит под описание","exact":true}],"keywords":["ключевое слово"],"genres":["жанр на русском"],"kind":"movie"|"series"|null}
            Правила:
            1) 4-8 вариантов в recommendations, от самого точного совпадения (exact:true) к ближайшим аналогам (exact:false).
            2) Например: «лысый мужик сносит за один удар» -> Ванпанчмен (One-Punch Man); «человек как паук в красно-синем» -> фильмы/мультфильмы Человек-паук.
            3) keywords: 3-6 ключевых слов для поиска по названию и описанию. genres: 1-3 жанра на русском (строчными буквами: боевик, комедия, фантастика, мультфильм, аниме, драма, детектив, приключения, фэнтези, триллер).
            """;

        foreach (var model in BuildModelChain(settings))
        {
            var (content, finishReason) = await SendChatCompletionAsync(
                model, 0.25, 2000, 18, systemPrompt, userPayload, ct);

            if (string.IsNullOrWhiteSpace(content))
                continue;

            var parsed = ParsePromptAnalysisJson(content);
            if (parsed is not null && (parsed.Recommendations.Count > 0 || parsed.Keywords.Count > 0))
            {
                if (!string.Equals(model, settings.PrimaryModel, StringComparison.OrdinalIgnoreCase))
                {
                    logger.LogWarning(
                        "AI curator AnalyzePromptAsync succeeded on fallback model {FallbackModel} (primary was {PrimaryModel})",
                        model, settings.PrimaryModel);
                }
                return parsed;
            }

            logger.LogWarning(
                "AI curator AnalyzePromptAsync model {Model} produced empty analysis (finish_reason={FinishReason}, contentLength={Length})",
                model, finishReason ?? "unknown", content.Length);
        }

        return null;
    }

    public async Task<List<AiCuratedPick>> CurateAsync(
        string? prompt,
        TonightRequest request,
        IReadOnlyList<TonightCandidateDto> candidates,
        CancellationToken ct)
    {
        var settings = await GetSettingsAsync(ct);
        if (!settings.Configured || !settings.Enabled || candidates.Count == 0) return [];

        var validIds = candidates
            .Where(c => c.Title.LocalId.HasValue)
            .Select(c => c.Title.LocalId!.Value)
            .ToHashSet();

        if (validIds.Count == 0) return [];

        var candidateLines = candidates
            .Where(c => c.Title.LocalId.HasValue)
            .Take(14)
            .Select(c => new
            {
                id = c.Title.LocalId!.Value,
                title = c.Title.TitleRu,
                year = c.Title.ReleaseYear,
                kind = c.Title.Kind,
                genres = c.Title.Genres.Take(4).ToArray(),
                rating = c.Title.KinopoiskRating ?? c.Title.ImdbRating ?? c.Title.LocalRatingAvg,
                summary = TrimSummary(c.Title.ShortDescription, 80)
            })
            .ToList();

        var participantsSummary = request.Participants
            .Where(p => p.PreferredGenres.Count > 0 || p.ExcludedGenres.Count > 0)
            .Select(p => $"{p.Name}: любит [{string.Join(", ", p.PreferredGenres)}], исключил [{string.Join(", ", p.ExcludedGenres)}]")
            .ToList();

        var userPayload = JsonSerializer.Serialize(new
        {
            freeTextRequest = string.IsNullOrWhiteSpace(prompt) ? null : prompt.Trim(),
            mood = string.IsNullOrWhiteSpace(request.Mood) ? null : request.Mood,
            genreMode = request.GenreMatchMode ?? "all",
            maxRuntimeMinutes = request.MaxRuntimeMinutes,
            participants = participantsSummary,
            candidates = candidateLines
        });

        const string systemPrompt = """
            Ты кинокритик-куратор онлайн-кинотеатра «Ракурс».
            Из переданного списка candidates выбери 6-8 наиболее подходящих фильмов/сериалов под запрос freeTextRequest, настроение и жанры участников.
            Правила:
            1) Используй ТОЛЬКО id из переданных candidates. Ничего не выдумывай.
            2) Верни СТРОГО валидный JSON вида: {"picks":[{"id":123,"pitch":"1 короткое живое предложение на русском, почему это идеально подойдёт сегодня","boost":5}]}
            3) boost должен быть целым числом от -5 до 10. Без markdown-комментариев до или после JSON.
            """;

        foreach (var model in BuildModelChain(settings))
        {
            var (content, finishReason) = await SendChatCompletionAsync(
                model, 0.4, 2500, 18, systemPrompt, userPayload, ct);

            if (string.IsNullOrWhiteSpace(content))
                continue;

            var picks = ParsePicksJson(content, validIds);
            if (picks.Count > 0)
            {
                if (!string.Equals(model, settings.PrimaryModel, StringComparison.OrdinalIgnoreCase))
                {
                    logger.LogWarning(
                        "AI curator CurateAsync succeeded on fallback model {FallbackModel} (primary was {PrimaryModel})",
                        model, settings.PrimaryModel);
                }
                return picks;
            }

            logger.LogWarning(
                "AI curator model {Model} produced 0 picks (finish_reason={FinishReason}, contentLength={Length})",
                model, finishReason ?? "unknown", content.Length);
        }

        return [];
    }

    private List<string> BuildModelChain(AiRuntimeSettings settings)
    {
        var chain = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        void AddIfValid(string? model)
        {
            var trimmed = model?.Trim();
            if (!string.IsNullOrWhiteSpace(trimmed) && seen.Add(trimmed))
                chain.Add(trimmed);
        }

        AddIfValid(settings.PrimaryModel);
        AddIfValid(settings.FallbackModel);

        // Automatic fast safety-net fallback when user configured only a single slow/unstable model
        if (chain.Count <= 1)
        {
            AddIfValid(_defaultFallbackModel);
            AddIfValid("gpt-4o-mini");
            AddIfValid("gemini-2.5-flash");
        }

        return chain;
    }

    private async Task<(string? Content, string? FinishReason)> SendChatCompletionAsync(
        string model,
        double temperature,
        int maxTokens,
        int timeoutSeconds,
        string systemPrompt,
        string userPayload,
        CancellationToken ct)
    {
        try
        {
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));

            using var req = new HttpRequestMessage(HttpMethod.Post, $"{_baseUrl}/chat/completions");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);
            req.Content = new StringContent(
                JsonSerializer.Serialize(new
                {
                    model,
                    temperature,
                    max_tokens = maxTokens,
                    messages = new[]
                    {
                        new { role = "system", content = systemPrompt },
                        new { role = "user", content = userPayload }
                    }
                }),
                Encoding.UTF8,
                "application/json");

            using var resp = await http.SendAsync(req, timeoutCts.Token);
            if (!resp.IsSuccessStatusCode)
            {
                logger.LogWarning("AI curator model {Model} returned HTTP {Status}", model, (int)resp.StatusCode);
                return (null, null);
            }

            var raw = await resp.Content.ReadAsStringAsync(timeoutCts.Token);
            var root = JsonNode.Parse(raw);
            var choice = root?["choices"]?[0];
            var content = choice?["message"]?["content"]?.GetValue<string>();
            var finishReason = choice?["finish_reason"]?.ToString();
            return (content, finishReason);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "AI curator request failed on model {Model}", model);
            return (null, null);
        }
    }

    public static AiPromptAnalysis? ParsePromptAnalysisJson(string content)
    {
        var jsonSlice = ExtractJsonObjectSlice(content);
        if (jsonSlice is null) return null;

        try
        {
            var parsed = JsonNode.Parse(jsonSlice);
            if (parsed is not JsonObject rootObj) return null;

            var recommendations = new List<AiPromptRecommendation>();
            if (rootObj["recommendations"] is JsonArray recArr)
            {
                foreach (var item in recArr)
                {
                    if (item is not JsonObject obj) continue;
                    var titleRu = (obj["titleRu"]?.GetValue<string>() ?? string.Empty).Trim();
                    var titleOriginal = obj["titleOriginal"]?.GetValue<string>()?.Trim();
                    if (string.IsNullOrWhiteSpace(titleRu) && string.IsNullOrWhiteSpace(titleOriginal))
                        continue;

                    if (string.IsNullOrWhiteSpace(titleRu))
                        titleRu = titleOriginal!;

                    var pitch = (obj["pitch"]?.GetValue<string>() ?? string.Empty).Trim();
                    if (pitch.Length > 240) pitch = pitch[..237].TrimEnd() + "…";

                    var exact = true;
                    if (obj["exact"] is JsonValue ev)
                    {
                        if (ev.TryGetValue<bool>(out var b)) exact = b;
                        else if (ev.TryGetValue<string>(out var s) && bool.TryParse(s, out var bs)) exact = bs;
                    }

                    recommendations.Add(new AiPromptRecommendation(
                        titleRu,
                        string.IsNullOrWhiteSpace(titleOriginal) ? null : titleOriginal,
                        pitch,
                        exact));
                }
            }

            var keywords = ReadStringArray(rootObj["keywords"], 8);
            var genres = ReadStringArray(rootObj["genres"], 5)
                .Select(g => g.ToLowerInvariant())
                .Distinct()
                .ToList();

            var rawKind = rootObj["kind"]?.GetValue<string>()?.Trim().ToLowerInvariant();
            string? kind = rawKind is "movie" or "series" ? rawKind : null;

            return new AiPromptAnalysis(recommendations, keywords, genres, kind);
        }
        catch
        {
            return null;
        }
    }

    public static List<AiCuratedPick> ParsePicksJson(string content, HashSet<int> validIds)
    {
        var jsonSlice = ExtractJsonObjectSlice(content);
        if (jsonSlice is null) return [];

        try
        {
            var parsed = JsonNode.Parse(jsonSlice);
            if (parsed?["picks"] is not JsonArray arr) return [];

            var result = new List<AiCuratedPick>();
            var seen = new HashSet<int>();
            foreach (var item in arr)
            {
                if (item is not JsonObject obj) continue;
                if (!TryReadInt(obj["id"], out var id)) continue;
                if (!validIds.Contains(id) || !seen.Add(id)) continue;

                var pitch = (obj["pitch"]?.GetValue<string>() ?? string.Empty).Trim();
                if (string.IsNullOrWhiteSpace(pitch)) continue;
                if (pitch.Length > 240) pitch = pitch[..237].TrimEnd() + "…";

                var boost = 4;
                if (TryReadInt(obj["boost"], out var parsedBoost))
                    boost = Math.Clamp(parsedBoost, -5, 10);

                result.Add(new AiCuratedPick(id, pitch, boost));
            }
            return result;
        }
        catch
        {
            return [];
        }
    }

    private static string? ExtractJsonObjectSlice(string content)
    {
        var cleaned = ThinkBlockRegex().Replace(content, string.Empty).Trim();
        if (cleaned.StartsWith("```", StringComparison.Ordinal))
        {
            var firstNl = cleaned.IndexOf('\n');
            if (firstNl >= 0) cleaned = cleaned[(firstNl + 1)..];
            var lastFence = cleaned.LastIndexOf("```", StringComparison.Ordinal);
            if (lastFence >= 0) cleaned = cleaned[..lastFence];
            cleaned = cleaned.Trim();
        }

        var startIdx = cleaned.IndexOf('{');
        var endIdx = cleaned.LastIndexOf('}');
        if (startIdx < 0 || endIdx <= startIdx) return null;
        return cleaned[startIdx..(endIdx + 1)];
    }

    private static List<string> ReadStringArray(JsonNode? node, int maxItems)
    {
        if (node is not JsonArray arr) return [];
        var list = new List<string>();
        foreach (var item in arr)
        {
            var val = item?.GetValue<string>()?.Trim();
            if (!string.IsNullOrWhiteSpace(val))
                list.Add(val);
            if (list.Count >= maxItems) break;
        }
        return list;
    }

    private static bool TryReadInt(JsonNode? node, out int value)
    {
        if (node is JsonValue val)
        {
            if (val.TryGetValue<int>(out value))
                return true;
            if (val.TryGetValue<string>(out var s) && int.TryParse(s?.Trim(), out value))
                return true;
        }
        value = 0;
        return false;
    }

    private static string ValidateModelId(string? raw, bool required, string fieldName)
    {
        var trimmed = (raw ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            if (required) throw new ArgumentException($"{fieldName} не может быть пустой.");
            return string.Empty;
        }
        if (trimmed.Length > 128)
            throw new ArgumentException($"{fieldName} не должна превышать 128 символов.");
        if (trimmed.Any(char.IsWhiteSpace))
            throw new ArgumentException($"{fieldName} не должна содержать пробелы.");
        return trimmed;
    }

    private static async Task UpsertSettingAsync(
        CinemaDbContext db,
        string key,
        string value,
        DateTimeOffset now,
        CancellationToken ct)
    {
        var existing = await db.AppSettings.SingleOrDefaultAsync(s => s.Key == key, ct);
        if (existing is null)
        {
            db.AppSettings.Add(new AppSetting
            {
                Key = key,
                Value = value,
                UpdatedAt = now
            });
        }
        else
        {
            existing.Value = value;
            existing.UpdatedAt = now;
        }
    }

    private static bool IsExcludedModel(string id)
    {
        var lower = id.ToLowerInvariant();
        foreach (var token in ExcludedModelTokens)
        {
            if (lower.Contains(token, StringComparison.Ordinal))
                return true;
        }
        return false;
    }

    private static List<AiModelOption> EnsureActiveModelsIncluded(
        IEnumerable<AiModelOption> source,
        AiRuntimeSettings settings)
    {
        var map = new Dictionary<string, AiModelOption>(StringComparer.OrdinalIgnoreCase);
        foreach (var m in source)
            map[m.Id] = m;

        if (!string.IsNullOrWhiteSpace(settings.PrimaryModel) && !map.ContainsKey(settings.PrimaryModel))
        {
            map[settings.PrimaryModel] = new AiModelOption(
                settings.PrimaryModel,
                null,
                RecommendedModelIds.Contains(settings.PrimaryModel));
        }

        if (!string.IsNullOrWhiteSpace(settings.FallbackModel) && !map.ContainsKey(settings.FallbackModel))
        {
            map[settings.FallbackModel] = new AiModelOption(
                settings.FallbackModel,
                null,
                RecommendedModelIds.Contains(settings.FallbackModel));
        }

        return map.Values
            .OrderByDescending(m => m.Recommended)
            .ThenBy(m => m.Id, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private static string? TrimSummary(string? text, int maxLen)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var clean = text.Trim();
        return clean.Length <= maxLen ? clean : clean[..(maxLen - 1)].TrimEnd() + "…";
    }

    [GeneratedRegex("<think>[\\s\\S]*?</think>", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ThinkBlockRegex();
}
