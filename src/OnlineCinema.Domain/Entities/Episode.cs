using OnlineCinema.Domain.Enums;

namespace OnlineCinema.Domain.Entities;

public sealed class Episode
{
    public int Id { get; set; }
    public int SeasonId { get; set; }
    public Season Season { get; set; } = null!;

    public int EpisodeNumber { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Overview { get; set; }
    public string? AirDate { get; set; }
    public int? RuntimeMinutes { get; set; }
    public decimal? Rating { get; set; }
    public string? StillUrl { get; set; }

    public string? CustomVideoPath { get; set; }
    public string? CustomHlsPlaylistPath { get; set; }
    public VideoTranscodeStatus VideoTranscodeStatus { get; set; } = VideoTranscodeStatus.None;
    public int? IntroStartSec { get; set; }
    public int? IntroEndSec { get; set; }
}
