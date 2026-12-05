using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features.Library;
using OnlineCinema.Api.Web;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/titles/{titleId:int}")]
public sealed class TitleActionsController(LibraryService library) : ControllerBase
{
    [Authorize, HttpPut("status")]
    public async Task<IActionResult> SetStatus(int titleId, [FromBody] SetStatusRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        return !userId.HasValue ? Unauthorized() : Ok(new { status = await library.SetStatusAsync(userId.Value, titleId, req.Status, ct) });
    }

    [Authorize, HttpDelete("status")]
    public async Task<IActionResult> RemoveStatus(int titleId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();
        await library.RemoveStatusAsync(userId.Value, titleId, ct);
        return Ok(new { status = (string?)null });
    }

    [Authorize, HttpPut("rating")]
    public async Task<IActionResult> SetRating(int titleId, [FromBody] SetRatingRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();
        var (avg, count, myRating) = await library.SetRatingAsync(userId.Value, titleId, req.Score, ct);
        return Ok(new { localRatingAvg = avg, localRatingCount = count, myRating });
    }

    [Authorize, HttpDelete("rating")]
    public async Task<IActionResult> RemoveRating(int titleId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();
        var (avg, count) = await library.RemoveRatingAsync(userId.Value, titleId, ct);
        return Ok(new { localRatingAvg = avg, localRatingCount = count, myRating = (int?)null });
    }

    [HttpGet("comments")]
    public async Task<ActionResult<List<CommentDto>>> GetComments(int titleId, CancellationToken ct) =>
        Ok(await library.GetCommentsAsync(titleId, User.GetUserId(), User.IsStaff(), ct));

    [Authorize, HttpPost("comments")]
    public async Task<ActionResult<CommentDto>> AddComment(int titleId, [FromBody] AddCommentRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        return !userId.HasValue
            ? Unauthorized()
            : Ok(await library.AddCommentAsync(userId.Value, titleId, req.ParentId, req.Body, req.IsSpoiler, ct));
    }
}
