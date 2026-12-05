using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using OnlineCinema.Api.Features.Catalog;
using OnlineCinema.Api.Web;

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
        return !userId.HasValue ? Unauthorized() : Ok(await catalog.GetPersonalizedPicksAsync(userId.Value, ct));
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
        CancellationToken ct = default) =>
        Ok(await catalog.BrowseUnifiedAsync(
            scope, q, kind, genre, country, yearFrom, yearTo, minRating, sort, page, pageSize,
            User.GetUserId(), User.IsStaff(), includeAll, ct));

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
        CancellationToken ct = default) =>
        Ok(await catalog.QueryLocalTitlesAsync(
            q, kind, genre, country, yearFrom, yearTo, minRating, source, sort, page, pageSize,
            User.GetUserId(), includeUnpublished: User.IsStaff(), includeAll: User.IsStaff(), ct));

    [EnableRateLimiting("search"), HttpGet("suggest")]
    public async Task<ActionResult<List<SuggestResponseItem>>> Suggest(
        [FromQuery] string q,
        [FromQuery] string? kind,
        CancellationToken ct) =>
        Ok(await catalog.GetSuggestAsync(q ?? string.Empty, kind, ct));

    [EnableRateLimiting("search"), HttpGet("live-search")]
    public async Task<ActionResult<LiveSearchResponse>> LiveSearch(
        [FromQuery] string q,
        [FromQuery] string? kind,
        CancellationToken ct) =>
        Ok(await catalog.LiveSearchAsync(q ?? string.Empty, kind, User.GetUserId(), ct));

    [HttpGet("collections/{slug}")]
    public async Task<ActionResult<PagedResponse<TitleSummaryDto>>> Collection(
        string slug,
        [FromQuery] int page = 1,
        [FromQuery] int limit = 24,
        CancellationToken ct = default) =>
        Ok(await catalog.GetCollectionAsync(slug, page, limit, User.GetUserId(), ct));

    [HttpGet("anime")]
    public async Task<ActionResult<PagedResponse<TitleSummaryDto>>> Anime(
        [FromQuery] int page = 1,
        [FromQuery] int limit = 24,
        CancellationToken ct = default) =>
        Ok(await catalog.GetAnimeAsync(page, limit, User.GetUserId(), ct));

    [HttpGet("calendar")]
    public async Task<ActionResult<PagedResponse<TitleSummaryDto>>> Calendar(
        [FromQuery] string? kind = null,
        [FromQuery] int page = 1,
        [FromQuery] int limit = 24,
        CancellationToken ct = default) =>
        Ok(await catalog.GetCalendarAsync(kind, page, limit, User.GetUserId(), ct));
}
