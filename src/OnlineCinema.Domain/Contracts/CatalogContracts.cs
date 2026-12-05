namespace OnlineCinema.Domain.Contracts;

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

public sealed record MaterializeTitleRequest(
    string Source,
    string ExternalId,
    string? Kind);
