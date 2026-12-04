using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Features;

public static class MediaUrlHelper
{
    public static string? ToDisplayUrl(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var trimmed = raw.Trim();
        if (trimmed.StartsWith("/api/", StringComparison.Ordinal)) return trimmed;
        if (trimmed.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return "/api/media/image?url=" + Uri.EscapeDataString(trimmed);
        return null;
    }

    public static string Slugify(string value)
    {
        var chars = value.Trim().ToLowerInvariant()
            .Select(ch => char.IsLetterOrDigit(ch) ? ch : '-')
            .ToArray();
        var joined = new string(chars);
        while (joined.Contains("--", StringComparison.Ordinal))
            joined = joined.Replace("--", "-", StringComparison.Ordinal);
        return joined.Trim('-');
    }
}

public sealed record AuthUserDto(
    int Id,
    string Username,
    string Email,
    string DisplayName,
    string Role,
    DateTimeOffset? CreatedAt = null);

public sealed record AuthResponseDto(string Token, AuthUserDto User);

public sealed record TitleSummaryDto(
    int? LocalId,
    int? TmdbId,
    long? KinopoiskId,
    string? ImdbId,
    string Kind,
    string Source,
    string TitleRu,
    string? TitleOriginal,
    string? ShortDescription,
    int? ReleaseYear,
    int? RuntimeMinutes,
    string? AgeRating,
    string? PosterUrl,
    string? BackdropUrl,
    decimal? KinopoiskRating,
    decimal? ImdbRating,
    decimal LocalRatingAvg,
    int LocalRatingCount,
    int ViewCount,
    List<string> Genres,
    List<string> Countries,
    bool HasLocalVideo,
    bool IsFeatured,
    string? MyStatus = null);

public sealed record CreditDto(
    int PersonId,
    int? TmdbPersonId,
    string NameRu,
    string? NameEn,
    string? PhotoUrl,
    string Profession,
    string? Character);

public sealed record EpisodeDto(
    int Id,
    int EpisodeNumber,
    string Name,
    string? Overview,
    string? AirDate,
    int? RuntimeMinutes,
    decimal? Rating,
    string? StillUrl,
    string? CustomVideoUrl,
    string? CustomHlsUrl,
    string VideoTranscodeStatus);

public sealed record SeasonDto(
    int Id,
    int SeasonNumber,
    string Name,
    string? Overview,
    string? AirDate,
    string? PosterUrl,
    int EpisodeCount,
    List<EpisodeDto> Episodes);

public sealed record PlaybackProgressDto(
    int? EpisodeId,
    int? SeasonNumber,
    int? EpisodeNumber,
    int PositionSeconds,
    int DurationSeconds,
    DateTimeOffset UpdatedAt);

public sealed record TitleDetailDto(
    int Id,
    int? TmdbId,
    long? KinopoiskId,
    string? ImdbId,
    string Kind,
    string Source,
    bool ManualOverride,
    string TitleRu,
    string? TitleOriginal,
    string? Tagline,
    string? ShortDescription,
    string Description,
    int? ReleaseYear,
    string? ReleaseDate,
    int? RuntimeMinutes,
    string? AgeRating,
    string? Status,
    string? PosterUrl,
    string? BackdropUrl,
    string? LogoUrl,
    string? TrailerYoutubeId,
    string? CustomVideoUrl,
    string? CustomHlsUrl,
    string VideoTranscodeStatus,
    string? ExternalPlayerUrl,
    decimal? KinopoiskRating,
    int? KinopoiskVotes,
    decimal? ImdbRating,
    int? ImdbVotes,
    decimal? TmdbRating,
    decimal LocalRatingAvg,
    int LocalRatingCount,
    int ViewCount,
    bool IsPublished,
    bool IsFeatured,
    List<string> Genres,
    List<string> Countries,
    List<string> Voiceovers,
    List<CreditDto> Credits,
    List<SeasonDto> Seasons,
    string? MyStatus,
    int? MyRating,
    PlaybackProgressDto? MyProgress = null);

public sealed record PagedResponse<T>(
    List<T> Items,
    int Total,
    int Page,
    int PageSize,
    bool HasMore = false);

public sealed record SuggestResponseItem(
    int? LocalId,
    int TmdbId,
    string Kind,
    string TitleRu,
    string? TitleOriginal,
    int? Year,
    string? PosterUrl,
    decimal? Rating);

public sealed record LiveSearchResponse(
    List<TitleSummaryDto> Local,
    List<TitleSummaryDto> KinoApi,
    bool KinoApiConfigured);

public sealed record PersonDetailDto(
    int Id,
    int? TmdbPersonId,
    string NameRu,
    string? NameEn,
    string? PhotoUrl,
    string? BirthDate,
    string? Bio,
    List<TitleSummaryDto> Filmography);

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

public sealed record ArticleSummaryDto(
    int Id,
    string Slug,
    string Title,
    string Summary,
    string Category,
    string? CoverUrl,
    string AuthorName,
    DateTimeOffset PublishedAt,
    List<TitleSummaryDto> LinkedTitles);

public sealed record ArticleDetailDto(
    int Id,
    string Slug,
    string Title,
    string Summary,
    string ContentHtml,
    string Category,
    string? CoverUrl,
    string AuthorName,
    bool IsPublished,
    DateTimeOffset PublishedAt,
    List<TitleSummaryDto> LinkedTitles);

public sealed record SelectionParticipantDto(
    int Id,
    int? UserId,
    string DisplayName,
    List<string> PreferredGenres,
    List<string> ExcludedGenres,
    bool IncludeWatchHistory);

public sealed record SelectionRoomDto(
    int Id,
    string Code,
    string Name,
    string? Mood,
    string? Kind,
    int? MaxRuntimeMinutes,
    decimal? MinRating,
    bool ExcludeWatched,
    DateTimeOffset CreatedAt,
    List<SelectionParticipantDto> Participants);
