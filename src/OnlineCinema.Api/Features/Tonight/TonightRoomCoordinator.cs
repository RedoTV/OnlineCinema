using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Hubs;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Api.Features.Tonight;

public sealed class TonightRoomCoordinator(
    IServiceScopeFactory scopeFactory,
    IHubContext<TonightRoomHub> hubContext,
    ILogger<TonightRoomCoordinator> logger)
{
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    private readonly ConcurrentDictionary<string, Task<List<TonightCandidateDto>>> _inFlight =
        new(StringComparer.OrdinalIgnoreCase);

    private readonly ConcurrentDictionary<string, ConcurrentDictionary<string, TrackedConnection>> _presence =
        new(StringComparer.OrdinalIgnoreCase);

    private sealed record TrackedConnection(string PlayerId, string PlayerName, string Color, int BestRunScore);

    public async Task<List<TonightCandidateDto>> RunOrJoinSelectionAsync(
        string code,
        RoomRecommendRequest request,
        CancellationToken ct)
    {
        var normalizedCode = code.Trim().ToLowerInvariant();
        Task<List<TonightCandidateDto>> task;

        lock (_inFlight)
        {
            if (!_inFlight.TryGetValue(normalizedCode, out var existing) || existing.IsCompleted)
            {
                existing = ExecuteSharedSelectionAsync(normalizedCode, request);
                _inFlight[normalizedCode] = existing;
            }
            task = existing;
        }

        return await task.WaitAsync(ct);
    }

    public static RoomSelectionStateDto BuildSelectionState(SelectionRoom room)
    {
        List<TonightCandidateDto> results = [];
        if (!string.IsNullOrWhiteSpace(room.SelectionResultsJson))
        {
            try
            {
                results = JsonSerializer.Deserialize<List<TonightCandidateDto>>(room.SelectionResultsJson, JsonOpts) ?? [];
            }
            catch
            {
                results = [];
            }
        }

        return new RoomSelectionStateDto(
            string.IsNullOrWhiteSpace(room.SelectionStatus) ? "idle" : room.SelectionStatus,
            room.SelectionStartedBy,
            room.SelectionStartedAt,
            room.SelectionGenreMatchMode,
            room.SelectionPrompt,
            room.GameSeed,
            results);
    }

    public IReadOnlyList<RoomPlayerPresenceDto> UpsertPresence(
        string code,
        string connectionId,
        string playerId,
        string playerName,
        string color)
    {
        var roomMap = _presence.GetOrAdd(code, _ => new ConcurrentDictionary<string, TrackedConnection>());
        var prevBest = roomMap.Values
            .Where(v => v.PlayerId == playerId)
            .Select(v => v.BestRunScore)
            .DefaultIfEmpty(0)
            .Max();

        var cleanName = string.IsNullOrWhiteSpace(playerName) ? "Гость" : playerName.Trim();
        var cleanColor = string.IsNullOrWhiteSpace(color) ? "#C83E2B" : color.Trim();
        roomMap[connectionId] = new TrackedConnection(playerId, cleanName, cleanColor, prevBest);
        return SnapshotPresence(roomMap);
    }

    public IReadOnlyList<RoomPlayerPresenceDto> RemovePresence(string code, string connectionId)
    {
        if (!_presence.TryGetValue(code, out var roomMap))
            return [];

        roomMap.TryRemove(connectionId, out _);
        return SnapshotPresence(roomMap);
    }

    public IReadOnlyList<RoomPlayerPresenceDto> RecordPresenceBest(string code, string playerId, int score)
    {
        if (!_presence.TryGetValue(code, out var roomMap))
            return [];

        foreach (var kv in roomMap)
        {
            if (kv.Value.PlayerId == playerId && score > kv.Value.BestRunScore)
                roomMap[kv.Key] = kv.Value with { BestRunScore = score };
        }

        return SnapshotPresence(roomMap);
    }

    public List<(string Code, IReadOnlyList<RoomPlayerPresenceDto> Players)> RemoveConnectionFromAllRooms(string connectionId)
    {
        var updates = new List<(string Code, IReadOnlyList<RoomPlayerPresenceDto> Players)>();
        foreach (var (code, roomMap) in _presence)
        {
            if (roomMap.TryRemove(connectionId, out _))
                updates.Add((code, SnapshotPresence(roomMap)));
        }
        return updates;
    }

    private async Task<List<TonightCandidateDto>> ExecuteSharedSelectionAsync(string normalizedCode, RoomRecommendRequest request)
    {
        try
        {
            var mode = string.IsNullOrWhiteSpace(request.GenreMatchMode) ? "all" : request.GenreMatchMode.Trim().ToLowerInvariant();
            var prompt = string.IsNullOrWhiteSpace(request.Prompt) ? null : request.Prompt.Trim();
            var startedBy = string.IsNullOrWhiteSpace(request.InitiatedBy) ? "Участник" : request.InitiatedBy.Trim();
            var startedAt = DateTimeOffset.UtcNow;
            int seed;

            using (var scope = scopeFactory.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
                var room = await db.SelectionRooms.SingleOrDefaultAsync(r => r.Code == normalizedCode, CancellationToken.None)
                    ?? throw new KeyNotFoundException("Комната не найдена.");

                seed = room.GameSeed > 0 ? room.GameSeed : Random.Shared.Next(1000, 999999);
                room.SelectionStatus = "selecting";
                room.SelectionStartedBy = startedBy;
                room.SelectionStartedAt = startedAt;
                room.SelectionGenreMatchMode = mode;
                room.SelectionPrompt = prompt;
                room.SelectionResultsJson = null;
                room.GameSeed = seed;
                await db.SaveChangesAsync(CancellationToken.None);
            }

            await BroadcastSelectionStateAsync(
                normalizedCode,
                new RoomSelectionStateDto("selecting", startedBy, startedAt, mode, prompt, seed, []));

            List<TonightCandidateDto> results;
            using (var scope = scopeFactory.CreateScope())
            {
                var tonight = scope.ServiceProvider.GetRequiredService<TonightService>();
                results = await tonight.RecommendForRoomAsync(normalizedCode, mode, prompt, request.UseAi, CancellationToken.None);
            }

            using (var scope = scopeFactory.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
                var room = await db.SelectionRooms.SingleOrDefaultAsync(r => r.Code == normalizedCode, CancellationToken.None);
                if (room is not null)
                {
                    room.SelectionStatus = "ready";
                    room.SelectionResultsJson = JsonSerializer.Serialize(results, JsonOpts);
                    await db.SaveChangesAsync(CancellationToken.None);
                }
            }

            await BroadcastSelectionStateAsync(
                normalizedCode,
                new RoomSelectionStateDto("ready", startedBy, startedAt, mode, prompt, seed, results));

            return results;
        }
        catch (Exception ex) when (ex is not KeyNotFoundException)
        {
            logger.LogError(ex, "Room {Code} synchronized selection failed", normalizedCode);
            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
                var room = await db.SelectionRooms.SingleOrDefaultAsync(r => r.Code == normalizedCode, CancellationToken.None);
                if (room is not null)
                {
                    room.SelectionStatus = "idle";
                    await db.SaveChangesAsync(CancellationToken.None);
                }
            }
            catch
            {
                // Ignore cleanup failure
            }

            await BroadcastSelectionStateAsync(
                normalizedCode,
                new RoomSelectionStateDto("idle", null, null, request.GenreMatchMode, null, 0, []));
            throw;
        }
        finally
        {
            lock (_inFlight)
            {
                _inFlight.TryRemove(normalizedCode, out _);
            }
        }
    }

    private Task BroadcastSelectionStateAsync(string normalizedCode, RoomSelectionStateDto state) =>
        hubContext.Clients.Group(TonightRoomHub.GroupName(normalizedCode)).SendAsync("SelectionStateUpdated", state);

    private static List<RoomPlayerPresenceDto> SnapshotPresence(ConcurrentDictionary<string, TrackedConnection> roomMap) =>
        roomMap.Values
            .GroupBy(v => v.PlayerId)
            .Select(g => g.OrderByDescending(x => x.BestRunScore).First())
            .Select(v => new RoomPlayerPresenceDto(v.PlayerId, v.PlayerName, v.Color, v.BestRunScore))
            .OrderByDescending(x => x.BestRunScore)
            .ThenBy(x => x.PlayerName, StringComparer.OrdinalIgnoreCase)
            .ToList();
}
