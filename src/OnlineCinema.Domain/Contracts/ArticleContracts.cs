namespace OnlineCinema.Domain.Contracts;

public sealed record ArticleSummaryDto(
    int Id,
    string Slug,
    string Title,
    string Summary,
    string Category,
    string? CoverUrl,
    string AuthorName,
    DateTimeOffset PublishedAt,
    List<TitleSummaryDto> LinkedTitles);

public sealed record ArticleDetailDto(
    int Id,
    string Slug,
    string Title,
    string Summary,
    string ContentHtml,
    string Category,
    string? CoverUrl,
    string AuthorName,
    bool IsPublished,
    DateTimeOffset PublishedAt,
    List<TitleSummaryDto> LinkedTitles);

public sealed record UpsertArticleRequest(
    string Title,
    string Summary,
    string ContentHtml,
    string Category,
    string? CoverUrl,
    bool IsPublished,
    List<int> LinkedTitleIds);
