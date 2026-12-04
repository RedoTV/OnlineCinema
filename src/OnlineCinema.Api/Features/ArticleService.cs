using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Infrastructure.Media;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Features;

public sealed record UpsertArticleRequest(
    string Title,
    string Summary,
    string ContentHtml,
    string Category,
    string? CoverUrl,
    bool IsPublished,
    List<int> LinkedTitleIds);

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
            query = query.Where(a => a.Category == category.Trim().ToLower());

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(a => a.Title.ToLower().Contains(term) || a.Summary.ToLower().Contains(term));
        }

        query = query.OrderByDescending(a => a.PublishedAt);
        var total = await query.CountAsync(ct);
        var items = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        var dtos = items.Select(a => new ArticleSummaryDto(
            a.Id,
            a.Slug,
            a.Title,
            a.Summary,
            a.Category,
            MediaUrlHelper.ToDisplayUrl(a.CoverUrl),
            a.Author.DisplayName,
            a.PublishedAt,
            a.LinkedTitles.Select(lt => CatalogService.ToSummary(lt.Title)).ToList())).ToList();

        return new(dtos, total, page, pageSize, page * pageSize < total);
    }

    public async Task<ArticleDetailDto?> GetArticleAsync(string idOrSlug, bool includeUnpublished, CancellationToken ct)
    {
        var query = db.Articles
            .AsNoTracking()
            .Include(a => a.Author)
            .Include(a => a.LinkedTitles).ThenInclude(lt => lt.Title).ThenInclude(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .AsQueryable();

        Article? article = int.TryParse(idOrSlug, out var id)
            ? await query.SingleOrDefaultAsync(a => a.Id == id, ct)
            : await query.SingleOrDefaultAsync(a => a.Slug == idOrSlug, ct);

        if (article is null) return null;
        if (!article.IsPublished && !includeUnpublished) return null;

        return ToDetail(article);
    }

    public async Task<ArticleDetailDto> CreateArticleAsync(int authorId, UpsertArticleRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Title))
            throw new ArgumentException("Укажите заголовок статьи.");

        var baseSlug = MediaUrlHelper.Slugify(req.Title);
        if (string.IsNullOrWhiteSpace(baseSlug)) baseSlug = "article";
        var slug = $"{baseSlug}-{Guid.NewGuid().ToString("N")[..6]}";

        var article = new Article
        {
            Slug = slug,
            Title = req.Title.Trim(),
            Summary = req.Summary?.Trim() ?? string.Empty,
            ContentHtml = req.ContentHtml ?? string.Empty,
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

        if (string.IsNullOrWhiteSpace(req.Title))
            throw new ArgumentException("Заголовок статьи не может быть пустым.");

        article.Title = req.Title.Trim();
        article.Summary = req.Summary?.Trim() ?? string.Empty;
        article.ContentHtml = req.ContentHtml ?? string.Empty;
        article.Category = NormalizeCategory(req.Category);
        if (!string.IsNullOrWhiteSpace(req.CoverUrl)) article.CoverUrl = req.CoverUrl.Trim();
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
        var url = await mediaService.SavePosterAsync(file, ct);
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

    private static ArticleDetailDto ToDetail(Article a) => new(
        a.Id,
        a.Slug,
        a.Title,
        a.Summary,
        a.ContentHtml,
        a.Category,
        MediaUrlHelper.ToDisplayUrl(a.CoverUrl),
        a.Author.DisplayName,
        a.IsPublished,
        a.PublishedAt,
        a.LinkedTitles.Select(lt => CatalogService.ToSummary(lt.Title)).ToList());
}
