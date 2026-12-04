using System.Net.Http.Headers;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Caching.Memory;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Infrastructure.KinoApi;

public interface IKinoApiClient
{
    bool IsConfigured { get; }
    Task<KinoPagedResult<KinoTitleCard>> SearchTitlesAsync(string query, TitleKind? kind, int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> BrowseTitlesAsync(TitleKind? kind, string? genre, string? country, int? yearFrom, int? yearTo, decimal? minRating, string? sort, int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> GetCollectionAsync(string slug, int page, int limit, CancellationToken ct);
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
    ILogger<KinoApiClient> logger) : IKinoApiClient
{
    private readonly SemaphoreSlim _rateGate = new(1, 1);
    private DateTimeOffset _nextAllowedAt = DateTimeOffset.MinValue;

    private string? ApiKey =>
        FirstNonEmpty(configuration["KINO_LIVE_API"], configuration["KinoApi:ApiKey"]);

    private string BaseUrl =>
        FirstNonEmpty(configuration["KinoApi:BaseUrl"]) ?? "https://kinoapi.lampac.dev";

    public bool IsConfigured => !string.IsNullOrWhiteSpace(ApiKey);

    public async Task<KinoPagedResult<KinoTitleCard>> SearchTitlesAsync(string query, TitleKind? kind, int page, int limit, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(query))
            return new([], 0, page, limit);

        var qs = new Dictionary<string, string?>
        {
            ["q"] = query.Trim(),
            ["lang"] = "ru",
            ["page"] = Math.Max(1, page).ToString(),
            ["limit"] = Math.Clamp(limit, 1, 50).ToString(),
            ["type"] = kind switch { TitleKind.Movie => "movie", TitleKind.Series => "tv", _ => null }
        };
        var path = QueryHelpers.AddQueryString("/api/v1/titles/search", qs);
        var node = await GetJsonCachedAsync($"kino:search:{path}", TimeSpan.FromMinutes(5), path, ct);
        var items = KinoApiParser.ParseTitleList(node);
        var meta = KinoApiParser.ParseMetaPagination(node, items.Count, page, limit);
        return new(items, meta.Total, meta.Page, meta.Limit);
    }

    public async Task<KinoPagedResult<KinoTitleCard>> BrowseTitlesAsync(
        TitleKind? kind, string? genre, string? country, int? yearFrom, int? yearTo, decimal? minRating,
        string? sort, int page, int limit, CancellationToken ct)
    {
        if (!IsConfigured) return new([], 0, page, limit);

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
            ["minRating"] = minRating?.ToString(System.Globalization.CultureInfo.InvariantCulture),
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
        var node = await GetJsonCachedAsync($"kino:browse:{path}", TimeSpan.FromMinutes(10), path, ct);
        var items = KinoApiParser.ParseTitleList(node);
        var meta = KinoApiParser.ParseMetaPagination(node, items.Count, page, limit);
        return new(items, meta.Total, meta.Page, meta.Limit);
    }

    public async Task<KinoPagedResult<KinoTitleCard>> GetCollectionAsync(string slug, int page, int limit, CancellationToken ct)
    {
        if (!IsConfigured) return new([], 0, page, limit);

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

        var node = await GetJsonCachedAsync($"kino:col:{path}", TimeSpan.FromMinutes(25), path, ct);
        var items = KinoApiParser.ParseTitleList(node);
        var meta = KinoApiParser.ParseMetaPagination(node, items.Count, page, limit);
        return new(items, meta.Total, meta.Page, meta.Limit);
    }

    public async Task<KinoTitleCard?> GetTitleByExternalIdAsync(string source, string externalId, TitleKind? kind, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(externalId)) return null;
        var safeSource = NormalizeSource(source);
        var qs = new Dictionary<string, string?> { ["lang"] = "ru" };
        if (safeSource == "tmdb" && kind.HasValue)
            qs["type"] = kind.Value == TitleKind.Series ? "tv" : "movie";

        var path = QueryHelpers.AddQueryString($"/api/v1/titles/by/{safeSource}/{Uri.EscapeDataString(externalId)}", qs);
        var node = await GetJsonCachedAsync($"kino:title:{path}", TimeSpan.FromMinutes(20), path, ct);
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
        var node = await GetJsonCachedAsync($"kino:credits:{path}", TimeSpan.FromHours(2), path, ct);
        return KinoApiParser.ParseCredits(node);
    }

