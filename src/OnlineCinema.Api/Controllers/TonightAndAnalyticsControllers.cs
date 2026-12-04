using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/tonight")]
public sealed class TonightController(TonightService tonight) : ControllerBase
{
    [HttpPost("recommend")]
    public async Task<ActionResult<List<TonightCandidateDto>>> Recommend([FromBody] TonightRequest req, CancellationToken ct)
    {
        return Ok(await tonight.RecommendAsync(req, User.GetUserId(), ct));
    }
}

[ApiController, Route("api/analytics")]
public sealed class AnalyticsController(AnalyticsService analytics) : ControllerBase
{
    [HttpGet("overview")]
    public async Task<IActionResult> Overview([FromQuery] int days = 30, CancellationToken ct = default)
    {
        return Ok(await analytics.GetOverviewAsync(days, ct));
    }
}
