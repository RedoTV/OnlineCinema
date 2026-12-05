using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Infrastructure.Media;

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
        if (result is null)
            return NotFound();

        Response.Headers.CacheControl = "public, max-age=604800, immutable";
        return File(result.Value.Bytes, result.Value.ContentType);
    }

    [HttpGet("files/{*path}")]
    public IActionResult Files(string path)
    {
        if (!localMedia.TryGetFile(path, out var fullPath, out var contentType))
            return NotFound();

        Response.Headers.CacheControl = contentType == "application/vnd.apple.mpegurl"
            ? "no-cache"
            : "public, max-age=86400";

        return PhysicalFile(fullPath, contentType, enableRangeProcessing: true);
    }
}
