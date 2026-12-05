namespace OnlineCinema.Domain.Contracts;

public sealed record SubmitGameScoreRequest(
    string GameKey,
    string Mode,
    string? PlayerName,
    int Score,
    int CoinsCollected = 0,
    string? RoomCode = null);

public sealed record LeaderboardEntryDto(
    int Rank,
    int? UserId,
    string PlayerName,
    int BestScore,
    int GamesPlayed,
    int TotalCoins,
    string Mode,
    DateTimeOffset AchievedAt);

public sealed record GameLeaderboardResponse(
    string GameKey,
    List<LeaderboardEntryDto> Entries,
    LeaderboardEntryDto? CurrentUserEntry,
    int TotalPlayers,
    int TotalRuns);

public sealed record GameScoreResultDto(
    int Id,
    int Score,
    int PersonalBest,
    bool IsNewRecord,
    int? Rank);
