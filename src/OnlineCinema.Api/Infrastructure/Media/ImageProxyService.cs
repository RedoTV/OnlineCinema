using System.Security.Cryptography;
using System.Text;

namespace OnlineCinema.Api.Infrastructure.Media;

public sealed class ImageProxyService(
    IHttpClientFactory httpClientFactory,
    IConfiguration configuration,
    ILogger<ImageProxyService> logger)
{
    private const long MaxImageBytes = 10 * 1024 * 1024;

    private static readonly HashSet<string> AllowedHosts = new(StringComparer.OrdinalIgnoreCase)
    {
        "image.tmdb.org",
        "avatars.mds.yandex.net",
        "st.kp.yandex.net",
        "kinopoiskapiunofficial.tech",
        "img.youtube.com",
        "i.ytimg.com"
    };

    private static readonly string[] AllowedHostSuffixes =
    [
        ".cdn.yandex.net",
        ".mds.yandex.net",
        ".kp.yandex.net",
        ".tmdb.org"
    ];

    private static readonly HashSet<string> AllowedContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/avif",
        "image/gif"
    };

    private string CacheDir => configuration["Storage:ImageCachePath"] ?? "/app/cache/images";

    public static bool IsAllowedImageUrl(string? rawUrl, out Uri? validated)
    {
        validated = null;
        if (string.IsNullOrWhiteSpace(rawUrl)) return false;
        if (!Uri.TryCreate(rawUrl.Trim(), UriKind.Absolute, out var uri)) return false;
        if (!uri.Scheme.Equals("https", StringComparison.OrdinalIgnoreCase)) return false;
        if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
        if (uri.Port is not (-1 or 443)) return false;
        if (!AllowedHosts.Contains(uri.Host) &&
            !AllowedHostSuffixes.Any(s => uri.Host.EndsWith(s, StringComparison.OrdinalIgnoreCase)))
            return false;
        validated = uri;
        return true;
    }

    public async Task<(byte[] Bytes, string ContentType)?> GetOrFetchAsync(string rawUrl, CancellationToken ct)
    {
        if (!IsAllowedImageUrl(rawUrl, out var uri) || uri is null)
            return null;

        Directory.CreateDirectory(CacheDir);
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(uri.AbsoluteUri))).ToLowerInvariant();
        var dataPath = Path.Combine(CacheDir, key + ".bin");
        var metaPath = Path.Combine(CacheDir, key + ".ct");

        if (File.Exists(dataPath) && File.Exists(metaPath))
        {
            try
            {
                var ctVal = await File.ReadAllTextAsync(metaPath, ct);
                var bytes = await File.ReadAllBytesAsync(dataPath, ct);
                if (bytes.Length > 0 && AllowedContentTypes.Contains(ctVal.Trim()))
                    return (bytes, ctVal.Trim());
            }
            catch (IOException)
            {
                // Re-fetch if cache file was incomplete.
            }
        }

        int[] retryDelaysMs = [250, 600];
        var client = httpClientFactory.CreateClient("ImageProxy");

        for (var attempt = 0; attempt <= retryDelaysMs.Length; attempt++)
        {
            HttpResponseMessage? resp = null;
            try
            {
                var currentUri = uri;
                for (var hops = 0; hops < 3; hops++)
                {
                    resp?.Dispose();
                    resp = await client.GetAsync(currentUri, HttpCompletionOption.ResponseHeadersRead, ct);
                    var status = (int)resp.StatusCode;
                    if (status is >= 300 and < 400 && resp.Headers.Location is { } loc)
                    {
                        var nextUri = loc.IsAbsoluteUri ? loc : new Uri(currentUri, loc);
                        if (!IsAllowedImageUrl(nextUri.AbsoluteUri, out var safeNext) || safeNext is null)
                        {
                            resp.Dispose();
                            return null;
                        }
                        currentUri = safeNext;
                        continue;
                    }
                    break;
                }

                using (resp)
                {
                    if (resp is null) continue;

                    if ((int)resp.StatusCode >= 500 && attempt < retryDelaysMs.Length)
                    {
                        await Task.Delay(retryDelaysMs[attempt], ct);
                        continue;
                    }

                    if (!resp.IsSuccessStatusCode) return null;

                    var mediaType = resp.Content.Headers.ContentType?.MediaType ?? "image/jpeg";
                    if (!AllowedContentTypes.Contains(mediaType)) return null;
                    if (resp.Content.Headers.ContentLength > MaxImageBytes) return null;

                    await using var stream = await resp.Content.ReadAsStreamAsync(ct);
                    using var ms = new MemoryStream();
                    var buf = new byte[16_384];
                    int read;
                    while ((read = await stream.ReadAsync(buf, ct)) > 0)
                    {
                        if (ms.Length + read > MaxImageBytes) return null;
                        ms.Write(buf, 0, read);
                    }

                    var bytes = ms.ToArray();
                    if (bytes.Length == 0) return null;

                    await File.WriteAllBytesAsync(dataPath, bytes, ct);
                    await File.WriteAllTextAsync(metaPath, mediaType, ct);
                    return (bytes, mediaType);
                }
            }
            catch (Exception ex) when (!ct.IsCancellationRequested && ex is HttpRequestException or TaskCanceledException)
            {
                resp?.Dispose();
                if (attempt < retryDelaysMs.Length)
                {
                    await Task.Delay(retryDelaysMs[attempt], ct);
                    continue;
                }
                logger.LogDebug("Image proxy failed for {Host}: {Error}", uri.Host, ex.Message);
                return null;
            }
        }

        return null;
    }
}
