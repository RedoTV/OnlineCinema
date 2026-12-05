using OnlineCinema.Api.Mapping;
using OnlineCinema.Domain.Contracts;
using OnlineCinema.Domain.Entities;
using OnlineCinema.Domain.Enums;
using OnlineCinema.Infrastructure.KinoApi;
using Xunit;

namespace OnlineCinema.Api.Tests;

public sealed class CinemaMapperTests
{
    [Fact]
    public void ToAuthUser_MapsRoleStringAndFields()
    {
        var created = new DateTimeOffset(2026, 12, 1, 10, 0, 0, TimeSpan.Zero);
        var user = new User
        {
            Id = 42,
            Username = "curator",
            Email = "curator@rakurs.local",
            DisplayName = "Куратор",
            Role = UserRole.Moderator,
            CreatedAt = created
        };

        var dto = CinemaMapper.ToAuthUser(user);

        Assert.Equal(42, dto.Id);
        Assert.Equal("curator", dto.Username);
        Assert.Equal("curator@rakurs.local", dto.Email);
        Assert.Equal("Куратор", dto.DisplayName);
        Assert.Equal("Moderator", dto.Role);
        Assert.Equal(created, dto.CreatedAt);
    }

    [Fact]
    public void ToSummary_FromTitle_ProxiesUrlsPreservesOriginalAndOrdersGenres()
    {
        var title = new Title
        {
            Id = 7,
            Kind = TitleKind.Series,
            Source = TitleSource.Manual,
            TitleRu = "Начало",
            TitleOriginal = "Inception",
            PosterUrl = "https://image.tmdb.org/t/p/w342/p.jpg",
            BackdropUrl = "/api/media/files/backdrops/b.jpg",
            CustomHlsPlaylistPath = "/api/media/files/hls/7/master.m3u8",
            TitleGenres =
            [
                new TitleGenre { Genre = new Genre { Id = 1, Name = "триллер", Slug = "thriller" } },
                new TitleGenre { Genre = new Genre { Id = 2, Name = "боевик", Slug = "action" } }
            ]
        };

        var dto = CinemaMapper.ToSummary(title, "Watching");

        Assert.Equal(7, dto.LocalId);
        Assert.Equal("series", dto.Kind);
        Assert.Equal("manual", dto.Source);
        Assert.Equal("Inception", dto.TitleOriginal);
        Assert.Equal("/api/media/image?url=" + Uri.EscapeDataString("https://image.tmdb.org/t/p/w342/p.jpg"), dto.PosterUrl);
        Assert.Equal("/api/media/files/backdrops/b.jpg", dto.BackdropUrl);
        Assert.Equal(["боевик", "триллер"], dto.Genres);
        Assert.True(dto.HasLocalVideo);
        Assert.Equal("Watching", dto.MyStatus);
    }

    [Fact]
    public void ToSummary_FromKinoCard_SetsDefaultLocalFields()
    {
        var card = new KinoTitleCard(
            550, 361, "tt0137523", TitleKind.Movie, "Бойцовский клуб", "Fight Club",
            null, "Коротко", "Описание", 1999, "1999-10-15", 139, "18+", "Released",
            "https://image.tmdb.org/t/p/w342/a.jpg", null, null, null,
            8.7m, 1000, 8.8m, 2000, 8.4m, ["драма"], ["США"], []);

        var dto = CinemaMapper.ToSummary(card);

        Assert.Null(dto.LocalId);
        Assert.Equal("movie", dto.Kind);
        Assert.Equal("kinoapi", dto.Source);
        Assert.Equal(0m, dto.LocalRatingAvg);
        Assert.Equal(0, dto.LocalRatingCount);
        Assert.False(dto.HasLocalVideo);
        Assert.Null(dto.MyStatus);
        Assert.Equal("Fight Club", dto.TitleOriginal);
        Assert.Equal("/api/media/image?url=" + Uri.EscapeDataString("https://image.tmdb.org/t/p/w342/a.jpg"), dto.PosterUrl);
    }

    [Fact]
    public void ToDetail_OrdersCreditsSeasonsEpisodesAndMapsMediaUrls()
    {
        var title = new Title
        {
            Id = 99,
            Kind = TitleKind.Series,
            Source = TitleSource.KinoApi,
            TitleRu = "Тест",
            CustomVideoPath = "videos/99.mp4",
            CustomHlsPlaylistPath = "/api/media/files/hls/99/master.m3u8",
            Credits =
            [
                new TitleCredit { PersonId = 2, Profession = "actor", OrderIndex = 5, Person = new Person { Id = 2, NameRu = "Второй" } },
                new TitleCredit { PersonId = 1, Profession = "director", OrderIndex = 1, Person = new Person { Id = 1, NameRu = "Первый" } }
            ],
            Seasons =
            [
                new Season
                {
                    Id = 20,
                    SeasonNumber = 2,
                    Name = "Сезон 2",
                    Episodes =
                    [
                        new Episode { Id = 202, EpisodeNumber = 2, Name = "S2E2" },
                        new Episode { Id = 201, EpisodeNumber = 1, Name = "S2E1", CustomVideoPath = "videos/s2e1.mp4", CustomHlsPlaylistPath = "/api/media/files/hls/201/master.m3u8" }
                    ]
                },
                new Season { Id = 10, SeasonNumber = 1, Name = "Сезон 1" }
            ]
        };

        var dto = CinemaMapper.ToDetail(title, "Planned", 9);

        Assert.Equal("/api/media/files/videos/99.mp4", dto.CustomVideoUrl);
        Assert.Equal("/api/media/files/hls/99/master.m3u8", dto.CustomHlsUrl);
        Assert.Equal(["Первый", "Второй"], dto.Credits.Select(c => c.NameRu).ToList());
        Assert.Equal([1, 2], dto.Seasons.Select(s => s.SeasonNumber).ToList());
        Assert.Equal([1, 2], dto.Seasons[1].Episodes.Select(e => e.EpisodeNumber).ToList());
        Assert.Equal("/api/media/files/videos/s2e1.mp4", dto.Seasons[1].Episodes[0].CustomVideoUrl);
        Assert.Equal("/api/media/files/hls/201/master.m3u8", dto.Seasons[1].Episodes[0].CustomHlsUrl);
        Assert.Equal("Planned", dto.MyStatus);
        Assert.Equal(9, dto.MyRating);
    }

    [Fact]
    public void ToSelectionRoom_OrdersParticipantsByJoinedAtThenId()
    {
        var t0 = new DateTimeOffset(2026, 12, 1, 20, 0, 0, TimeSpan.Zero);
        var room = new SelectionRoom
        {
            Id = 1,
            Code = "abc123",
            Name = "Киновечер",
            Participants =
            [
                new SelectionRoomParticipant { Id = 30, DisplayName = "Третий", JoinedAt = t0.AddMinutes(1) },
                new SelectionRoomParticipant { Id = 20, DisplayName = "Второй", JoinedAt = t0 },
                new SelectionRoomParticipant { Id = 10, DisplayName = "Первый", JoinedAt = t0 }
            ]
        };

        var dto = CinemaMapper.ToSelectionRoom(room);

        Assert.Equal([10, 20, 30], dto.Participants.Select(p => p.Id).ToList());
        Assert.Equal(["Первый", "Второй", "Третий"], dto.Participants.Select(p => p.DisplayName).ToList());
    }
}
