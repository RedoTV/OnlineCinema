namespace OnlineCinema.Domain.Entities;

public sealed class PlaybackProgress
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public int TitleId { get; set; }
    public Title Title { get; set; } = null!;

    public int? EpisodeId { get; set; }
    public Episode? Episode { get; set; }

    public int? SeasonNumber { get; set; }
    public int? EpisodeNumber { get; set; }

    public int PositionSeconds { get; set; }
    public int DurationSeconds { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
