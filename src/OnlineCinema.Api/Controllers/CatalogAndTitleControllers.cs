using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using OnlineCinema.Api.Features;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/catalog")]
public sealed class CatalogController(CatalogService catalog) : ControllerBase
{
    [HttpGet("status")]
    public async Task<IActionResult> Status(CancellationToken ct) => Ok(await catalog.GetStatusAsync(ct));

    [HttpGet("filters")]
    public async Task<IActionResult> Filters(CancellationToken ct) => Ok(await catalog.GetFiltersAsync(ct));

    [HttpGet("featured")]
    public async Task<IActionResult> Featured(CancellationToken ct) =>
        Ok(await catalog.GetFeaturedHomeAsync(User.GetUserId(), ct));

    [Authorize, HttpGet("personalized")]
    public async Task<ActionResult<List<TitleSummaryDto>>> Personalized(CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        return Ok(await catalog.GetPersonalizedPicksAsync(userId.Value, ct));
    }

    [EnableRateLimiting("search"), HttpGet("browse")]
    public async Task<ActionResult<PagedResponse<TitleSummaryDto>>> Browse(
        [FromQuery] string scope = "unified",
        [FromQuery] string? q = null,
        [FromQuery] string? kind = null,
        [FromQuery] string? genre = null,
        [FromQuery] string? country = null,
        [FromQuery] int? yearFrom = null,
        [FromQuery] int? yearTo = null,
        [FromQuery] decimal? minRating = null,
        [FromQuery] string? sort = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 30,
        [FromQuery] bool includeAll = false,
        CancellationToken ct = default)
    {
        return Ok(await catalog.BrowseUnifiedAsync(
            scope, q, kind, genre, country, yearFrom, yearTo, minRating, sort, page, pageSize,
            User.GetUserId(), User.IsStaff(), includeAll, ct));
    }

    [HttpGet("titles")]
    public async Task<ActionResult<PagedResponse<TitleSummaryDto>>> Titles(
        [FromQuery] string? q,
        [FromQuery] string? kind,
        [FromQuery] string? genre,
        [FromQuery] string? country,
        [FromQuery] int? yearFrom,
        [FromQuery] int? yearTo,
        [FromQuery] decimal? minRating,
        [FromQuery] string? source,
        [FromQuery] string? sort,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 24,
        CancellationToken ct = default)
    {
        return Ok(await catalog.QueryLocalTitlesAsync(
            q, kind, genre, country, yearFrom, yearTo, minRating, source, sort, page, pageSize,
            User.GetUserId(), includeUnpublished: User.IsStaff(), includeAll: User.IsStaff(), ct));
    }

    [EnableRateLimiting("search"), HttpGet("suggest")]
    public async Task<ActionResult<List<SuggestResponseItem>>> Suggest(
        [FromQuery] string q,
        [FromQuery] string? kind,
        CancellationToken ct)
    {
        return Ok(await catalog.GetSuggestAsync(q ?? string.Empty, kind, ct));
    }

    [EnableRateLimiting("search"), HttpGet("live-search")]
    public async Task<ActionResult<LiveSearchResponse>> LiveSearch(
        [FromQuery] string q,
        [FromQuery] string? kind,
        CancellationToken ct)
    {
        return Ok(await catalog.LiveSearchAsync(q ?? string.Empty, kind, User.GetUserId(), ct));
    }

    [HttpGet("collections/{slug}")]
    public async Task<ActionResult<PagedResponse<TitleSummaryDto>>> Collection(
        string slug,
        [FromQuery] int page = 1,
        [FromQuery] int limit = 24,
        CancellationToken ct = default)
    {
        try
        {
            return Ok(await catalog.GetCollectionAsync(slug, page, limit, User.GetUserId(), ct));
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpGet("anime")]
    public async Task<ActionResult<PagedResponse<TitleSummaryDto>>> Anime(
        [FromQuery] int page = 1,
        [FromQuery] int limit = 24,
        CancellationToken ct = default)
    {
        return Ok(await catalog.GetAnimeAsync(page, limit, User.GetUserId(), ct));
    }

    [HttpGet("calendar")]
    public async Task<ActionResult<PagedResponse<TitleSummaryDto>>> Calendar(
        [FromQuery] string? kind = null,
        [FromQuery] int page = 1,
        [FromQuery] int limit = 24,
        CancellationToken ct = default)
    {
        return Ok(await catalog.GetCalendarAsync(kind, page, limit, User.GetUserId(), ct));
    }
}

[ApiController, Route("api/titles")]
public sealed class TitlesController(CatalogService catalog) : ControllerBase
{
    [HttpGet("{id:int}")]
    public async Task<ActionResult<TitleDetailDto>> GetById(int id, CancellationToken ct)
    {
        var detail = await catalog.GetTitleDetailAsync(id, User.GetUserId(), ct);
        if (detail is null) return NotFound(new { message = "Тайтл не найден." });
        if (!detail.IsPublished && !User.IsStaff()) return NotFound(new { message = "Тайтл не найден." });
        return Ok(detail);
    }

    [HttpGet("{id:int}/similar")]
    public async Task<ActionResult<List<TitleSummaryDto>>> Similar(int id, CancellationToken ct)
    {
        return Ok(await catalog.GetSimilarTitlesAsync(id, User.GetUserId(), ct));
    }

    [HttpGet("{id:int}/skip-markers")]
    public async Task<IActionResult> SkipMarkers(
        int id,
        [FromQuery] int? season = null,
        [FromQuery] int? episode = null,
        CancellationToken ct = default)
    {
        var markers = await catalog.GetSkipMarkersAsync(id, season, episode, ct);
        return markers is null ? Ok(new { available = false }) : Ok(new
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

        TitleKind? kindHint = req.Kind?.ToLowerInvariant() switch
        {
            "series" or "tv" => TitleKind.Series,
            "movie" => TitleKind.Movie,
            _ => null
        };

        try
        {
            var detail = await catalog.MaterializeFromKinoAsync(
                req.Source, req.ExternalId, kindHint, importEpisodes: true, forceRefresh: false, User.GetUserId(), ct);
            return Ok(detail);
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPost("{id:int}/view")]
    public async Task<IActionResult> RecordView(int id, CancellationToken ct)
    {
        await catalog.RecordViewAsync(id, User.GetUserId(), ct);
        return NoContent();
    }
}

[ApiController, Route("api/people")]
public sealed class PeopleController(CatalogService catalog) : ControllerBase
{
    [HttpGet("{id:int}")]
    public async Task<ActionResult<PersonDetailDto>> GetById(int id, CancellationToken ct)
    {
        var person = await catalog.GetPersonDetailAsync(id, User.GetUserId(), ct);
        return person is null ? NotFound(new { message = "Персона не найдена." }) : Ok(person);
    }
}
