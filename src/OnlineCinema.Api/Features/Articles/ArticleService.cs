using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Mapping;
using OnlineCinema.Infrastructure.Media;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Api.Features.Articles;

public sealed class ArticleService(CinemaDbContext db, LocalMediaService mediaService)
{
    public async Task<PagedResponse<ArticleSummaryDto>> GetArticlesAsync(
        string? category, string? q, int page, int pageSize, bool includeUnpublished, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 30);

        var query = db.Articles
            .AsNoTracking()
            .Include(a => a.Author)
            .Include(a => a.LinkedTitles).ThenInclude(lt => lt.Title).ThenInclude(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .AsQueryable();

        if (!includeUnpublished)
            query = query.Where(a => a.IsPublished);

        if (!string.IsNullOrWhiteSpace(category))
        {
            var cat = category.Trim().ToLowerInvariant();
            query = query.Where(a => a.Category == cat);
        }

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(a => a.Title.ToLower().Contains(term) || a.Summary.ToLower().Contains(term));
        }

        query = query.OrderByDescending(a => a.PublishedAt);
        var total = await query.CountAsync(ct);
        var rows = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return new(rows.Select(CinemaMapper.ToArticleSummary).ToList(), total, page, pageSize, page * pageSize < total);
    }

    public async Task<ArticleDetailDto?> GetArticleAsync(string idOrSlug, bool includeUnpublished, CancellationToken ct)
    {
        var query = db.Articles
            .AsNoTracking()
            .Include(a => a.Author)
            .Include(a => a.LinkedTitles).ThenInclude(lt => lt.Title).ThenInclude(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .AsQueryable();

        if (!includeUnpublished)
            query = query.Where(a => a.IsPublished);

        var article = int.TryParse(idOrSlug, out var id)
            ? await query.SingleOrDefaultAsync(a => a.Id == id, ct)
            : await query.SingleOrDefaultAsync(a => a.Slug == idOrSlug, ct);

        return article is null ? null : CinemaMapper.ToArticleDetail(article);
    }

    public async Task<ArticleDetailDto> CreateArticleAsync(int authorId, UpsertArticleRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Title))
            throw new ArgumentException("Заголовок статьи обязателен.");

        var baseSlug = MediaUrlHelper.Slugify(req.Title);
        if (string.IsNullOrWhiteSpace(baseSlug))
            baseSlug = $"article-{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}";

        var slug = baseSlug;
        var suffix = 2;
        while (await db.Articles.AnyAsync(a => a.Slug == slug, ct))
            slug = $"{baseSlug}-{suffix++}";

        var article = new Article
        {
            Slug = slug,
            Title = req.Title.Trim(),
            Summary = req.Summary.Trim(),
            ContentHtml = req.ContentHtml,
            Category = NormalizeCategory(req.Category),
            CoverUrl = string.IsNullOrWhiteSpace(req.CoverUrl) ? null : req.CoverUrl.Trim(),
            AuthorId = authorId,
            IsPublished = req.IsPublished,
            PublishedAt = DateTimeOffset.UtcNow,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };
        db.Articles.Add(article);
        await db.SaveChangesAsync(ct);
        await SyncLinkedTitlesAsync(article.Id, req.LinkedTitleIds, ct);
        return (await GetArticleAsync(article.Id.ToString(), true, ct))!;
    }

    public async Task<ArticleDetailDto> UpdateArticleAsync(int id, UpsertArticleRequest req, CancellationToken ct)
    {
        var article = await db.Articles.SingleOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new KeyNotFoundException("Статья не найдена.");

        article.Title = req.Title.Trim();
        article.Summary = req.Summary.Trim();
        article.ContentHtml = req.ContentHtml;
        article.Category = NormalizeCategory(req.Category);
        if (req.CoverUrl is not null)
            article.CoverUrl = string.IsNullOrWhiteSpace(req.CoverUrl) ? null : req.CoverUrl.Trim();
        article.IsPublished = req.IsPublished;
        article.UpdatedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(ct);
        await SyncLinkedTitlesAsync(article.Id, req.LinkedTitleIds, ct);
        return (await GetArticleAsync(article.Id.ToString(), true, ct))!;
    }

    public async Task DeleteArticleAsync(int id, CancellationToken ct)
    {
        var article = await db.Articles.SingleOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new KeyNotFoundException("Статья не найдена.");
        db.Articles.Remove(article);
        await db.SaveChangesAsync(ct);
    }

    public async Task<string> UploadCoverAsync(int id, IFormFile file, CancellationToken ct)
    {
        var article = await db.Articles.SingleOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new KeyNotFoundException("Статья не найдена.");
        var url = await mediaService.SaveImageAsync(file, "covers", ct);
        article.CoverUrl = url;
        article.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return url;
    }

    private async Task SyncLinkedTitlesAsync(int articleId, List<int> titleIds, CancellationToken ct)
    {
        var existing = await db.ArticleTitles.Where(at => at.ArticleId == articleId).ToListAsync(ct);
        db.ArticleTitles.RemoveRange(existing);

        var distinct = titleIds.Distinct().Take(12).ToList();
        if (distinct.Count > 0)
        {
            var validIds = await db.Titles.AsNoTracking()
                .Where(t => distinct.Contains(t.Id))
                .Select(t => t.Id)
                .ToListAsync(ct);

            foreach (var tid in validIds)
                db.ArticleTitles.Add(new ArticleTitle { ArticleId = articleId, TitleId = tid });
        }

        await db.SaveChangesAsync(ct);
    }

    private static string NormalizeCategory(string? raw) => raw?.Trim().ToLowerInvariant() switch
    {
        "review" or "editorial" or "selection" => raw.Trim().ToLowerInvariant(),
        _ => "news"
    };
}
