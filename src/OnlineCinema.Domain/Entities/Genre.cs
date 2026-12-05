namespace OnlineCinema.Domain.Entities;

public sealed class Genre
{
    public int Id { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;

    public ICollection<TitleGenre> TitleGenres { get; set; } = [];
}
