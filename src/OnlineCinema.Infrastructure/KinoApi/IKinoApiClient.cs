using System.Text.Json.Nodes;
using OnlineCinema.Domain.Enums;

namespace OnlineCinema.Infrastructure.KinoApi;

public interface IKinoApiClient
{
    bool IsConfigured { get; }
    KinoClientMetrics GetMetrics();
    Task<KinoPagedResult<KinoTitleCard>> SearchTitlesAsync(string query, TitleKind? kind, int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> BrowseTitlesAsync(TitleKind? kind, string? genre, string? country, int? yearFrom, int? yearTo, decimal? minRating, int? minVotes, string? sort, int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> GetCollectionAsync(string slug, int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> GetAnimeAsync(int page, int limit, CancellationToken ct);
    Task<KinoPagedResult<KinoTitleCard>> GetCalendarAsync(string? from, string? to, TitleKind? kind, int limit, CancellationToken ct);
    Task<List<KinoSuggestItem>> GetSuggestAsync(string query, TitleKind? kind, int limit, CancellationToken ct);
    Task<List<KinoTitleCard>> GetSimilarAsync(TitleKind kind, int tmdbId, int limit, CancellationToken ct);
    Task<List<KinoTitleCard>> GetRecommendationsAsync(TitleKind kind, int tmdbId, int limit, CancellationToken ct);
    Task<List<KinoTitleCard>> GetBatchTitlesAsync(IReadOnlyList<KinoBatchLookupItem> items, CancellationToken ct);
    Task<KinoChangesPage> GetChangesAsync(string? cursor, int limit, CancellationToken ct);
    Task<KinoSkipMarkers?> GetSkipMarkersAsync(string source, string externalId, TitleKind kind, int? season, int? episode, CancellationToken ct);
    Task<JsonNode?> GetKinoStatsAsync(CancellationToken ct);
    Task<KinoTitleCard?> GetTitleByExternalIdAsync(string source, string externalId, TitleKind? kind, CancellationToken ct);
    Task<List<KinoCreditItem>> GetTitleCreditsAsync(string source, string externalId, TitleKind? kind, CancellationToken ct);
    Task<List<KinoSeasonItem>> GetSeasonsAsync(string source, string externalId, CancellationToken ct);
    Task<List<KinoEpisodeItem>> GetSeasonEpisodesAsync(string source, string externalId, int seasonNumber, CancellationToken ct);
    Task<KinoPersonItem?> GetPersonAsync(int tmdbPersonId, CancellationToken ct);
    Task<List<KinoTitleCard>> GetPersonFilmographyAsync(int tmdbPersonId, int limit, CancellationToken ct);
    Task<KinoFiltersData> GetFiltersAsync(CancellationToken ct);
}
