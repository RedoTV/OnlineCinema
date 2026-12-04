using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Infrastructure.KinoApi;

public interface IKinoApiClient
{
    bool IsConfigured { get; }
    KinoClientMetrics GetMetrics();
    Task<KinoPagedResult<KinoTitleCard>> SearchTitlesAsync(string query, TitleKind? kind, int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> BrowseTitlesAsync(TitleKind? kind, string? genre, string? country, int? yearFrom, int? yearTo, decimal? minRating, int? minVotes, string? sort, int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> GetCollectionAsync(string slug, int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> GetAnimeAsync(int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> GetCalendarAsync(string? from, string? to, TitleKind? kind, int limit, CancellationToken ct);
    Task<List<KinoSuggestItem>> GetSuggestAsync(string query, TitleKind? kind, int limit, CancellationToken ct);
    Task<List<KinoTitleCard>> GetSimilarAsync(TitleKind kind, int tmdbId, int limit, CancellationToken ct);
    Task<List<KinoTitleCard>> GetRecommendationsAsync(TitleKind kind, int tmdbId, int limit, CancellationToken ct);
    Task<List<KinoTitleCard>> GetBatchTitlesAsync(IReadOnlyList<KinoBatchLookupItem> items, CancellationToken ct);
    Task<KinoChangesPage> GetChangesAsync(string? cursor, int limit, CancellationToken ct);
    Task<KinoSkipMarkers?> GetSkipMarkersAsync(string source, string externalId, TitleKind kind, int? season, int? episode, CancellationToken ct);
    Task<JsonNode?> GetKinoStatsAsync(CancellationToken ct);
    Task<KinoTitleCard?> GetTitleByExternalIdAsync(string source, string externalId, TitleKind? kind, CancellationToken ct);
    Task<List<KinoCreditItem>> GetTitleCreditsAsync(string source, string externalId, TitleKind? kind, CancellationToken ct);
    Task<List<KinoSeasonItem>> GetSeasonsAsync(string source, string externalId, CancellationToken ct);
    Task<List<KinoEpisodeItem>> GetSeasonEpisodesAsync(string source, string externalId, int seasonNumber, CancellationToken ct);
    Task<KinoPersonItem?> GetPersonAsync(int tmdbPersonId, CancellationToken ct);
    Task<List<KinoTitleCard>> GetPersonFilmographyAsync(int tmdbPersonId, int limit, CancellationToken ct);
    Task<KinoFiltersData> GetFiltersAsync(CancellationToken ct);
}

public sealed class KinoApiClient(
    IHttpClientFactory httpClientFactory,
    IConfiguration configuration,
    IMemoryCache cache,
    IServiceScopeFactory scopeFactory,
    ILogger<KinoApiClient> logger) : IKinoApiClient, IDisposable
{
    private readonly TokenBucketRateLimiter _limiter = new(new TokenBucketRateLimiterOptions
    {
        TokenLimit = 6,
        TokensPerPeriod = 5,
        ReplenishmentPeriod = TimeSpan.FromSeconds(1),
        QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
        QueueLimit = 64,
        AutoReplenishment = true
    });

    private readonly ConcurrentDictionary<string, Lazy<Task<string?>>> _inflight = new(StringComparer.Ordinal);

    private long _cacheHitsL1;
    private long _cacheHitsL2;
    private long _upstreamRequests;
    private long _coalescedHits;
    private long _rateLimit429Count;

    private string? ApiKey =>
        FirstNonEmpty(configuration["KINO_LIVE_API"], configuration["KinoApi:ApiKey"]);

    private string BaseUrl =>
        FirstNonEmpty(configuration["KinoApi:BaseUrl"]) ?? "https://kinoapi.lampac.dev";

    public bool IsConfigured => !string.IsNullOrWhiteSpace(ApiKey);

    public KinoClientMetrics GetMetrics() => new(
        IsConfigured,
        Interlocked.Read(ref _cacheHitsL1),
        Interlocked.Read(ref _cacheHitsL2),
        Interlocked.Read(ref _upstreamRequests),
        Interlocked.Read(ref _coalescedHits),
        Interlocked.Read(ref _rateLimit429Count));

    public void Dispose() => _limiter.Dispose();

    public async Task<KinoPagedResult<KinoTitleCard>> SearchTitlesAsync(string query, TitleKind? kind, int page, int limit, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(query))
            return new([], 0, page, limit, false);

        var qs = new Dictionary<string, string?>
        {
            ["q"] = query.Trim(),
            ["lang"] = "ru",
            ["page"] = Math.Max(1, page).ToString(),
            ["limit"] = Math.Clamp(limit, 1, 50).ToString(),
            ["type"] = kind switch { TitleKind.Movie => "movie", TitleKind.Series => "tv", _ => null }
        };
        var path = QueryHelpers.AddQueryString("/api/v1/titles/search", qs);
        var node = await GetJsonCachedAsync($"kino:search:{path}", TimeSpan.FromMinutes(10), path, ct);
        var items = KinoApiParser.ParseTitleList(node);
        var meta = KinoApiParser.ParseMetaPagination(node, items.Count, page, limit);
        return new(items, meta.Total, meta.Page, meta.Limit, meta.HasNext);
    }

    public async Task<KinoPagedResult<KinoTitleCard>> BrowseTitlesAsync(
        TitleKind? kind, string? genre, string? country, int? yearFrom, int? yearTo, decimal? minRating,
        int? minVotes, string? sort, int page, int limit, CancellationToken ct)
    {
        if (!IsConfigured) return new([], 0, page, limit, false);

        var qs = new Dictionary<string, string?>
        {
            ["lang"] = "ru",
            ["page"] = Math.Max(1, page).ToString(),
            ["limit"] = Math.Clamp(limit, 1, 50).ToString(),
            ["type"] = kind switch { TitleKind.Movie => "movie", TitleKind.Series => "tv", _ => null },
            ["genre"] = string.IsNullOrWhiteSpace(genre) ? null : genre,
            ["country"] = string.IsNullOrWhiteSpace(country) ? null : country,
            ["yearFrom"] = yearFrom?.ToString(),
            ["yearTo"] = yearTo?.ToString(),
            ["minRating"] = minRating?.ToString(CultureInfo.InvariantCulture),
            ["minVotes"] = minVotes?.ToString(),
            ["sort"] = sort switch
            {
                "year" => "year",
                "kinopoisk" => "kinopoisk",
                "imdb" => "imdb",
                "updated" => "updated",
                _ => "popularity"
            },
            ["order"] = "desc"
        };
        var path = QueryHelpers.AddQueryString("/api/v1/titles", qs);
        var node = await GetJsonCachedAsync($"kino:browse:{path}", TimeSpan.FromMinutes(30), path, ct);
        var items = KinoApiParser.ParseTitleList(node);
        var meta = KinoApiParser.ParseMetaPagination(node, items.Count, page, limit);
        return new(items, meta.Total, meta.Page, meta.Limit, meta.HasNext);
    }

    public async Task<KinoPagedResult<KinoTitleCard>> GetCollectionAsync(string slug, int page, int limit, CancellationToken ct)
    {
        if (!IsConfigured) return new([], 0, page, limit, false);

        string path = slug switch
        {
            "latest" => QueryHelpers.AddQueryString("/api/v1/titles/latest", new Dictionary<string, string?>
            {
                ["lang"] = "ru",
                ["page"] = Math.Max(1, page).ToString(),
                ["limit"] = Math.Clamp(limit, 1, 50).ToString()
            }),
            "top250-movies" or "top250-tv" or "popular-movies" or "popular-tv" or "popular" =>
                QueryHelpers.AddQueryString($"/api/v1/collections/{slug}", new Dictionary<string, string?>
                {
                    ["lang"] = "ru",
                    ["view"] = "compact",
                    ["page"] = Math.Max(1, page).ToString(),
                    ["limit"] = Math.Clamp(limit, 1, 50).ToString()
                }),
            _ => throw new ArgumentException($"Unknown KinoAPI collection: {slug}")
        };

        var node = await GetJsonCachedAsync($"kino:col:{path}", TimeSpan.FromMinutes(45), path, ct);
        var items = KinoApiParser.ParseTitleList(node);
        var meta = KinoApiParser.ParseMetaPagination(node, items.Count, page, limit);
        return new(items, meta.Total, meta.Page, meta.Limit, meta.HasNext);
    }

    public async Task<KinoPagedResult<KinoTitleCard>> GetAnimeAsync(int page, int limit, CancellationToken ct)
    {
        if (!IsConfigured) return new([], 0, page, limit, false);
        var path = $"/api/v1/anime?lang=ru&page={Math.Max(1, page)}&limit={Math.Clamp(limit, 1, 50)}";
        var node = await GetJsonCachedAsync($"kino:anime:{page}:{limit}", TimeSpan.FromMinutes(45), path, ct);
        var items = KinoApiParser.ParseTitleList(node);
        var meta = KinoApiParser.ParseMetaPagination(node, items.Count, page, limit);
        return new(items, meta.Total, meta.Page, meta.Limit, meta.HasNext);
    }

    public async Task<KinoPagedResult<KinoTitleCard>> GetCalendarAsync(string? from, string? to, TitleKind? kind, int limit, CancellationToken ct)
    {
        if (!IsConfigured) return new([], 0, 1, limit, false);
        var qs = new Dictionary<string, string?>
        {
            ["lang"] = "ru",
            ["from"] = from,
            ["to"] = to,
            ["type"] = kind switch { TitleKind.Movie => "movie", TitleKind.Series => "tv", _ => null },
            ["limit"] = Math.Clamp(limit, 1, 50).ToString()
        };
        var path = QueryHelpers.AddQueryString("/api/v1/releases/calendar", qs);
        var node = await GetJsonCachedAsync($"kino:cal:{path}", TimeSpan.FromHours(2), path, ct);
        var items = KinoApiParser.ParseTitleList(node);
        return new(items, items.Count, 1, limit, false);
    }

    public async Task<List<KinoSuggestItem>> GetSuggestAsync(string query, TitleKind? kind, int limit, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(query)) return [];
        var qs = new Dictionary<string, string?>
        {
            ["q"] = query.Trim(),
            ["type"] = kind switch { TitleKind.Movie => "movie", TitleKind.Series => "tv", _ => null },
            ["limit"] = Math.Clamp(limit, 1, 15).ToString()
        };
        var path = QueryHelpers.AddQueryString("/api/v1/search/suggest", qs);
        var node = await GetJsonCachedAsync($"kino:suggest:{path}", TimeSpan.FromMinutes(15), path, ct);
        return KinoApiParser.ParseSuggest(node);
    }

    public async Task<List<KinoTitleCard>> GetSimilarAsync(TitleKind kind, int tmdbId, int limit, CancellationToken ct)
    {
        if (!IsConfigured || tmdbId <= 0) return [];
        var type = kind == TitleKind.Series ? "tv" : "movie";
        var path = $"/api/v1/titles/{type}/{tmdbId}/similar?lang=ru&limit={Math.Clamp(limit, 1, 24)}";
        var node = await GetJsonCachedAsync($"kino:sim:{type}:{tmdbId}:{limit}", TimeSpan.FromHours(6), path, ct);
        return KinoApiParser.ParseTitleList(node);
    }

    public async Task<List<KinoTitleCard>> GetRecommendationsAsync(TitleKind kind, int tmdbId, int limit, CancellationToken ct)
    {
        if (!IsConfigured || tmdbId <= 0) return [];
        var type = kind == TitleKind.Series ? "tv" : "movie";
        var path = $"/api/v1/titles/{type}/{tmdbId}/recommendations?lang=ru&limit={Math.Clamp(limit, 1, 24)}";
        var node = await GetJsonCachedAsync($"kino:rec:{type}:{tmdbId}:{limit}", TimeSpan.FromHours(6), path, ct);
        return KinoApiParser.ParseTitleList(node);
    }

    public async Task<List<KinoTitleCard>> GetBatchTitlesAsync(IReadOnlyList<KinoBatchLookupItem> items, CancellationToken ct)
    {
        if (!IsConfigured || items.Count == 0) return [];
        var payloadItems = items.Take(50).Select(i =>
        {
            var dict = new Dictionary<string, object?> { ["source"] = i.Source, ["id"] = i.Id };
            if (i.Source.Equals("tmdb", StringComparison.OrdinalIgnoreCase) && i.Kind.HasValue)
                dict["type"] = i.Kind.Value == TitleKind.Series ? "tv" : "movie";
            if (int.TryParse(i.Id, out var num)) dict["id"] = num;
            return dict;
        }).ToList();

        var jsonBody = JsonSerializer.Serialize(new { items = payloadItems });
        var raw = await SendThrottledAsync(HttpMethod.Post, "/api/v1/titles/batch?lang=ru", jsonBody, ct);
        if (raw is null) return [];

        try
        {
            return KinoApiParser.ParseTitleList(JsonNode.Parse(raw));
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to parse KinoAPI batch response");
            return [];
        }
    }

    public async Task<KinoChangesPage> GetChangesAsync(string? cursor, int limit, CancellationToken ct)
    {
        if (!IsConfigured) return new([], false, null);
        var qs = new Dictionary<string, string?>
        {
            ["limit"] = Math.Clamp(limit, 1, 500).ToString(),
            ["cursor"] = string.IsNullOrWhiteSpace(cursor) ? null : cursor
        };
        var path = QueryHelpers.AddQueryString("/api/v1/changes", qs);
        var raw = await SendThrottledAsync(HttpMethod.Get, path, null, ct);
        if (raw is null) return new([], false, cursor);
        try
        {
            return KinoApiParser.ParseChanges(JsonNode.Parse(raw));
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to parse /api/v1/changes");
            return new([], false, cursor);
        }
    }

    public async Task<KinoSkipMarkers?> GetSkipMarkersAsync(
        string source, string externalId, TitleKind kind, int? season, int? episode, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(externalId)) return null;
        var safeSource = NormalizeSource(source);
        string path;
        if (kind == TitleKind.Series && season.HasValue && episode.HasValue)
        {
            path = $"/api/v1/tv/by/{safeSource}/{Uri.EscapeDataString(externalId)}/seasons/{season.Value}/episodes/{episode.Value}/skip-markers";
        }
        else
        {
            var qs = safeSource == "tmdb" ? $"?type={(kind == TitleKind.Series ? "tv" : "movie")}" : string.Empty;
            path = $"/api/v1/titles/by/{safeSource}/{Uri.EscapeDataString(externalId)}/skip-markers{qs}";
        }

        var node = await GetJsonCachedAsync($"kino:skip:{path}", TimeSpan.FromHours(24), path, ct);
        return KinoApiParser.ParseSkipMarkers(node);
    }

    public async Task<JsonNode?> GetKinoStatsAsync(CancellationToken ct)
    {
        if (!IsConfigured) return null;
        return await GetJsonCachedAsync("kino:stats", TimeSpan.FromHours(6), "/api/v1/stats", ct);
    }

    public async Task<KinoTitleCard?> GetTitleByExternalIdAsync(string source, string externalId, TitleKind? kind, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(externalId)) return null;
        var safeSource = NormalizeSource(source);
        var qs = new Dictionary<string, string?> { ["lang"] = "ru" };
        if (safeSource == "tmdb" && kind.HasValue)
            qs["type"] = kind.Value == TitleKind.Series ? "tv" : "movie";

        var path = QueryHelpers.AddQueryString($"/api/v1/titles/by/{safeSource}/{Uri.EscapeDataString(externalId)}", qs);
        var node = await GetJsonCachedAsync($"kino:title:{path}", TimeSpan.FromHours(6), path, ct);
        return KinoApiParser.ParseTitleCard(node?["data"]);
    }

