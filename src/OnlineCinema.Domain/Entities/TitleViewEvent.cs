namespace OnlineCinema.Domain.Entities;

public sealed class TitleViewEvent
{
    public int Id { get; set; }
    public int TitleId { get; set; }
    public Title Title { get; set; } = null!;

    public int? UserId { get; set; }
    public DateTimeOffset ViewedAt { get; set; } = DateTimeOffset.UtcNow;
}
