using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/tonight")]
public sealed class TonightController(TonightService tonight, IAiCuratorClient? ai = null) : ControllerBase
{
    [HttpGet("status")]
    public async Task<IActionResult> Status(CancellationToken ct)
    {
        if (ai is null) return Ok(new { aiConfigured = false, aiModel = (string?)null });
        var settings = await ai.GetSettingsAsync(ct);
        return Ok(new { aiConfigured = settings.Configured && settings.Enabled, aiModel = settings.PrimaryModel });
    }

    [HttpPost("recommend")]
    public async Task<ActionResult<List<TonightCandidateDto>>> Recommend([FromBody] TonightRequest req, CancellationToken ct)
    {
        return Ok(await tonight.RecommendAsync(req, User.GetUserId(), ct));
    }

    [HttpPost("rooms")]
    public async Task<ActionResult<SelectionRoomDto>> CreateRoom([FromBody] CreateRoomRequest req, CancellationToken ct)
    {
        var displayName = User.FindFirst("display_name")?.Value ?? User.Identity?.Name;
        return Ok(await tonight.CreateRoomAsync(req, User.GetUserId(), displayName, ct));
    }

    [HttpGet("rooms/{code}")]
    public async Task<ActionResult<SelectionRoomDto>> GetRoom(string code, CancellationToken ct)
    {
        var room = await tonight.GetRoomAsync(code, ct);
        return room is null ? NotFound(new { message = "Комната не найдена." }) : Ok(room);
    }

    [HttpPost("rooms/{code}/participants")]
    public async Task<ActionResult<SelectionRoomDto>> JoinRoom(string code, [FromBody] JoinRoomParticipantRequest req, CancellationToken ct)
    {
        try
        {
            return Ok(await tonight.UpsertParticipantAsync(code, User.GetUserId(), req, ct));
        }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { message = ex.Message }); }
    }

    [HttpDelete("rooms/{code}/participants/{participantId:int}")]
    public async Task<ActionResult<SelectionRoomDto>> RemoveParticipant(string code, int participantId, CancellationToken ct)
    {
        try
        {
            return Ok(await tonight.RemoveParticipantAsync(code, participantId, ct));
        }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
    }

    [HttpPost("rooms/{code}/recommend")]
    public async Task<ActionResult<List<TonightCandidateDto>>> RecommendRoom(
        string code,
        [FromQuery] string? genreMatchMode = null,
        CancellationToken ct = default)
    {
        try
        {
            return Ok(await tonight.RecommendForRoomAsync(code, genreMatchMode, ct));
        }
        catch (KeyNotFoundException ex) { return NotFound(new { message = ex.Message }); }
    }
}

[ApiController, Authorize(Roles = "Admin,Moderator"), Route("api/analytics")]
public sealed class AnalyticsController(AnalyticsService analytics) : ControllerBase
{
    [HttpGet("overview")]
    public async Task<IActionResult> Overview([FromQuery] int days = 30, CancellationToken ct = default)
    {
        return Ok(await analytics.GetOverviewAsync(days, ct));
    }
}
