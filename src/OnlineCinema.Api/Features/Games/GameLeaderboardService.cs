using Microsoft.EntityFrameworkCore;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Api.Features.Games;

public sealed class GameLeaderboardService(CinemaDbContext db)
{
    public async Task<GameScoreResultDto> SubmitScoreAsync(
        int? userId,
        SubmitGameScoreRequest req,
        CancellationToken ct)
    {
        var gameKey = NormalizeGameKey(req.GameKey);
        var mode = req.Mode?.Trim().Equals("coop", StringComparison.OrdinalIgnoreCase) == true ? "coop" : "solo";

        if (req.Score is < 0 or > 5000)
            throw new ArgumentException("Счёт должен быть в диапазоне от 0 до 5000.");
        if (req.CoinsCollected is < 0 or > 1000)
            throw new ArgumentException("Некорректное количество бонусных билетов.");

        string playerName;
        if (userId.HasValue)
        {
            var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == userId.Value, ct);
            playerName = user?.DisplayName ?? req.PlayerName?.Trim() ?? "Зритель";
        }
        else
        {
            playerName = string.IsNullOrWhiteSpace(req.PlayerName) ? "Гость" : req.PlayerName.Trim();
        }

        if (playerName.Length > 80)
            playerName = playerName[..80];

        var entity = new GameScore
        {
            GameKey = gameKey,
            Mode = mode,
            UserId = userId,
            PlayerName = playerName,
            Score = req.Score,
            CoinsCollected = req.CoinsCollected,
            RoomCode = string.IsNullOrWhiteSpace(req.RoomCode) ? null : req.RoomCode.Trim().ToLowerInvariant(),
            PlayedAt = DateTimeOffset.UtcNow
        };

        db.GameScores.Add(entity);
        await db.SaveChangesAsync(ct);

        var board = await GetLeaderboardAsync(gameKey, null, 100, userId, playerName, ct);
        var me = board.CurrentUserEntry ?? board.Entries.FirstOrDefault(e =>
            (userId.HasValue && e.UserId == userId.Value) ||
            string.Equals(e.PlayerName, playerName, StringComparison.OrdinalIgnoreCase));

        var personalBest = Math.Max(req.Score, me?.BestScore ?? req.Score);
        var isNewRecord = me is not null && req.Score > 0 && req.Score >= me.BestScore;

        return new GameScoreResultDto(entity.Id, entity.Score, personalBest, isNewRecord, me?.Rank);
    }

    public async Task<GameLeaderboardResponse> GetLeaderboardAsync(
        string? game,
        string? mode,
        int limit,
        int? currentUserId,
        string? playerNameHint,
        CancellationToken ct)
    {
        var gameKey = string.IsNullOrWhiteSpace(game) ? "flappy" : NormalizeGameKey(game);
        limit = Math.Clamp(limit, 1, 100);

        var query = db.GameScores.AsNoTracking().Where(g => g.GameKey == gameKey);
        if (mode?.Equals("solo", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(g => g.Mode == "solo");
        else if (mode?.Equals("coop", StringComparison.OrdinalIgnoreCase) == true)
            query = query.Where(g => g.Mode == "coop");

        var rows = await query.ToListAsync(ct);

        var grouped = rows
            .GroupBy(r => r.UserId.HasValue ? $"u:{r.UserId.Value}" : $"p:{r.PlayerName.Trim().ToLowerInvariant()}")
            .Select(g =>
            {
                var best = g.OrderByDescending(x => x.Score).ThenByDescending(x => x.PlayedAt).First();
                return new
                {
                    best.UserId,
                    best.PlayerName,
                    BestScore = best.Score,
                    GamesPlayed = g.Count(),
                    TotalCoins = g.Sum(x => x.CoinsCollected),
                    best.Mode,
                    AchievedAt = best.PlayedAt
                };
            })
            .OrderByDescending(x => x.BestScore)
            .ThenByDescending(x => x.TotalCoins)
            .ThenBy(x => x.AchievedAt)
            .ToList();

        var allRanked = grouped
            .Select((x, idx) => new LeaderboardEntryDto(
                idx + 1,
                x.UserId,
                x.PlayerName,
                x.BestScore,
                x.GamesPlayed,
                x.TotalCoins,
                x.Mode,
                x.AchievedAt))
            .ToList();

        LeaderboardEntryDto? currentUserEntry = null;
        if (currentUserId.HasValue)
            currentUserEntry = allRanked.FirstOrDefault(e => e.UserId == currentUserId.Value);
        else if (!string.IsNullOrWhiteSpace(playerNameHint))
            currentUserEntry = allRanked.FirstOrDefault(e =>
                string.Equals(e.PlayerName, playerNameHint.Trim(), StringComparison.OrdinalIgnoreCase));

        return new GameLeaderboardResponse(
            gameKey,
            allRanked.Take(limit).ToList(),
            currentUserEntry,
            allRanked.Count,
            rows.Count);
    }

    private static string NormalizeGameKey(string? raw) => raw?.Trim().ToLowerInvariant() switch
    {
        "flappy" or "blitz" => raw.Trim().ToLowerInvariant(),
        _ => throw new ArgumentException("Неизвестный ключ игры (допустимо: flappy, blitz).")
    };
}
