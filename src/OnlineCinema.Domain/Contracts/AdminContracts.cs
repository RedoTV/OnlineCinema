namespace OnlineCinema.Domain.Contracts;

public sealed record UpsertManualTitleRequest(
    string Kind,
    string TitleRu,
    string? TitleOriginal,
    string? Tagline,
    string? ShortDescription,
    string Description,
    int? ReleaseYear,
    int? RuntimeMinutes,
    string? AgeRating,
    string? PosterUrl,
    string? BackdropUrl,
    string? TrailerYoutubeId,
    string? ExternalPlayerUrl,
    decimal? KinopoiskRating,
    decimal? ImdbRating,
    List<string> Genres,
    List<string> Countries,
    bool IsPublished,
    bool IsFeatured);

public sealed record CreateSeasonRequest(int SeasonNumber, string Name, string? Overview, string? AirDate);
public sealed record CreateEpisodeRequest(int EpisodeNumber, string Name, string? Overview, string? AirDate, int? RuntimeMinutes);
public sealed record ImportCollectionRequest(string CollectionSlug, int Count, bool ImportEpisodes);
public sealed record BulkSyncRequest(string Kind, int Pages);
public sealed record UpsertPersonRequest(string NameRu, string? NameEn, string? PhotoUrl, string? BirthDate, string? Bio);
public sealed record ImportKinoTitleRequest(string Source, string ExternalId, string? Kind, bool ImportEpisodes = true, bool ForceRefresh = false);
public sealed record SetCommentVisibilityRequest(bool IsHidden);
public sealed record UpdateUserRoleRequest(string Role);
public sealed record CreateGenreRequest(string Name);
public sealed record BatchEpisodesRequest(int Count);
public sealed record UpdateAiSettingsRequest(bool Enabled, string PrimaryModel, string? FallbackModel);
public sealed record TestAiModelRequest(string? Model);
