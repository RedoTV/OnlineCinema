namespace OnlineCinema.Domain.Contracts;

public sealed record CommentDto(
    int Id,
    int TitleId,
    int UserId,
    string Username,
    string DisplayName,
    int? ParentId,
    string Body,
    bool IsSpoiler,
    bool IsHidden,
    int LikesCount,
    bool LikedByMe,
    DateTimeOffset CreatedAt,
    List<CommentDto> Replies);

public sealed record ContinueWatchingDto(
    int TitleId,
    string Kind,
    string TitleRu,
    string? PosterUrl,
    int? EpisodeId,
    int? SeasonNumber,
    int? EpisodeNumber,
    string? EpisodeName,
    int PositionSeconds,
    int DurationSeconds,
    DateTimeOffset UpdatedAt);

public sealed record UserLibraryItemDto(
    int TitleId,
    string Status,
    int? MyRating,
    DateTimeOffset UpdatedAt,
    TitleSummaryDto Title);

public sealed record SetStatusRequest(string Status);
public sealed record SetRatingRequest(int Score);
public sealed record AddCommentRequest(int? ParentId, string Body, bool IsSpoiler);

public sealed record SaveProgressRequest(
    int TitleId,
    int? EpisodeId,
    int? SeasonNumber,
    int? EpisodeNumber,
    int PositionSeconds,
    int DurationSeconds);
