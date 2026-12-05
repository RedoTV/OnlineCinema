using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features.Library;
using OnlineCinema.Api.Web;

namespace OnlineCinema.Api.Controllers;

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
        return !userId.HasValue
            ? Unauthorized()
            : Ok(await library.GetUserLibraryAsync(userId.Value, status, kind, q, sort, page, pageSize, ct));
    }
}
