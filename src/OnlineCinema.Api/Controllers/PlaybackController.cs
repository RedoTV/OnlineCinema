using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features.Library;
using OnlineCinema.Api.Web;

namespace OnlineCinema.Api.Controllers;

[ApiController, Authorize, Route("api/playback")]
public sealed class PlaybackController(LibraryService library) : ControllerBase
{
    [HttpPut("progress")]
    public async Task<IActionResult> SaveProgress([FromBody] SaveProgressRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();
        await library.SavePlaybackProgressAsync(
            userId.Value, req.TitleId, req.EpisodeId, req.SeasonNumber, req.EpisodeNumber,
            req.PositionSeconds, req.DurationSeconds, ct);
        return NoContent();
    }

    [HttpDelete("progress/{titleId:int}")]
    public async Task<IActionResult> RemoveProgress(int titleId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();
        await library.RemovePlaybackProgressAsync(userId.Value, titleId, ct);
        return NoContent();
    }

    [HttpGet("continue")]
    public async Task<ActionResult<List<ContinueWatchingDto>>> ContinueWatching(CancellationToken ct)
    {
        var userId = User.GetUserId();
        return !userId.HasValue ? Unauthorized() : Ok(await library.GetContinueWatchingAsync(userId.Value, ct));
    }
}
