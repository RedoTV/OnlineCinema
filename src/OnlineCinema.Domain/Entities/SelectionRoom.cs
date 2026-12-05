namespace OnlineCinema.Domain.Entities;

public sealed class SelectionRoom
{
    public int Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int? CreatorUserId { get; set; }
    public string? Mood { get; set; }
    public string? Kind { get; set; }
    public int? MaxRuntimeMinutes { get; set; }
    public decimal? MinRating { get; set; }
    public int? YearFrom { get; set; }
    public int? YearTo { get; set; }
    public bool ExcludeWatched { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAt { get; set; } = DateTimeOffset.UtcNow.AddDays(3);

    public string SelectionStatus { get; set; } = "idle";
    public string? SelectionStartedBy { get; set; }
    public DateTimeOffset? SelectionStartedAt { get; set; }
    public string? SelectionGenreMatchMode { get; set; }
    public string? SelectionPrompt { get; set; }
    public string? SelectionResultsJson { get; set; }
    public int GameSeed { get; set; }

    public ICollection<SelectionRoomParticipant> Participants { get; set; } = [];
}
