using OnlineCinema.Domain.Enums;

namespace OnlineCinema.Domain.Entities;

public sealed class Title
{
    public int Id { get; set; }
    public TitleKind Kind { get; set; } = TitleKind.Movie;
    public TitleSource Source { get; set; } = TitleSource.Manual;
    public bool ManualOverride { get; set; }

    public int? TmdbId { get; set; }
    public long? KinopoiskId { get; set; }
    public string? ImdbId { get; set; }

    public string TitleRu { get; set; } = string.Empty;
    public string? TitleOriginal { get; set; }
    public string? Tagline { get; set; }
    public string? ShortDescription { get; set; }
    public string Description { get; set; } = string.Empty;

    public int? ReleaseYear { get; set; }
    public string? ReleaseDate { get; set; }
    public int? RuntimeMinutes { get; set; }
    public string? AgeRating { get; set; }
    public string? Status { get; set; }

    public string? PosterUrl { get; set; }
    public string? BackdropUrl { get; set; }
    public string? LogoUrl { get; set; }
    public string? TrailerYoutubeId { get; set; }

    public string? CustomVideoPath { get; set; }
    public string? CustomHlsPlaylistPath { get; set; }
    public VideoTranscodeStatus VideoTranscodeStatus { get; set; } = VideoTranscodeStatus.None;
    public string? ExternalPlayerUrl { get; set; }

    public decimal? KinopoiskRating { get; set; }
    public int? KinopoiskVotes { get; set; }
    public decimal? ImdbRating { get; set; }
    public int? ImdbVotes { get; set; }
    public decimal? TmdbRating { get; set; }

    public decimal LocalRatingAvg { get; set; }
    public int LocalRatingCount { get; set; }
    public int ViewCount { get; set; }

    public List<string> Countries { get; set; } = [];
    public List<string> Voiceovers { get; set; } = [];

    public bool IsPublished { get; set; } = true;
    public bool IsFeatured { get; set; }
    public bool DetailsLoaded { get; set; }
    public DateTimeOffset? LastSyncedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<TitleGenre> TitleGenres { get; set; } = [];
    public ICollection<TitleCredit> Credits { get; set; } = [];
    public ICollection<Season> Seasons { get; set; } = [];
    public ICollection<UserLibraryEntry> LibraryEntries { get; set; } = [];
    public ICollection<UserRating> UserRatings { get; set; } = [];
    public ICollection<Comment> Comments { get; set; } = [];
    public ICollection<PlaybackProgress> PlaybackProgresses { get; set; } = [];
    public ICollection<TitleViewEvent> ViewEvents { get; set; } = [];
}
