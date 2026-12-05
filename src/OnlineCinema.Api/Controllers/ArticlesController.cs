using Microsoft.AspNetCore.Mvc;
using OnlineCinema.Api.Features.Articles;
using OnlineCinema.Api.Web;

namespace OnlineCinema.Api.Controllers;

[ApiController, Route("api/articles")]
public sealed class ArticlesController(ArticleService articles) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResponse<ArticleSummaryDto>>> List(
        [FromQuery] string? category = null,
        [FromQuery] string? q = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 12,
        CancellationToken ct = default) =>
        Ok(await articles.GetArticlesAsync(category, q, page, pageSize, includeUnpublished: User.IsStaff(), ct));

    [HttpGet("{idOrSlug}")]
    public async Task<ActionResult<ArticleDetailDto>> GetOne(string idOrSlug, CancellationToken ct)
    {
        var article = await articles.GetArticleAsync(idOrSlug, includeUnpublished: User.IsStaff(), ct);
        return article is null ? NotFound(new { message = "Статья не найдена." }) : Ok(article);
    }
}
