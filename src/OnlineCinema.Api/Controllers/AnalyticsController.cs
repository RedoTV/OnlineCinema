using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features.Analytics;

namespace OnlineCinema.Api.Controllers;

[ApiController, Authorize(Roles = "Admin,Moderator"), Route("api/analytics")]
public sealed class AnalyticsController(AnalyticsService analytics) : ControllerBase
{
    [HttpGet("overview")]
    public async Task<IActionResult> Overview([FromQuery] int days = 30, CancellationToken ct = default) =>
        Ok(await analytics.GetOverviewAsync(days, ct));
}
