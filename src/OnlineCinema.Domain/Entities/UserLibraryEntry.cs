using OnlineCinema.Domain.Enums;

namespace OnlineCinema.Domain.Entities;

public sealed class UserLibraryEntry
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public int TitleId { get; set; }
    public Title Title { get; set; } = null!;

    public LibraryStatus Status { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
