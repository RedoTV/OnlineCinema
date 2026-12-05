using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features.Games;
using OnlineCinema.Api.Web;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/games")]
public sealed class GamesController(GameLeaderboardService leaderboard) : ControllerBase
{
    [HttpGet("leaderboard")]
    public async Task<ActionResult<GameLeaderboardResponse>> Leaderboard(
        [FromQuery] string game = "flappy",
        [FromQuery] string? mode = null,
        [FromQuery] int limit = 20,
        [FromQuery] string? playerName = null,
        CancellationToken ct = default) =>
        Ok(await leaderboard.GetLeaderboardAsync(game, mode, limit, User.GetUserId(), playerName, ct));

    [HttpPost("scores")]
    public async Task<ActionResult<GameScoreResultDto>> SubmitScore(
        [FromBody] SubmitGameScoreRequest req,
        CancellationToken ct) =>
        Ok(await leaderboard.SubmitScoreAsync(User.GetUserId(), req, ct));
}
