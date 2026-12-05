namespace OnlineCinema.Domain.Entities;

public sealed class Season
{
    public int Id { get; set; }
    public int TitleId { get; set; }
    public Title Title { get; set; } = null!;

    public int SeasonNumber { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Overview { get; set; }
    public string? AirDate { get; set; }
    public string? PosterUrl { get; set; }
    public int EpisodeCount { get; set; }

    public ICollection<Episode> Episodes { get; set; } = [];
}
