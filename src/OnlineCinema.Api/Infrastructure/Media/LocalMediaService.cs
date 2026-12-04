using Microsoft.AspNetCore.StaticFiles;

namespace OnlineCinema.Api.Infrastructure.Media;

public sealed class LocalMediaService(IConfiguration configuration)
{
    private static readonly FileExtensionContentTypeProvider MimeProvider = new()
    {
        Mappings =
        {
            [".m3u8"] = "application/vnd.apple.mpegurl",
            [".ts"] = "video/mp2t",
            [".mp4"] = "video/mp4",
            [".webm"] = "video/webm",
            [".webp"] = "image/webp",
            [".avif"] = "image/avif"
        }
    };

    public string UploadsRoot => Path.GetFullPath(configuration["Storage:UploadsPath"] ?? "/app/uploads");

    public Task<string> SavePosterAsync(IFormFile file, CancellationToken ct) =>
        SaveImageAsync(file, "posters", ct);

    public async Task<string> SaveImageAsync(IFormFile file, string folder, CancellationToken ct)
    {
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext is not (".jpg" or ".jpeg" or ".png" or ".webp" or ".avif"))
            throw new ArgumentException("Поддерживаются только изображения JPG, PNG, WebP и AVIF.");
        if (file.Length is <= 0 or > 15 * 1024 * 1024)
            throw new ArgumentException("Размер изображения должен быть от 1 байта до 15 МБ.");

        var rel = $"{folder.Trim('/')}/{Guid.NewGuid():N}{ext}";
        var full = ResolveSafePath(rel);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        await using var fs = File.Create(full);
        await file.CopyToAsync(fs, ct);
        return "/api/media/files/" + rel;
    }

    public async Task<string> SaveVideoAsync(IFormFile file, CancellationToken ct)
    {
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext is not (".mp4" or ".m4v" or ".mov" or ".mkv" or ".webm"))
            throw new ArgumentException("Поддерживаются видеофайлы MP4, M4V, MOV, MKV и WebM.");
        if (file.Length <= 0)
            throw new ArgumentException("Видеофайл пуст.");

        var rel = $"videos/{Guid.NewGuid():N}{ext}";
        var full = ResolveSafePath(rel);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        await using var fs = File.Create(full);
        await file.CopyToAsync(fs, ct);
        return rel;
    }

    public string ResolveSafePath(string relativePath)
    {
        var cleaned = relativePath.Replace('\\', '/').TrimStart('/');
        var full = Path.GetFullPath(Path.Combine(UploadsRoot, cleaned));
        if (!full.StartsWith(UploadsRoot + Path.DirectorySeparatorChar, StringComparison.Ordinal) &&
            !full.Equals(UploadsRoot, StringComparison.Ordinal))
            throw new ArgumentException("Недопустимый путь к файлу.");
        return full;
    }

    public bool TryGetFile(string relativePath, out string fullPath, out string contentType)
    {
        fullPath = string.Empty;
        contentType = "application/octet-stream";
        try
        {
            fullPath = ResolveSafePath(relativePath);
            if (!File.Exists(fullPath)) return false;
            if (!MimeProvider.TryGetContentType(fullPath, out var mime))
                mime = "application/octet-stream";
            contentType = mime;
            return true;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }
}
