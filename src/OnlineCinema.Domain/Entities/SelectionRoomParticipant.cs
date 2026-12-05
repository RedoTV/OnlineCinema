namespace OnlineCinema.Domain.Entities;

public sealed class SelectionRoomParticipant
{
    public int Id { get; set; }
    public int RoomId { get; set; }
    public SelectionRoom Room { get; set; } = null!;

    public int? UserId { get; set; }
    public string DisplayName { get; set; } = string.Empty;
    public List<string> PreferredGenres { get; set; } = [];
    public List<string> ExcludedGenres { get; set; } = [];
    public bool IncludeWatchHistory { get; set; }
    public DateTimeOffset JoinedAt { get; set; } = DateTimeOffset.UtcNow;
}