    public async Task<List<KinoSeasonItem>> GetSeasonsAsync(string source, string externalId, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(externalId)) return [];
        var safeSource = NormalizeSource(source);
        var path = $"/api/v1/tv/by/{safeSource}/{Uri.EscapeDataString(externalId)}/seasons?lang=ru";
        var node = await GetJsonCachedAsync($"kino:seasons:{path}", TimeSpan.FromHours(2), path, ct);
        return KinoApiParser.ParseSeasons(node);
    }

    public async Task<List<KinoEpisodeItem>> GetSeasonEpisodesAsync(string source, string externalId, int seasonNumber, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(externalId)) return [];
        var safeSource = NormalizeSource(source);
        var path = $"/api/v1/tv/by/{safeSource}/{Uri.EscapeDataString(externalId)}/seasons/{seasonNumber}/episodes?lang=ru";
        var node = await GetJsonCachedAsync($"kino:episodes:{path}", TimeSpan.FromHours(2), path, ct);
        return KinoApiParser.ParseEpisodes(node);
    }

    public async Task<KinoPersonItem?> GetPersonAsync(int tmdbPersonId, CancellationToken ct)
    {
        if (!IsConfigured || tmdbPersonId <= 0) return null;
        var path = $"/api/v1/people/{tmdbPersonId}?lang=ru";
        var node = await GetJsonCachedAsync($"kino:person:{tmdbPersonId}", TimeSpan.FromHours(6), path, ct);
        return KinoApiParser.ParsePerson(node);
    }

    public async Task<List<KinoTitleCard>> GetPersonFilmographyAsync(int tmdbPersonId, int limit, CancellationToken ct)
    {
        if (!IsConfigured || tmdbPersonId <= 0) return [];
        var path = $"/api/v1/people/{tmdbPersonId}/filmography?lang=ru&limit={Math.Clamp(limit, 1, 50)}";
        var node = await GetJsonCachedAsync($"kino:filmography:{tmdbPersonId}:{limit}", TimeSpan.FromHours(4), path, ct);
        return KinoApiParser.ParseTitleList(node);
    }

    public async Task<KinoFiltersData> GetFiltersAsync(CancellationToken ct)
    {
        if (!IsConfigured) return new([], [], []);
        var node = await GetJsonCachedAsync("kino:filters", TimeSpan.FromHours(6), "/api/v1/catalog/filters", ct);
        return KinoApiParser.ParseFilters(node);
    }

    private async Task<JsonNode?> GetJsonCachedAsync(string cacheKey, TimeSpan ttl, string pathAndQuery, CancellationToken ct)
    {
        if (cache.TryGetValue(cacheKey, out JsonNode? cached))
            return cached;

        var raw = await SendThrottledGetAsync(pathAndQuery, ct);
        if (raw is null) return null;

        try
        {
            var node = JsonNode.Parse(raw);
            if (node is not null)
                cache.Set(cacheKey, node, ttl);
            return node;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to parse KinoAPI JSON from {Path}", pathAndQuery);
            return null;
        }
    }

    private async Task<string?> SendThrottledGetAsync(string pathAndQuery, CancellationToken ct)
    {
        var key = ApiKey;
        if (string.IsNullOrWhiteSpace(key)) return null;

        await _rateGate.WaitAsync(ct);
        try
        {
            var now = DateTimeOffset.UtcNow;
            if (_nextAllowedAt > now)
            {
                await Task.Delay(_nextAllowedAt - now, ct);
            }
            _nextAllowedAt = DateTimeOffset.UtcNow.AddMilliseconds(145);

            var client = httpClientFactory.CreateClient("KinoApi");
            var uri = new Uri(new Uri(BaseUrl.TrimEnd('/') + "/"), pathAndQuery.TrimStart('/'));
            using var req = new HttpRequestMessage(HttpMethod.Get, uri);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));

            using var resp = await client.SendAsync(req, ct);
            if (!resp.IsSuccessStatusCode)
            {
                logger.LogWarning("KinoAPI {Path} returned HTTP {Status}", pathAndQuery, (int)resp.StatusCode);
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
        finally
        {
            _rateGate.Release();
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
