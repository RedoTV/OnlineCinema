using Microsoft.AspNetCore.SignalR;
using OnlineCinema.Api.Features.Tonight;

namespace OnlineCinema.Api.Hubs;

public sealed record FlappyTelemetryDto(
    string PlayerId,
    string PlayerName,
    string Color,
    double Y,
    double VelocityY,
    double DistanceX,
    int Score,
    int Coins,
    bool Alive,
    bool HasShield,
    bool SlowMoActive);

public sealed record RoomPlayerPresenceDto(
    string PlayerId,
    string PlayerName,
    string Color,
    int BestRunScore);

public sealed class TonightRoomHub(TonightRoomCoordinator coordinator) : Hub
{
    public static string GroupName(string code) => $"room:{code.Trim().ToLowerInvariant()}";

    public async Task JoinRoom(string code, string playerId, string playerName, string color)
    {
        var normalizedCode = code.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(normalizedCode))
            return;

        await Groups.AddToGroupAsync(Context.ConnectionId, GroupName(normalizedCode));
        var players = coordinator.UpsertPresence(normalizedCode, Context.ConnectionId, playerId, playerName, color);
        await Clients.Group(GroupName(normalizedCode)).SendAsync("PresenceUpdated", players);
    }

    public async Task LeaveRoom(string code)
    {
        var normalizedCode = code.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(normalizedCode))
            return;

        await Groups.RemoveFromGroupAsync(Context.ConnectionId, GroupName(normalizedCode));
        var players = coordinator.RemovePresence(normalizedCode, Context.ConnectionId);
        await Clients.Group(GroupName(normalizedCode)).SendAsync("PresenceUpdated", players);
    }

    public Task UpdateFlappyState(string code, FlappyTelemetryDto state)
    {
        var normalizedCode = code.Trim().ToLowerInvariant();
        return string.IsNullOrEmpty(normalizedCode)
            ? Task.CompletedTask
            : Clients.OthersInGroup(GroupName(normalizedCode)).SendAsync("RivalFlappyState", state);
    }

    public async Task FinishFlappyRun(string code, string playerId, string playerName, int score)
    {
        var normalizedCode = code.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(normalizedCode))
            return;

        var players = coordinator.RecordPresenceBest(normalizedCode, playerId, score);
        var group = GroupName(normalizedCode);
        await Clients.Group(group).SendAsync("PresenceUpdated", players);
        await Clients.OthersInGroup(group).SendAsync("RivalFinishedRun", new { playerId, playerName, score });
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        foreach (var (code, players) in coordinator.RemoveConnectionFromAllRooms(Context.ConnectionId))
            await Clients.Group(GroupName(code)).SendAsync("PresenceUpdated", players);

        await base.OnDisconnectedAsync(exception);
    }
}
