namespace OnlineCinema.Domain.Entities;

public sealed class ArticleTitle
{
    public int ArticleId { get; set; }
    public Article Article { get; set; } = null!;

    public int TitleId { get; set; }
    public Title Title { get; set; } = null!;
}
