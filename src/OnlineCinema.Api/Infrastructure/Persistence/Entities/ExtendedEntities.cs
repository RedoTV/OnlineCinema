namespace OnlineCinema.Api.Infrastructure.Persistence.Entities;

public sealed class KinoApiCacheEntry
{
    public string Key { get; set; } = string.Empty;
    public string PayloadJson { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAt { get; set; }
}

public sealed class SyncState
{
    public string Id { get; set; } = string.Empty;
    public string? Cursor { get; set; }
    public DateTimeOffset? LastSyncedAt { get; set; }
    public int LastBatchCount { get; set; }
    public int TotalSyncedTitles { get; set; }
    public string? LastError { get; set; }
}

public sealed class Article
{
    public int Id { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string ContentHtml { get; set; } = string.Empty;
    public string Category { get; set; } = "news";
    public string? CoverUrl { get; set; }

    public int AuthorId { get; set; }
    public User Author { get; set; } = null!;

    public bool IsPublished { get; set; } = true;
    public DateTimeOffset PublishedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<ArticleTitle> LinkedTitles { get; set; } = [];
}

public sealed class ArticleTitle
{
    public int ArticleId { get; set; }
    public Article Article { get; set; } = null!;

    public int TitleId { get; set; }
    public Title Title { get; set; } = null!;
}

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

    public ICollection<SelectionRoomParticipant> Participants { get; set; } = [];
}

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

public sealed class AppSetting
{
    public string Key { get; set; } = string.Empty;
    public string Value { get; set; } = string.Empty;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
