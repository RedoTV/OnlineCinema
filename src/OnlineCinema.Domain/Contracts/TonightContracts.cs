namespace OnlineCinema.Domain.Contracts;

public sealed record SelectionParticipantDto(
    int Id,
    int? UserId,
    string DisplayName,
    List<string> PreferredGenres,
    List<string> ExcludedGenres,
    bool IncludeWatchHistory);

public sealed record RoomRecommendRequest(
    string? GenreMatchMode = "all",
    string? Prompt = null,
    bool UseAi = true,
    string? InitiatedBy = null);

public sealed record RoomSelectionStateDto(
    string Status,
    string? StartedBy,
    DateTimeOffset? StartedAt,
    string? GenreMatchMode,
    string? Prompt,
    int GameSeed,
    List<TonightCandidateDto> Results);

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
    List<SelectionParticipantDto> Participants,
    RoomSelectionStateDto? SelectionState = null);

public sealed record TonightParticipant(
    string Name,
    List<string> PreferredGenres,
    List<string> ExcludedGenres);

public sealed record TonightRequest(
    string? Mood,
    string? Kind,
    int? MaxRuntimeMinutes,
    int? YearFrom,
    int? YearTo,
    decimal? MinRating,
    bool ExcludeWatched,
    List<TonightParticipant> Participants,
    string? GenreMatchMode = "all",
    string? Prompt = null,
    bool UseAi = true);

public sealed record CreateRoomRequest(
    string Name,
    string? Mood,
    string? Kind,
    int? MaxRuntimeMinutes,
    decimal? MinRating,
    bool ExcludeWatched);

public sealed record JoinRoomParticipantRequest(
    string DisplayName,
    List<string> PreferredGenres,
    List<string> ExcludedGenres,
    bool IncludeWatchHistory);

public sealed record TonightCandidateDto(
    TitleSummaryDto Title,
    int MatchScore,
    List<string> Reasons,
    List<string>? MatchedGenres = null,
    List<string>? MissingGenres = null,
    bool IsExactMatch = true,
    string? AiPitch = null,
    bool UsedAi = false);

public sealed record AiCuratedPick(int TitleId, string Pitch, int ScoreAdjustment);

public sealed record AiRuntimeSettings(
    bool Configured,
    bool Enabled,
    string PrimaryModel,
    string FallbackModel,
    string? BaseUrlHost,
    DateTimeOffset? UpdatedAt);

public sealed record AiModelOption(string Id, string? OwnedBy, bool Recommended);

public sealed record AiTestResult(bool Success, string Model, long LatencyMs, string Message);

public sealed record AiPromptRecommendation(string TitleRu, string? TitleOriginal, string Pitch, bool Exact);

public sealed record AiPromptAnalysis(
    List<AiPromptRecommendation> Recommendations,
    List<string> Keywords,
    List<string> Genres,
    string? Kind);
