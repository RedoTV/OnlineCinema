using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Controllers;

public sealed record ImportKinoTitleRequest(string Source, string ExternalId, string? Kind, bool ImportEpisodes = true, bool ForceRefresh = false);
public sealed record SetCommentVisibilityRequest(bool IsHidden);
public sealed record UpdateUserRoleRequest(string Role);
public sealed record CreateGenreRequest(string Name);
public sealed record BatchEpisodesRequest(int Count);
public sealed record UpdateAiSettingsRequest(bool Enabled, string PrimaryModel, string? FallbackModel);
public sealed record TestAiModelRequest(string? Model);

[ApiController, Authorize(Roles = "Admin,Moderator"), Route("api/admin")]
public sealed class AdminController(AdminService admin, CatalogService catalog, LibraryService library, ArticleService articles, IAiCuratorClient ai) : ControllerBase
{
    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard(CancellationToken ct) => Ok(await admin.GetDashboardAsync(ct));

    [HttpGet("sync/status")]
    public async Task<IActionResult> SyncStatus(CancellationToken ct) => Ok(await admin.GetSyncStatusAsync(ct));

    [HttpPost("sync/changes")]
    public async Task<IActionResult> SyncChanges(CancellationToken ct) => Ok(await admin.TriggerCursorSyncAsync(ct));

    [HttpPost("sync/bulk")]
    public async Task<IActionResult> SyncBulk([FromBody] BulkSyncRequest req, CancellationToken ct) => Ok(await admin.TriggerBulkPagesAsync(req, ct));

    [HttpGet("titles")]
    public async Task<IActionResult> SearchTitles(
        [FromQuery] string? q,
        [FromQuery] string? kind,
        [FromQuery] string? source,
        [FromQuery] bool? published,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default) =>
        Ok(await admin.SearchAdminTitlesAsync(q, kind, source, published, page, pageSize, ct));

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

    [HttpPost("seasons/{seasonId:int}/episodes/batch")]
    public async Task<ActionResult<List<EpisodeDto>>> AddEpisodesBatch(int seasonId, [FromBody] BatchEpisodesRequest req, CancellationToken ct)
    {
        try { return Ok(await admin.AddEpisodesBatchAsync(seasonId, req.Count, ct)); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
    }

    [HttpPut("episodes/{episodeId:int}")]
    public async Task<ActionResult<EpisodeDto>> UpdateEpisode(int episodeId, [FromBody] CreateEpisodeRequest req, CancellationToken ct)
    {
        try { return Ok(await admin.UpdateEpisodeAsync(episodeId, req, ct)); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpDelete("seasons/{seasonId:int}")]
    public async Task<IActionResult> DeleteSeason(int seasonId, CancellationToken ct)
    {
        try { await admin.DeleteSeasonAsync(seasonId, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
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

    [HttpPost("titles/{id:int}/backdrop")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> UploadBackdrop(int id, IFormFile file, CancellationToken ct)
    {
        if (file is null) return BadRequest(new { message = "Файл не передан." });
        try
        {
            var url = await admin.UploadTitleBackdropAsync(id, file, ct);
            return Ok(new { backdropUrl = url });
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

    // Articles Management
    [HttpPost("articles")]
    public async Task<ActionResult<ArticleDetailDto>> CreateArticle([FromBody] UpsertArticleRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        try { return Ok(await articles.CreateArticleAsync(userId.Value, req, ct)); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpPut("articles/{id:int}")]
    public async Task<ActionResult<ArticleDetailDto>> UpdateArticle(int id, [FromBody] UpsertArticleRequest req, CancellationToken ct)
    {
        try { return Ok(await articles.UpdateArticleAsync(id, req, ct)); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpDelete("articles/{id:int}")]
    public async Task<IActionResult> DeleteArticle(int id, CancellationToken ct)
    {
        try { await articles.DeleteArticleAsync(id, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
    }

    [HttpPost("articles/{id:int}/cover")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> UploadArticleCover(int id, IFormFile file, CancellationToken ct)
    {
        if (file is null) return BadRequest(new { message = "Файл не передан." });
        try { return Ok(new { coverUrl = await articles.UploadCoverAsync(id, file, ct) }); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    // Directories
    [HttpGet("genres")]
    public async Task<IActionResult> Genres(CancellationToken ct) => Ok(await admin.GetGenresAsync(ct));

    [HttpPost("genres")]
    public async Task<IActionResult> CreateGenre([FromBody] CreateGenreRequest req, CancellationToken ct)
    {
        try { return Ok(await admin.CreateGenreAsync(req.Name, ct)); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpDelete("genres/{id:int}")]
    public async Task<IActionResult> DeleteGenre(int id, CancellationToken ct)
    {
        try { await admin.DeleteGenreAsync(id, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
    }

    [HttpGet("people")]
    public async Task<IActionResult> People([FromQuery] string? q, CancellationToken ct) => Ok(await admin.GetPeopleAsync(q, ct));

    [HttpPost("people")]
    public async Task<IActionResult> CreatePerson([FromBody] UpsertPersonRequest req, CancellationToken ct)
    {
        try { return Ok(await admin.CreatePersonAsync(req, ct)); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpDelete("people/{id:int}")]
    public async Task<IActionResult> DeletePerson(int id, CancellationToken ct)
    {
        try { await admin.DeletePersonAsync(id, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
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
        try { await admin.UpdateUserRoleAsync(User.GetUserId() ?? 0, userId, req.Role, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [Authorize(Roles = "Admin"), HttpDelete("users/{userId:int}")]
    public async Task<IActionResult> DeleteUser(int userId, CancellationToken ct)
    {
        try { await admin.DeleteUserAsync(User.GetUserId() ?? 0, userId, ct); return NoContent(); }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [Authorize(Roles = "Admin"), HttpGet("ai/settings")]
    public async Task<IActionResult> GetAiSettings([FromQuery] bool refresh = false, CancellationToken ct = default)
    {
        var settings = await ai.GetSettingsAsync(ct);
        var models = await ai.ListAvailableModelsAsync(refresh, ct);
        return Ok(new { settings, models });
    }

    [Authorize(Roles = "Admin"), HttpPut("ai/settings")]
    public async Task<IActionResult> UpdateAiSettings([FromBody] UpdateAiSettingsRequest req, CancellationToken ct)
    {
        try
        {
            return Ok(await ai.UpdateSettingsAsync(req.Enabled, req.PrimaryModel, req.FallbackModel, ct));
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [Authorize(Roles = "Admin"), HttpPost("ai/test")]
    public async Task<IActionResult> TestAiModel([FromBody] TestAiModelRequest? req, CancellationToken ct)
    {
        try
        {
            return Ok(await ai.TestModelAsync(req?.Model, ct));
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }
}
