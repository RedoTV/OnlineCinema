using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features.Library;
using OnlineCinema.Api.Web;

namespace OnlineCinema.Api.Controllers;

[ApiController, Authorize, Route("api/comments")]
public sealed class CommentsController(LibraryService library) : ControllerBase
{
    [HttpPost("{commentId:int}/like")]
    public async Task<IActionResult> ToggleLike(int commentId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();
        var (likesCount, liked) = await library.ToggleCommentLikeAsync(userId.Value, commentId, ct);
        return Ok(new { likesCount, liked });
    }

    [HttpDelete("{commentId:int}")]
    public async Task<IActionResult> Delete(int commentId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue)
            return Unauthorized();
        await library.DeleteOwnOrAdminCommentAsync(userId.Value, User.IsStaff(), commentId, ct);
        return NoContent();
    }
}
