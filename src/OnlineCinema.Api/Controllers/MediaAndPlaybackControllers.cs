using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Infrastructure.Media;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/media")]
public sealed class MediaController(ImageProxyService imageProxy, LocalMediaService localMedia) : ControllerBase
{
    [HttpGet("image")]
    public async Task<IActionResult> Image([FromQuery] string url, CancellationToken ct)
    {
        if (!ImageProxyService.IsAllowedImageUrl(url, out _))
            return BadRequest(new { message = "Недопустимый источник изображения." });

        var result = await imageProxy.GetOrFetchAsync(url, ct);
        if (result is null) return NotFound();

        Response.Headers.CacheControl = "public, max-age=604800, immutable";
        return File(result.Value.Bytes, result.Value.ContentType);
    }

    [HttpGet("files/{*path}")]
    public IActionResult Files(string path)
    {
        if (!localMedia.TryGetFile(path, out var fullPath, out var contentType))
            return NotFound();

        if (contentType == "application/vnd.apple.mpegurl")
            Response.Headers.CacheControl = "no-cache";
        else
            Response.Headers.CacheControl = "public, max-age=86400";

        return PhysicalFile(fullPath, contentType, enableRangeProcessing: true);
    }
}

[ApiController, Route("api/online-playback")]
public sealed partial class OnlinePlaybackController(
    OnlinePlaybackGateway gateway,
    IHttpClientFactory clients,
    ILogger<OnlinePlaybackController> logger) : ControllerBase
{
    private const int MaxPlaylistBytes = 5 * 1024 * 1024;

    [GeneratedRegex(@"URI=""([^""]+)""", RegexOptions.CultureInvariant)]
    private static partial Regex HlsUriAttrRegex();

    [HttpGet("{titleId:int}")]
    public async Task<IActionResult> Open(int titleId, CancellationToken ct, [FromQuery] bool fresh = false) =>
        await RunMenuAsync(() => gateway.OpenAsync(titleId, ct, fresh));

    [HttpGet("browse")]
    public async Task<IActionResult> Browse([FromQuery] string cursor, CancellationToken ct, [FromQuery] bool fresh = false) =>
        await RunMenuAsync(() => gateway.BrowseAsync(gateway.Unprotect(cursor), ct, fresh));

    private async Task<IActionResult> RunMenuAsync(Func<Task<OnlineMenu>> action)
    {
        try { return Ok(await action()); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            logger.LogWarning("Online playback unavailable ({Type})", ex.GetType().Name);
            return StatusCode(503, new { message = "Источники онлайн-просмотра временно недоступны." });
        }
    }

    [HttpGet("stream/{ticket}")]
    public async Task Stream(string ticket, CancellationToken ct)
    {
        if (!gateway.Enabled) { Response.StatusCode = 404; return; }
        string path;
        try { path = gateway.Unprotect(ticket); }
        catch (ArgumentException) { Response.StatusCode = 410; return; }

        if (!path.StartsWith("/proxy/", StringComparison.Ordinal)) { Response.StatusCode = 400; return; }

        using var request = new HttpRequestMessage(HttpMethod.Get, gateway.Address(path));
        foreach (var header in new[] { "Range", "If-Range" })
        {
            if (Request.Headers.TryGetValue(header, out var value))
                request.Headers.TryAddWithoutValidation(header, value.ToString());
        }

        try
        {
            using var upstream = await clients.CreateClient("OnlinePlayback").SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            Response.StatusCode = (int)upstream.StatusCode;
            Response.Headers.CacheControl = "private, no-store";

            var mediaType = upstream.Content.Headers.ContentType?.MediaType ?? string.Empty;
            var maybePlaylist = upstream.IsSuccessStatusCode &&
                (mediaType.Contains("mpegurl", StringComparison.OrdinalIgnoreCase) ||
                 path.Contains(".m3u8", StringComparison.OrdinalIgnoreCase));

            if (maybePlaylist)
            {
                var bodyText = await ReadBoundedTextAsync(upstream.Content, ct);
                if (bodyText.StartsWith("#EXTM3U", StringComparison.Ordinal))
                {
                    var rewritten = RewritePlaylist(bodyText);
                    var bytes = Encoding.UTF8.GetBytes(rewritten);
                    Response.ContentType = "application/vnd.apple.mpegurl; charset=utf-8";
                    Response.ContentLength = bytes.Length;
                    await Response.Body.WriteAsync(bytes, ct);
                    return;
                }

                if (upstream.Content.Headers.ContentType is { } ctHeader)
                    Response.ContentType = ctHeader.ToString();
                var rawBytes = Encoding.UTF8.GetBytes(bodyText);
                Response.ContentLength = rawBytes.Length;
                await Response.Body.WriteAsync(rawBytes, ct);
                return;
            }

            foreach (var name in new[] { "Accept-Ranges", "ETag", "Last-Modified" })
            {
                if (upstream.Headers.TryGetValues(name, out var values) || upstream.Content.Headers.TryGetValues(name, out values))
                    Response.Headers[name] = string.Join(", ", values);
            }
            if (upstream.Content.Headers.ContentType is { } contentType) Response.ContentType = contentType.ToString();
            if (upstream.Content.Headers.ContentRange is { } range) Response.Headers.ContentRange = range.ToString();
            if (upstream.IsSuccessStatusCode && upstream.Content.Headers.ContentLength is { } length) Response.ContentLength = length;
            if (upstream.IsSuccessStatusCode)
                await upstream.Content.CopyToAsync(Response.Body, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            if (!Response.HasStarted) { Response.StatusCode = 502; Response.ContentLength = null; }
            else HttpContext.Abort();
        }
    }

    private string RewritePlaylist(string playlist)
    {
        var sb = new StringBuilder(playlist.Length + 512);
        var lines = playlist.Split('\n');
        for (var i = 0; i < lines.Length; i++)
        {
            var line = lines[i].TrimEnd('\r');
            if (string.IsNullOrEmpty(line))
            {
                sb.Append('\n');
                continue;
            }

            if (line.StartsWith('#'))
            {
                line = HlsUriAttrRegex().Replace(line, m =>
                {
                    var uriVal = m.Groups[1].Value;
                    return gateway.TryExtractLocalProxyPath(uriVal, out var local)
                        ? $"URI=\"/api/online-playback/stream/{gateway.ProtectShort(local)}\""
                        : m.Value;
                });
                sb.Append(line);
            }
            else if (gateway.TryExtractLocalProxyPath(line, out var local))
            {
                sb.Append("/api/online-playback/stream/").Append(gateway.ProtectShort(local));
            }
            else
            {
                sb.Append(line);
            }

            if (i < lines.Length - 1) sb.Append('\n');
        }
        return sb.ToString();
    }

    private static async Task<string> ReadBoundedTextAsync(HttpContent content, CancellationToken ct)
    {
        if (content.Headers.ContentLength > MaxPlaylistBytes)
            throw new HttpRequestException("Playlist is too large.");
        await using var stream = await content.ReadAsStreamAsync(ct);
        using var ms = new MemoryStream();
        var buf = new byte[16_384];
        int read;
        while ((read = await stream.ReadAsync(buf, ct)) > 0)
        {
            if (ms.Length + read > MaxPlaylistBytes)
                throw new HttpRequestException("Playlist exceeds maximum size.");
            ms.Write(buf, 0, read);
        }
        return Encoding.UTF8.GetString(ms.ToArray());
    }
}
