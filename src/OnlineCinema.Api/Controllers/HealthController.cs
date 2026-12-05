using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("health")]
public sealed class HealthController(CinemaDbContext db) : ControllerBase
{
    [HttpGet("live")]
    public IActionResult Live() => Ok(new { status = "ok" });

    [HttpGet("ready")]
    public async Task<IActionResult> Ready(CancellationToken ct)
    {
        var canConnect = await db.Database.CanConnectAsync(ct);
        return canConnect ? Ok(new { status = "ready" }) : StatusCode(503, new { status = "db_unavailable" });
    }
}
