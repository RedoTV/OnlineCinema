using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using OnlineCinema.Domain.Entities;
using OnlineCinema.Domain.Enums;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Infrastructure.Media;

public sealed record OnlineChoice(string Name, string Cursor, bool Playable, int? Season, int? Episode, bool IsHls = false);
public sealed record OnlineMenu(string Kind, IReadOnlyList<OnlineChoice> Items, IReadOnlyList<OnlineChoice>? Voices = null);

public sealed class OnlinePlaybackGateway(
    CinemaDbContext db,
    IHttpClientFactory clients,
    IConfiguration configuration,
    IDataProtectionProvider protection,
    IMemoryCache cache,
    ILogger<OnlinePlaybackGateway> logger)
{
    private static readonly string[] AllowedLitePrefixes =
        ["/lite/lift", "/lite/cdnvideohub", "/lite/vkmovie", "/lite/kinoukr", "/lite/anilibria", "/lite/animevost", "/lite/kinotochka", "/lite/zetflix"];

    private static readonly string[] QualityPreference =
        ["1080p", "FHD", "720p", "HD", "480p", "SD", "360p", "240p", "144p"];

    private readonly ITimeLimitedDataProtector _tickets =
        protection.CreateProtector("OnlineCinema.OnlinePlayback.v3").ToTimeLimitedDataProtector();

    private Uri Origin => new(configuration["OnlinePlayback:BaseUrl"] ?? "http://media-source:18118");
    public bool Enabled => configuration.GetValue<bool>("OnlinePlayback:Enabled");

    public string Protect(string path) => _tickets.Protect(path, TimeSpan.FromHours(6));

    public string ProtectShort(string path)
    {
        var token = "s_" + Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        cache.Set("online-seg:" + token, path, TimeSpan.FromHours(6));
        return token;
    }

    public string Unprotect(string ticket)
    {
        if (ticket.StartsWith("s_", StringComparison.Ordinal))
        {
            if (cache.TryGetValue("online-seg:" + ticket, out string? cached) && !string.IsNullOrEmpty(cached))
                return cached;
            throw new ArgumentException("Ссылка устарела. Обновите список источников.");
        }
        try { return _tickets.Unprotect(ticket); }
        catch (CryptographicException) { throw new ArgumentException("Ссылка устарела. Обновите список источников."); }
    }

    public Uri Address(string path)
    {
        if (!path.StartsWith('/') || path.StartsWith("//") ||
            !(path.StartsWith("/proxy/", StringComparison.Ordinal) || IsAllowedLitePath(path)))
            throw new ArgumentException("Недопустимый адрес просмотра.");
        return new Uri(Origin, path);
    }

    private static bool IsAllowedLitePath(string path) =>
        AllowedLitePrefixes.Any(prefix => path.StartsWith(prefix, StringComparison.Ordinal));

    private string LocalPath(string url)
    {
        var uri = new Uri(Origin, url);
        if (uri.Scheme is not ("http" or "https") || uri.Port != Origin.Port ||
            !(uri.Host == Origin.Host || uri.Host is "127.0.0.1" or "localhost"))
            throw new HttpRequestException("Источник вернул неподдерживаемую ссылку.");
        Address(uri.PathAndQuery);
        return uri.PathAndQuery;
    }

    public bool TryExtractLocalProxyPath(string? rawUrl, out string localPath)
    {
        localPath = string.Empty;
        if (string.IsNullOrWhiteSpace(rawUrl)) return false;
        try
        {
            localPath = LocalPath(rawUrl.Trim());
            return localPath.StartsWith("/proxy/", StringComparison.Ordinal);
        }
        catch (Exception e) when (e is HttpRequestException or ArgumentException or UriFormatException)
        {
            return false;
        }
    }

    public async Task<OnlineMenu> OpenAsync(int titleId, CancellationToken ct, bool fresh = false)
    {
        if (!Enabled) return new("unavailable", []);
        if (titleId <= 0) throw new ArgumentException("Некорректный идентификатор тайтла.");

        var openCacheKey = $"online-open:{titleId}";
        if (!fresh && cache.TryGetValue(openCacheKey, out OnlineMenu? cachedOpen) && cachedOpen is not null)
            return cachedOpen;

        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(14));
        ct = deadline.Token;

        var title = await db.Titles.AsNoTracking()
            .Where(x => x.Id == titleId)
            .Select(x => new
            {
                x.Kind,
                x.TitleRu,
                x.TitleOriginal,
                x.ReleaseYear,
                x.KinopoiskId,
                x.ImdbId
            })
            .SingleOrDefaultAsync(ct);

        if (title is null) return new("unavailable", []);

        var baseParams = new Dictionary<string, string?>
        {
            ["title"] = title.TitleRu,
            ["original_title"] = title.TitleOriginal ?? title.TitleRu,
            ["year"] = title.ReleaseYear?.ToString(),
            ["serial"] = title.Kind == TitleKind.Series ? "1" : "0",
            ["imdb_id"] = title.ImdbId,
            ["kinopoisk_id"] = title.KinopoiskId?.ToString(),
            ["rjson"] = "true"
        };

        var names = new[] { title.TitleRu, title.TitleOriginal }
            .Where(t => !string.IsNullOrWhiteSpace(t))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(2)
            .ToList();

        var receivedResponse = false;
        Exception? lastFailure = null;

        // Tier 1: Fast primary aggregator ("lift")
        foreach (var candidateName in names)
        {
            var probe = await TryProbeProviderAsync("lift", candidateName!, baseParams, ct, fresh, TimeSpan.FromSeconds(5.5));
            receivedResponse |= probe.Responded;
            lastFailure ??= probe.Error;
            if (probe.Menu is not null)
            {
                cache.Set(openCacheKey, probe.Menu, TimeSpan.FromMinutes(10));
                return probe.Menu;
            }
        }

        // Tier 2: Parallel fallback across verified tokenless providers
        var fallbackProviders = title.Kind == TitleKind.Series
            ? new[] { "cdnvideohub", "kinoukr", "anilibria", "animevost", "kinotochka" }
            : new[] { "cdnvideohub", "kinoukr", "vkmovie", "anilibria", "kinotochka" };

        var primaryName = names.FirstOrDefault() ?? title.TitleRu;
        var probeTasks = fallbackProviders
            .Select(p => TryProbeProviderAsync(p, primaryName, baseParams, ct, fresh, TimeSpan.FromSeconds(5.5)))
            .ToArray();

        var results = await Task.WhenAll(probeTasks);
        foreach (var r in results)
        {
            receivedResponse |= r.Responded;
            lastFailure ??= r.Error;
            if (r.Menu is not null)
            {
                cache.Set(openCacheKey, r.Menu, TimeSpan.FromMinutes(10));
                return r.Menu;
            }
        }

        if (!receivedResponse && lastFailure is not null)
            throw new HttpRequestException("Не удалось связаться с источниками онлайн-просмотра.", lastFailure);

        var unavailable = new OnlineMenu("unavailable", []);
        cache.Set(openCacheKey, unavailable, TimeSpan.FromSeconds(90));
        return unavailable;
    }

    private async Task<(bool Responded, OnlineMenu? Menu, Exception? Error)> TryProbeProviderAsync(
        string provider,
        string candidateName,
        IReadOnlyDictionary<string, string?> baseParams,
        CancellationToken ct,
        bool fresh,
        TimeSpan perProbeTimeout)
    {
        var qs = new Dictionary<string, string?>(baseParams, StringComparer.Ordinal)
        {
            ["title"] = candidateName
        };
        using var probeTimeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        probeTimeout.CancelAfter(perProbeTimeout);
        try
        {
            var menu = await BrowseAsync(QueryHelpers.AddQueryString("/lite/" + provider, qs), probeTimeout.Token, fresh);
            if (menu.Items.Count == 0)
                return (true, null, null);

            var firstPlayable = menu.Items.FirstOrDefault(i => i.Playable);
            if (firstPlayable is not null && !await IsStreamAliveAsync(Unprotect(firstPlayable.Cursor), probeTimeout.Token))
                return (true, null, null);

            return (true, menu, null);
        }
        catch (Exception e) when (!ct.IsCancellationRequested && e is HttpRequestException or TaskCanceledException or OperationCanceledException or System.Text.Json.JsonException or InvalidOperationException)
        {
            logger.LogDebug("Playback provider {Provider} unavailable: {Type}", provider, e.GetType().Name);
            return (false, null, e);
        }
    }

    private async Task<bool> IsStreamAliveAsync(string localPath, CancellationToken ct)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(3));
            using var req = new HttpRequestMessage(HttpMethod.Get, Address(localPath));
            req.Headers.Range = new RangeHeaderValue(0, 63);
            using var resp = await clients.CreateClient("OnlinePlayback").SendAsync(req, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            return resp.IsSuccessStatusCode;
        }
        catch
        {
            return false;
        }
    }

    public async Task<OnlineMenu> BrowseAsync(string path, CancellationToken ct, bool fresh = false)
    {
        if (!Enabled) return new("unavailable", []);
        if (!IsAllowedLitePath(path)) throw new ArgumentException("Недопустимый переход.");

        var cacheKey = "online-menu:" + path;
        if (fresh) cache.Remove(cacheKey);

        var raw = await cache.GetOrCreateAsync(cacheKey, async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(15);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(6));
            using var response = await clients.CreateClient("OnlinePlayback").GetAsync(Address(path), HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            response.EnsureSuccessStatusCode();
            if (response.Content.Headers.ContentLength > 2_000_000) throw new HttpRequestException("Слишком большой ответ источника.");
            await using var stream = await response.Content.ReadAsStreamAsync(timeout.Token);
            using var body = new MemoryStream();
            var buffer = new byte[16_384];
            int count;
            while ((count = await stream.ReadAsync(buffer, timeout.Token)) > 0)
            {
                if (body.Length + count > 2_000_000) throw new HttpRequestException("Слишком большой ответ источника.");
                body.Write(buffer, 0, count);
            }
            return System.Text.Encoding.UTF8.GetString(body.ToArray());
        });

        JsonNode? node;
        try { node = JsonNode.Parse(raw ?? "{}"); }
        catch (System.Text.Json.JsonException) { cache.Remove(cacheKey); throw; }
        if (node is not JsonObject) { cache.Remove(cacheKey); throw new HttpRequestException("Некорректный ответ источника."); }

        var kind = node["type"] is JsonValue kindValue && kindValue.TryGetValue<string>(out var kindText) ? kindText : "unavailable";
        var items = new List<OnlineChoice>();
        var isVk = path.StartsWith("/lite/vkmovie", StringComparison.Ordinal);

        if (node["data"] is JsonArray rows)
        {
            foreach (var row in rows.Take(isVk ? 30 : 500))
            {
                if (row is not JsonObject rowObj) continue;
                try
                {
                    var url = PickStreamUrl(rowObj);
                    if (string.IsNullOrWhiteSpace(url)) continue;
                    var local = LocalPath(url);
                    var method = rowObj["method"]?.GetValue<string>();
                    var play = method == "play" && local.StartsWith("/proxy/", StringComparison.Ordinal);
                    var season = TryGetInt(rowObj["s"]);
                    var episode = TryGetInt(rowObj["e"]);
                    var isHls = play && !local.EndsWith(".mp4", StringComparison.OrdinalIgnoreCase) &&
                        (local.Contains(".m3u8", StringComparison.OrdinalIgnoreCase) ||
                         path.StartsWith("/lite/lift", StringComparison.Ordinal) ||
                         path.StartsWith("/lite/cdnvideohub", StringComparison.Ordinal) ||
                         path.StartsWith("/lite/anilibria", StringComparison.Ordinal) ||
                         path.StartsWith("/lite/animevost", StringComparison.Ordinal) ||
                         path.StartsWith("/lite/zetflix", StringComparison.Ordinal) ||
                         path.StartsWith("/lite/kinoukr", StringComparison.Ordinal));
                    var label = rowObj["name"]?.GetValue<string>()
                        ?? rowObj["title"]?.GetValue<string>()
                        ?? (episode.HasValue ? $"{episode} серия" : "Открыть");
                    items.Add(new(label, Protect(local), play, season, episode, isHls));
                }
                catch (Exception e) when (e is HttpRequestException or ArgumentException or InvalidOperationException or FormatException)
                {
                    logger.LogDebug("Ignoring malformed playback item: {Type}", e.GetType().Name);
                }
            }
        }

        var voices = new List<OnlineChoice>();
        if (node["voice"] is JsonArray voiceRows)
        {
            foreach (var vRow in voiceRows.Take(40))
            {
                if (vRow is not JsonObject vObj) continue;
                try
                {
                    var vUrl = PickStreamUrl(vObj);
                    if (string.IsNullOrWhiteSpace(vUrl)) continue;
                    var vLocal = LocalPath(vUrl);
                    var vName = vObj["name"]?.GetValue<string>() ?? vObj["title"]?.GetValue<string>();
                    if (string.IsNullOrWhiteSpace(vName)) continue;
                    voices.Add(new(vName, Protect(vLocal), false, null, null, false));
                }
                catch (Exception e) when (e is HttpRequestException or ArgumentException or InvalidOperationException or FormatException)
                {
                    logger.LogDebug("Ignoring malformed voice item: {Type}", e.GetType().Name);
                }
            }
        }

        if (items.Count == 0) cache.Remove(cacheKey);
        return new(kind, items, voices);
    }

    private static string? PickStreamUrl(JsonObject row)
    {
        var direct = row["stream"]?.GetValue<string>();
        if (!string.IsNullOrWhiteSpace(direct)) return direct;
        if (row["quality"] is JsonObject qualityObj)
        {
            foreach (var key in QualityPreference)
            {
                var candidate = qualityObj[key]?.GetValue<string>();
                if (!string.IsNullOrWhiteSpace(candidate)) return candidate;
            }
            foreach (var pair in qualityObj)
            {
                var candidate = pair.Value?.GetValue<string>();
                if (!string.IsNullOrWhiteSpace(candidate)) return candidate;
            }
        }
        return row["url"]?.GetValue<string>();
    }

    private static int? TryGetInt(JsonNode? node) =>
        node is JsonValue v && v.TryGetValue<int>(out var n) ? n : null;
}
