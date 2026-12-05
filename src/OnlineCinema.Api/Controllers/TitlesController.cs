using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features.Catalog;
using OnlineCinema.Api.Web;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/titles")]
public sealed class TitlesController(CatalogService catalog) : ControllerBase
{
    [HttpGet("{id:int}")]
    public async Task<ActionResult<TitleDetailDto>> GetById(int id, CancellationToken ct)
    {
        var detail = await catalog.GetTitleDetailAsync(id, User.GetUserId(), ct);
        if (detail is null || (!detail.IsPublished && !User.IsStaff()))
            return NotFound(new { message = "Тайтл не найден." });
        return Ok(detail);
    }

    [HttpGet("{id:int}/similar")]
    public async Task<ActionResult<List<TitleSummaryDto>>> Similar(int id, CancellationToken ct) =>
        Ok(await catalog.GetSimilarTitlesAsync(id, User.GetUserId(), ct));

    [HttpGet("{id:int}/skip-markers")]
    public async Task<IActionResult> SkipMarkers(
        int id,
        [FromQuery] int? season = null,
        [FromQuery] int? episode = null,
        CancellationToken ct = default)
    {
        var markers = await catalog.GetSkipMarkersAsync(id, season, episode, ct);
        return markers is null
            ? Ok(new { available = false })
            : Ok(new
            {
                available = true,
                markers.IntroStart,
                markers.IntroEnd,
                markers.RecapStart,
                markers.RecapEnd,
                markers.CreditsStart,
                markers.CreditsEnd
            });
    }

    [HttpPost("materialize")]
    public async Task<ActionResult<TitleDetailDto>> Materialize([FromBody] MaterializeTitleRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Source) || string.IsNullOrWhiteSpace(req.ExternalId))
            return BadRequest(new { message = "Укажите source и externalId." });

        return Ok(await catalog.MaterializeFromKinoAsync(
            req.Source, req.ExternalId, CatalogService.ParseKind(req.Kind),
            importEpisodes: true, forceRefresh: false, User.GetUserId(), ct));
    }

    [HttpPost("{id:int}/view")]
    public async Task<IActionResult> RecordView(int id, CancellationToken ct)
    {
        await catalog.RecordViewAsync(id, User.GetUserId(), ct);
        return NoContent();
    }
}