    public async Task<List<KinoCreditItem>> GetTitleCreditsAsync(string source, string externalId, TitleKind? kind, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(externalId)) return [];
        var safeSource = NormalizeSource(source);
        var qs = new Dictionary<string, string?> { ["lang"] = "ru" };
        if (safeSource == "tmdb" && kind.HasValue)
            qs["type"] = kind.Value == TitleKind.Series ? "tv" : "movie";

        var path = QueryHelpers.AddQueryString($"/api/v1/titles/by/{safeSource}/{Uri.EscapeDataString(externalId)}/credits", qs);
        var node = await GetJsonCachedAsync($"kino:credits:{path}", TimeSpan.FromHours(12), path, ct);
        return KinoApiParser.ParseCredits(node);
    }

    public async Task<List<KinoSeasonItem>> GetSeasonsAsync(string source, string externalId, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(externalId)) return [];
        var safeSource = NormalizeSource(source);
        var path = $"/api/v1/tv/by/{safeSource}/{Uri.EscapeDataString(externalId)}/seasons?lang=ru";
        var node = await GetJsonCachedAsync($"kino:seasons:{path}", TimeSpan.FromHours(12), path, ct);
        return KinoApiParser.ParseSeasons(node);
    }

    public async Task<List<KinoEpisodeItem>> GetSeasonEpisodesAsync(string source, string externalId, int seasonNumber, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(externalId)) return [];
        var safeSource = NormalizeSource(source);
        var path = $"/api/v1/tv/by/{safeSource}/{Uri.EscapeDataString(externalId)}/seasons/{seasonNumber}/episodes?lang=ru";
        var node = await GetJsonCachedAsync($"kino:episodes:{path}", TimeSpan.FromHours(12), path, ct);
        return KinoApiParser.ParseEpisodes(node);
    }

    public async Task<KinoPersonItem?> GetPersonAsync(int tmdbPersonId, CancellationToken ct)
    {
        if (!IsConfigured || tmdbPersonId <= 0) return null;
        var path = $"/api/v1/people/{tmdbPersonId}?lang=ru";
        var node = await GetJsonCachedAsync($"kino:person:{tmdbPersonId}", TimeSpan.FromHours(24), path, ct);
        return KinoApiParser.ParsePerson(node);
    }

    public async Task<List<KinoTitleCard>> GetPersonFilmographyAsync(int tmdbPersonId, int limit, CancellationToken ct)
    {
        if (!IsConfigured || tmdbPersonId <= 0) return [];
        var path = $"/api/v1/people/{tmdbPersonId}/filmography?lang=ru&limit={Math.Clamp(limit, 1, 50)}";
        var node = await GetJsonCachedAsync($"kino:filmography:{tmdbPersonId}:{limit}", TimeSpan.FromHours(12), path, ct);
        return KinoApiParser.ParseTitleList(node);
    }

    public async Task<KinoFiltersData> GetFiltersAsync(CancellationToken ct)
    {
        if (!IsConfigured) return new([], [], []);
        var node = await GetJsonCachedAsync("kino:filters", TimeSpan.FromHours(12), "/api/v1/catalog/filters", ct);
        return KinoApiParser.ParseFilters(node);
    }

    private async Task<JsonNode?> GetJsonCachedAsync(string cacheKey, TimeSpan ttl, string pathAndQuery, CancellationToken ct)
    {
        // L1 Memory Cache
        if (cache.TryGetValue(cacheKey, out JsonNode? cached))
        {
            Interlocked.Increment(ref _cacheHitsL1);
            return cached;
        }

        // L2 PostgreSQL Cache
        var fromDb = await TryReadL2CacheAsync(cacheKey, ct);
        if (fromDb is not null)
        {
            try
            {
                var parsedDb = JsonNode.Parse(fromDb);
                if (parsedDb is not null)
                {
                    Interlocked.Increment(ref _cacheHitsL2);
                    cache.Set(cacheKey, parsedDb, TimeSpan.FromMinutes(Math.Min(30, ttl.TotalMinutes)));
                    return parsedDb;
                }
            }
            catch
            {
                // Ignore malformed cached entry
            }
        }

        // Single-Flight Coalescing
        var createdNew = false;
        var lazy = _inflight.GetOrAdd(cacheKey, _ =>
        {
            createdNew = true;
            return new Lazy<Task<string?>>(() => FetchAndStoreL2Async(cacheKey, ttl, pathAndQuery, CancellationToken.None));
        });

        if (!createdNew)
            Interlocked.Increment(ref _coalescedHits);

        try
        {
            var raw = await lazy.Value.WaitAsync(ct);
            if (raw is null) return null;
            var node = JsonNode.Parse(raw);
            if (node is not null)
                cache.Set(cacheKey, node, TimeSpan.FromMinutes(Math.Min(30, ttl.TotalMinutes)));
            return node;
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to read/parse KinoAPI JSON from {Path}", pathAndQuery);
            return null;
        }
        finally
        {
            if (createdNew) _inflight.TryRemove(cacheKey, out _);
        }
    }

    private async Task<string?> FetchAndStoreL2Async(string cacheKey, TimeSpan ttl, string pathAndQuery, CancellationToken ct)
    {
        var raw = await SendThrottledAsync(HttpMethod.Get, pathAndQuery, null, ct);
        if (raw is not null)
            await WriteL2CacheAsync(cacheKey, raw, ttl, ct);
        return raw;
    }

    private async Task<string?> TryReadL2CacheAsync(string key, CancellationToken ct)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetService<CinemaDbContext>();
            if (db is null) return null;
            var now = DateTimeOffset.UtcNow;
            return await db.KinoApiCacheEntries
                .AsNoTracking()
                .Where(e => e.Key == key && e.ExpiresAt > now)
                .Select(e => e.PayloadJson)
                .SingleOrDefaultAsync(ct);
        }
        catch
        {
            return null;
        }
    }

    private async Task WriteL2CacheAsync(string key, string payload, TimeSpan ttl, CancellationToken ct)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetService<CinemaDbContext>();
            if (db is null) return;
            var now = DateTimeOffset.UtcNow;
            var existing = await db.KinoApiCacheEntries.SingleOrDefaultAsync(e => e.Key == key, ct);
            if (existing is null)
            {
                db.KinoApiCacheEntries.Add(new KinoApiCacheEntry
                {
                    Key = key,
                    PayloadJson = payload,
                    CreatedAt = now,
                    ExpiresAt = now.Add(ttl)
                });
            }
            else
            {
                existing.PayloadJson = payload;
                existing.CreatedAt = now;
                existing.ExpiresAt = now.Add(ttl);
            }
            await db.SaveChangesAsync(ct);
        }
        catch (Exception ex)
        {
            logger.LogDebug("L2 cache write skipped: {Msg}", ex.Message);
        }
    }

    private async Task<string?> SendThrottledAsync(HttpMethod method, string pathAndQuery, string? jsonBody, CancellationToken ct)
    {
        var key = ApiKey;
        if (string.IsNullOrWhiteSpace(key)) return null;

        using var lease = await _limiter.AcquireAsync(1, ct);
        if (!lease.IsAcquired)
        {
            logger.LogWarning("KinoAPI local rate-limit queue saturated for {Path}", pathAndQuery);
            return null;
        }

        try
        {
            Interlocked.Increment(ref _upstreamRequests);
            var client = httpClientFactory.CreateClient("KinoApi");
            var uri = new Uri(new Uri(BaseUrl.TrimEnd('/') + "/"), pathAndQuery.TrimStart('/'));
            using var req = new HttpRequestMessage(method, uri);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            if (jsonBody is not null)
                req.Content = new StringContent(jsonBody, Encoding.UTF8, "application/json");

            using var resp = await client.SendAsync(req, ct);
            if (resp.StatusCode == HttpStatusCode.TooManyRequests)
                Interlocked.Increment(ref _rateLimit429Count);

            if (!resp.IsSuccessStatusCode)
            {
                logger.LogWarning("KinoAPI {Method} {Path} returned HTTP {Status}", method, pathAndQuery, (int)resp.StatusCode);
                return null;
            }
            return await resp.Content.ReadAsStringAsync(ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "KinoAPI request failed for {Path}", pathAndQuery);
            return null;
        }
    }

    private static string NormalizeSource(string source) => source.ToLowerInvariant() switch
    {
        "tmdb" or "kinopoisk" or "imdb" or "shikimori" or "myanimelist" or "tvdb" => source.ToLowerInvariant(),
        _ => throw new ArgumentException($"Unsupported external source: {source}")
    };

    private static string? FirstNonEmpty(params string?[] values) =>
        values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v))?.Trim();
}
