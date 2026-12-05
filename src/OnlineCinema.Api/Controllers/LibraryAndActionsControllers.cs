using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features;

namespace OnlineCinema.Api.Controllers;

public sealed record SetStatusRequest(string Status);
public sealed record SetRatingRequest(int Score);
public sealed record AddCommentRequest(int? ParentId, string Body, bool IsSpoiler);
public sealed record SaveProgressRequest(
    int TitleId,
    int? EpisodeId,
    int? SeasonNumber,
    int? EpisodeNumber,
    int PositionSeconds,
    int DurationSeconds);

[ApiController, Authorize, Route("api/library")]
public sealed class LibraryController(LibraryService library) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetMyLibrary(
        [FromQuery] string? status = null,
        [FromQuery] string? kind = null,
        [FromQuery] string? q = null,
        [FromQuery] string? sort = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 24,
        CancellationToken ct = default)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        return Ok(await library.GetUserLibraryAsync(userId.Value, status, kind, q, sort, page, pageSize, ct));
    }
}

[ApiController, Route("api/titles/{titleId:int}")]
public sealed class TitleActionsController(LibraryService library) : ControllerBase
{
    [Authorize, HttpPut("status")]
    public async Task<IActionResult> SetStatus(int titleId, [FromBody] SetStatusRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        return Ok(new { status = await library.SetStatusAsync(userId.Value, titleId, req.Status, ct) });
    }

    [Authorize, HttpDelete("status")]
    public async Task<IActionResult> RemoveStatus(int titleId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        await library.RemoveStatusAsync(userId.Value, titleId, ct);
        return Ok(new { status = (string?)null });
    }

    [Authorize, HttpPut("rating")]
    public async Task<IActionResult> SetRating(int titleId, [FromBody] SetRatingRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        var res = await library.SetRatingAsync(userId.Value, titleId, req.Score, ct);
        return Ok(new { localRatingAvg = res.Avg, localRatingCount = res.Count, myRating = res.MyRating });
    }

    [Authorize, HttpDelete("rating")]
    public async Task<IActionResult> RemoveRating(int titleId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        var res = await library.RemoveRatingAsync(userId.Value, titleId, ct);
        return Ok(new { localRatingAvg = res.Avg, localRatingCount = res.Count, myRating = (int?)null });
    }

    [HttpGet("comments")]
    public async Task<ActionResult<List<CommentDto>>> GetComments(int titleId, CancellationToken ct) =>
        Ok(await library.GetCommentsAsync(titleId, User.GetUserId(), User.IsStaff(), ct));

    [Authorize, HttpPost("comments")]
    public async Task<ActionResult<CommentDto>> AddComment(int titleId, [FromBody] AddCommentRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        return Ok(await library.AddCommentAsync(userId.Value, titleId, req.ParentId, req.Body, req.IsSpoiler, ct));
    }
}

[ApiController, Authorize, Route("api/comments")]
public sealed class CommentsController(LibraryService library) : ControllerBase
{
    [HttpPost("{commentId:int}/like")]
    public async Task<IActionResult> ToggleLike(int commentId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        var res = await library.ToggleCommentLikeAsync(userId.Value, commentId, ct);
        return Ok(new { likesCount = res.LikesCount, liked = res.Liked });
    }

    [HttpDelete("{commentId:int}")]
    public async Task<IActionResult> Delete(int commentId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        await library.DeleteOwnOrAdminCommentAsync(userId.Value, User.IsStaff(), commentId, ct);
        return NoContent();
    }
}

[ApiController, Authorize, Route("api/playback")]
public sealed class PlaybackController(LibraryService library) : ControllerBase
{
    [HttpPut("progress")]
    public async Task<IActionResult> SaveProgress([FromBody] SaveProgressRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        await library.SavePlaybackProgressAsync(
            userId.Value,
            req.TitleId,
            req.EpisodeId,
            req.SeasonNumber,
            req.EpisodeNumber,
            req.PositionSeconds,
            req.DurationSeconds,
            ct);
        return NoContent();
    }

    [HttpDelete("progress/{titleId:int}")]
    public async Task<IActionResult> RemoveProgress(int titleId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        await library.RemovePlaybackProgressAsync(userId.Value, titleId, ct);
        return NoContent();
    }

    [HttpGet("continue")]
    public async Task<ActionResult<List<ContinueWatchingDto>>> ContinueWatching(CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        return Ok(await library.GetContinueWatchingAsync(userId.Value, ct));
    }
}
