namespace OnlineCinema.Domain.Entities;

public sealed class GameScore
{
    public int Id { get; set; }
    public string GameKey { get; set; } = "flappy";
    public string Mode { get; set; } = "solo";
    public int? UserId { get; set; }
    public User? User { get; set; }
    public string PlayerName { get; set; } = "Гость";
    public int Score { get; set; }
    public int CoinsCollected { get; set; }
    public string? RoomCode { get; set; }
    public DateTimeOffset PlayedAt { get; set; } = DateTimeOffset.UtcNow;
}
