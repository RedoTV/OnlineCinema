using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using OnlineCinema.Api.Features.Tonight;
using OnlineCinema.Api.Hubs;
using OnlineCinema.Api.Web;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/tonight")]
public sealed class TonightController(
    TonightService tonight,
    IAiCuratorClient? ai = null,
    TonightRoomCoordinator? coordinator = null,
    IHubContext<TonightRoomHub>? roomHub = null) : ControllerBase
{
    [HttpGet("status")]
    public async Task<IActionResult> Status(CancellationToken ct)
    {
        if (ai is null)
            return Ok(new { aiConfigured = false, aiModel = (string?)null });
        var settings = await ai.GetSettingsAsync(ct);
        return Ok(new { aiConfigured = settings.Configured && settings.Enabled, aiModel = settings.PrimaryModel });
    }

    [HttpPost("recommend")]
    public async Task<ActionResult<List<TonightCandidateDto>>> Recommend([FromBody] TonightRequest req, CancellationToken ct) =>
        Ok(await tonight.RecommendAsync(req, User.GetUserId(), ct));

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
        var updated = await tonight.UpsertParticipantAsync(code, User.GetUserId(), req, ct);
        if (roomHub is not null)
            await roomHub.Clients.Group(TonightRoomHub.GroupName(code)).SendAsync("RoomUpdated", updated, ct);
        return Ok(updated);
    }

    [HttpDelete("rooms/{code}/participants/{participantId:int}")]
    public async Task<ActionResult<SelectionRoomDto>> RemoveParticipant(string code, int participantId, CancellationToken ct)
    {
        var updated = await tonight.RemoveParticipantAsync(code, participantId, ct);
        if (roomHub is not null)
            await roomHub.Clients.Group(TonightRoomHub.GroupName(code)).SendAsync("RoomUpdated", updated, ct);
        return Ok(updated);
    }

    [HttpPost("rooms/{code}/recommend")]
    public async Task<ActionResult<List<TonightCandidateDto>>> RecommendRoom(
        string code,
        [FromQuery] string? genreMatchMode = null,
        [FromBody] RoomRecommendRequest? body = null,
        CancellationToken ct = default)
    {
        var mode = body?.GenreMatchMode ?? genreMatchMode ?? "all";
        if (coordinator is null)
            return Ok(await tonight.RecommendForRoomAsync(code, mode, body?.Prompt, body?.UseAi ?? true, ct));

        var initiatedBy = !string.IsNullOrWhiteSpace(body?.InitiatedBy)
            ? body.InitiatedBy.Trim()
            : User.FindFirst("display_name")?.Value ?? User.Identity?.Name ?? "Участник";

        var req = new RoomRecommendRequest(mode, body?.Prompt, body?.UseAi ?? true, initiatedBy);
        return Ok(await coordinator.RunOrJoinSelectionAsync(code, req, ct));
    }
}
