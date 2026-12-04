using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Infrastructure.KinoApi;

public sealed record KinoTitleCard(
    int? TmdbId,
    long? KinopoiskId,
    string? ImdbId,
    TitleKind Kind,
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
    decimal? KinopoiskRating,
    int? KinopoiskVotes,
    decimal? ImdbRating,
    int? ImdbVotes,
    decimal? TmdbRating,
    List<string> Genres,
    List<string> Countries,
    List<string> Voiceovers)
{
    public (string Source, string ExternalId)? BestLookup()
    {
        if (TmdbId.HasValue) return ("tmdb", TmdbId.Value.ToString());
        if (KinopoiskId.HasValue) return ("kinopoisk", KinopoiskId.Value.ToString());
        if (!string.IsNullOrWhiteSpace(ImdbId)) return ("imdb", ImdbId);
        return null;
    }
}

public sealed record KinoCreditItem(
    int? TmdbPersonId,
    string NameRu,
    string? NameEn,
    string? PhotoUrl,
    string? BirthDate,
    string Profession,
    string? Character,
    int OrderIndex);

public sealed record KinoSeasonItem(
    int SeasonNumber,
    string Name,
    string? Overview,
    string? AirDate,
    string? PosterUrl,
    int EpisodeCount);

public sealed record KinoEpisodeItem(
    int EpisodeNumber,
    string Name,
    string? Overview,
    string? AirDate,
    int? RuntimeMinutes,
    decimal? Rating,
    string? StillUrl);

public sealed record KinoPersonItem(
    int TmdbPersonId,
    string NameRu,
    string? NameEn,
    string? PhotoUrl,
    string? BirthDate);

public sealed record KinoFilterCount(string Name, int Titles);
public sealed record KinoYearCount(int Year, int Titles);

public sealed record KinoFiltersData(
    List<KinoFilterCount> Genres,
    List<KinoFilterCount> Countries,
    List<KinoYearCount> Years);

public sealed record KinoPagedResult<T>(
    List<T> Items,
    int Total,
    int Page,
    int Limit,
    bool HasNext = false);

public sealed record KinoSuggestItem(
    int TmdbId,
    TitleKind Kind,
    string TitleRu,
    string? TitleOriginal,
    int? Year,
    string? PosterUrl,
    decimal? Rating);

public sealed record KinoBatchLookupItem(string Source, string Id, TitleKind? Kind = null);

public sealed record KinoChangeItem(
    int? TmdbId,
    long? KinopoiskId,
    TitleKind Kind,
    DateTimeOffset? UpdatedAt);

public sealed record KinoChangesPage(
    List<KinoChangeItem> Items,
    bool HasMore,
    string? NextCursor);

public sealed record KinoSkipMarkers(
    double? IntroStart,
    double? IntroEnd,
    double? RecapStart,
    double? RecapEnd,
    double? CreditsStart,
    double? CreditsEnd);

public sealed record KinoClientMetrics(
    bool Configured,
    long CacheHitsL1,
    long CacheHitsL2,
    long UpstreamRequests,
    long CoalescedHits,
    long RateLimit429Count);
