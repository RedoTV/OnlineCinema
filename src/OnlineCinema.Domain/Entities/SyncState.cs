namespace OnlineCinema.Domain.Entities;

public sealed class SyncState
{
    public string Id { get; set; } = string.Empty;
    public string? Cursor { get; set; }
    public DateTimeOffset? LastSyncedAt { get; set; }
    public int LastBatchCount { get; set; }
    public int TotalSyncedTitles { get; set; }
    public string? LastError { get; set; }
}
