using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Controllers;

public sealed record ImportKinoTitleRequest(string Source, string ExternalId, string? Kind, bool ImportEpisodes = true, bool ForceRefresh = false);
public sealed record SetCommentVisibilityRequest(bool IsHidden);
public sealed record UpdateUserRoleRequest(string Role);

[ApiController, Authorize(Roles = "Admin,Moderator"), Route("api/admin")]
public sealed class AdminController(AdminService admin, CatalogService catalog, LibraryService library) : ControllerBase
{
    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard(CancellationToken ct) => Ok(await admin.GetDashboardAsync(ct));

    [HttpPost("titles")]
    public async Task<ActionResult<TitleDetailDto>> CreateTitle([FromBody] UpsertManualTitleRequest req, CancellationToken ct)
    {
        try { return Ok(await admin.CreateManualTitleAsync(req, ct)); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpPut("titles/{id:int}")]
    public async Task<ActionResult<TitleDetailDto>> UpdateTitle(int id, [FromBody] UpsertManualTitleRequest req, CancellationToken ct)
    {
        try { return Ok(await admin.UpdateTitleAsync(id, req, ct)); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [Authorize(Roles = "Admin"), HttpDelete("titles/{id:int}")]
    public async Task<IActionResult> DeleteTitle(int id, CancellationToken ct)
    {
        try { await admin.DeleteTitleAsync(id, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
    }

    [HttpPost("titles/{id:int}/seasons")]
    public async Task<ActionResult<SeasonDto>> AddSeason(int id, [FromBody] CreateSeasonRequest req, CancellationToken ct)
    {
        try { return Ok(await admin.AddSeasonAsync(id, req, ct)); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpPost("seasons/{seasonId:int}/episodes")]
    public async Task<ActionResult<EpisodeDto>> AddEpisode(int seasonId, [FromBody] CreateEpisodeRequest req, CancellationToken ct)
    {
        try { return Ok(await admin.AddEpisodeAsync(seasonId, req, ct)); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpDelete("episodes/{episodeId:int}")]
    public async Task<IActionResult> DeleteEpisode(int episodeId, CancellationToken ct)
    {
        try { await admin.DeleteEpisodeAsync(episodeId, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
    }

    [HttpPost("titles/{id:int}/poster")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> UploadPoster(int id, IFormFile file, CancellationToken ct)
    {
        if (file is null) return BadRequest(new { message = "Файл не передан." });
        try
        {
            var url = await admin.UploadTitlePosterAsync(id, file, ct);
            return Ok(new { posterUrl = url });
        }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpPost("titles/{id:int}/video")]
    [RequestSizeLimit(2_147_483_648)]
    [RequestFormLimits(MultipartBodyLengthLimit = 2_147_483_648)]
    public async Task<IActionResult> UploadTitleVideo(int id, IFormFile file, CancellationToken ct)
    {
        if (file is null) return BadRequest(new { message = "Видеофайл не передан." });
        try { return Ok(await admin.UploadTitleVideoAsync(id, file, ct)); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpPost("episodes/{episodeId:int}/video")]
    [RequestSizeLimit(2_147_483_648)]
    [RequestFormLimits(MultipartBodyLengthLimit = 2_147_483_648)]
    public async Task<IActionResult> UploadEpisodeVideo(int episodeId, IFormFile file, CancellationToken ct)
    {
        if (file is null) return BadRequest(new { message = "Видеофайл не передан." });
        try { return Ok(await admin.UploadEpisodeVideoAsync(episodeId, file, ct)); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpPost("kino/import")]
    public async Task<ActionResult<TitleDetailDto>> ImportFromKino([FromBody] ImportKinoTitleRequest req, CancellationToken ct)
    {
        TitleKind? kindHint = req.Kind?.ToLowerInvariant() switch
        {
            "series" or "tv" => TitleKind.Series,
            "movie" => TitleKind.Movie,
            _ => null
        };
        try
        {
            return Ok(await catalog.MaterializeFromKinoAsync(
                req.Source, req.ExternalId, kindHint, req.ImportEpisodes, req.ForceRefresh, User.GetUserId(), ct));
        }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpPost("kino/import-collection")]
    public async Task<IActionResult> ImportCollection([FromBody] ImportCollectionRequest req, CancellationToken ct)
    {
        try { return Ok(await admin.ImportCollectionBatchAsync(req, ct)); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpGet("comments")]
    public async Task<IActionResult> Comments(CancellationToken ct) => Ok(await admin.GetCommentsModerationAsync(ct));

    [HttpPatch("comments/{commentId:int}/visibility")]
    public async Task<IActionResult> SetCommentVisibility(int commentId, [FromBody] SetCommentVisibilityRequest req, CancellationToken ct)
    {
        try { await admin.SetCommentVisibilityAsync(commentId, req.IsHidden, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
    }

    [HttpDelete("comments/{commentId:int}")]
    public async Task<IActionResult> DeleteComment(int commentId, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        try { await library.DeleteOwnOrAdminCommentAsync(userId.Value, true, commentId, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
    }

    [Authorize(Roles = "Admin"), HttpGet("users")]
    public async Task<IActionResult> Users(CancellationToken ct) => Ok(await admin.GetUsersAsync(ct));

    [Authorize(Roles = "Admin"), HttpPatch("users/{userId:int}/role")]
    public async Task<IActionResult> UpdateUserRole(int userId, [FromBody] UpdateUserRoleRequest req, CancellationToken ct)
    {
        try { await admin.UpdateUserRoleAsync(userId, req.Role, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }
}
