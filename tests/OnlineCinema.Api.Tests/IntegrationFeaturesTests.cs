using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using OnlineCinema.Api.Features;
using OnlineCinema.Api.Infrastructure.KinoApi;
using OnlineCinema.Api.Infrastructure.Media;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;
using OnlineCinema.Api.Infrastructure.Security;
using Xunit;

namespace OnlineCinema.Api.Tests;

internal sealed class FakeKinoApiClient : IKinoApiClient
{
    public bool IsConfigured => true;

    public KinoTitleCard SampleMovie { get; set; } = new(
        550, 361, "tt0137523", TitleKind.Movie, "Бойцовский клуб", "Fight Club",
        "Слоган", "Коротко", "Описание фильма", 1999, "1999-10-15", 139, "18+", "Released",
        "https://image.tmdb.org/t/p/w342/a.jpg", "https://image.tmdb.org/t/p/original/b.jpg", null, "R1KrYM4Srn0",
        8.7m, 1000, 8.8m, 2000, 8.4m, ["драма", "триллер"], ["США"], []);

    public Task<KinoPagedResult<KinoTitleCard>> SearchTitlesAsync(string query, TitleKind? kind, int page, int limit, CancellationToken ct) =>
        Task.FromResult(new KinoPagedResult<KinoTitleCard>([SampleMovie], 1, 1, 20));

    public Task<KinoPagedResult<KinoTitleCard>> BrowseTitlesAsync(TitleKind? kind, string? genre, string? country, int? yearFrom, int? yearTo, decimal? minRating, string? sort, int page, int limit, CancellationToken ct) =>
        Task.FromResult(new KinoPagedResult<KinoTitleCard>([SampleMovie], 1, 1, 20));

    public Task<KinoPagedResult<KinoTitleCard>> GetCollectionAsync(string slug, int page, int limit, CancellationToken ct) =>
        Task.FromResult(new KinoPagedResult<KinoTitleCard>([SampleMovie], 1, 1, 20));

    public Task<KinoTitleCard?> GetTitleByExternalIdAsync(string source, string externalId, TitleKind? kind, CancellationToken ct) =>
        Task.FromResult<KinoTitleCard?>(SampleMovie);

    public Task<List<KinoCreditItem>> GetTitleCreditsAsync(string source, string externalId, TitleKind? kind, CancellationToken ct) =>
        Task.FromResult<List<KinoCreditItem>>([new KinoCreditItem(819, "Эдвард Нортон", "Edward Norton", null, null, "actor", "Рассказчик", 0)]);

    public Task<List<KinoSeasonItem>> GetSeasonsAsync(string source, string externalId, CancellationToken ct) =>
        Task.FromResult<List<KinoSeasonItem>>([]);

    public Task<List<KinoEpisodeItem>> GetSeasonEpisodesAsync(string source, string externalId, int seasonNumber, CancellationToken ct) =>
        Task.FromResult<List<KinoEpisodeItem>>([]);

    public Task<KinoPersonItem?> GetPersonAsync(int tmdbPersonId, CancellationToken ct) =>
        Task.FromResult<KinoPersonItem?>(null);

    public Task<List<KinoTitleCard>> GetPersonFilmographyAsync(int tmdbPersonId, int limit, CancellationToken ct) =>
        Task.FromResult<List<KinoTitleCard>>([]);

    public Task<KinoFiltersData> GetFiltersAsync(CancellationToken ct) =>
        Task.FromResult(new KinoFiltersData([], [], []));
}

public sealed class IntegrationFeaturesTests : IDisposable
{
    private readonly SqliteConnection _conn;
    private readonly CinemaDbContext _db;

    public IntegrationFeaturesTests()
    {
        _conn = new SqliteConnection("DataSource=:memory:");
        _conn.Open();
        var opts = new DbContextOptionsBuilder<CinemaDbContext>().UseSqlite(_conn).Options;
        _db = new CinemaDbContext(opts);
        _db.Database.EnsureCreated();
    }

    public void Dispose()
    {
        _db.Dispose();
        _conn.Dispose();
    }

    [Fact]
    public async Task MaterializeFromKino_IsIdempotent_AndRespectsManualOverride()
    {
        var kino = new FakeKinoApiClient();
        var catalog = new CatalogService(_db, kino, NullLogger<CatalogService>.Instance);

        var first = await catalog.MaterializeFromKinoAsync("tmdb", "550", TitleKind.Movie, true, false, null, CancellationToken.None);
        var second = await catalog.MaterializeFromKinoAsync("kinopoisk", "361", TitleKind.Movie, true, false, null, CancellationToken.None);

        Assert.Equal(first.Id, second.Id);
        Assert.Equal(1, await _db.Titles.CountAsync());
        Assert.Single(first.Credits);

        // Admin edits title -> sets ManualOverride = true
        var entity = await _db.Titles.SingleAsync(t => t.Id == first.Id);
        entity.TitleRu = "Авторское название";
        entity.ManualOverride = true;
        await _db.SaveChangesAsync();

        var refreshed = await catalog.MaterializeFromKinoAsync("tmdb", "550", TitleKind.Movie, true, forceRefresh: true, null, CancellationToken.None);
        Assert.Equal("Авторское название", refreshed.TitleRu);
    }

    [Fact]
    public async Task TonightRecommend_RespectsExcludedGenresAndWatchedHistory()
    {
        var user = new User { Username = "u1", Email = "u1@test.local", DisplayName = "User 1", PasswordHash = PasswordHasher.Hash("secret123") };
        _db.Users.Add(user);
        var gComedy = new Genre { Name = "комедия", Slug = "komediya" };
        var gHorror = new Genre { Name = "ужасы", Slug = "uzhasy" };
        _db.Genres.AddRange(gComedy, gHorror);
        await _db.SaveChangesAsync();

        var t1 = new Title { TitleRu = "Уютная комедия", Kind = TitleKind.Movie, Source = TitleSource.Manual, ReleaseYear = 2023, RuntimeMinutes = 95, KinopoiskRating = 7.9m };
        var t2 = new Title { TitleRu = "Страшный хоррор", Kind = TitleKind.Movie, Source = TitleSource.Manual, ReleaseYear = 2022, RuntimeMinutes = 100, KinopoiskRating = 8.4m };
        var t3 = new Title { TitleRu = "Уже смотрел", Kind = TitleKind.Movie, Source = TitleSource.Manual, ReleaseYear = 2021, RuntimeMinutes = 90, KinopoiskRating = 8.8m };
        _db.Titles.AddRange(t1, t2, t3);
        await _db.SaveChangesAsync();

        _db.TitleGenres.AddRange(
            new TitleGenre { TitleId = t1.Id, GenreId = gComedy.Id },
            new TitleGenre { TitleId = t2.Id, GenreId = gHorror.Id },
            new TitleGenre { TitleId = t3.Id, GenreId = gComedy.Id });
        _db.UserLibraryEntries.Add(new UserLibraryEntry { UserId = user.Id, TitleId = t3.Id, Status = LibraryStatus.Completed });
        await _db.SaveChangesAsync();

        var tonight = new TonightService(_db);
        var picks = await tonight.RecommendAsync(new TonightRequest(
            Mood: "cozy",
            Kind: "movie",
            MaxRuntimeMinutes: 120,
            YearFrom: 2020,
            YearTo: null,
            MinRating: 7.0m,
            ExcludeWatched: true,
            Participants: [new TonightParticipant("Анна", ["комедия"], ["ужасы"])]),
            user.Id,
            CancellationToken.None);

        Assert.Single(picks);
        Assert.Equal(t1.Id, picks[0].Title.LocalId);
        Assert.True(picks[0].MatchScore >= 70);
    }

    [Fact]
    public async Task LibraryRating_RecalculatesAverageAndCount()
    {
        var u1 = new User { Username = "a", Email = "a@t.ru", DisplayName = "A", PasswordHash = PasswordHasher.Hash("123456") };
        var u2 = new User { Username = "b", Email = "b@t.ru", DisplayName = "B", PasswordHash = PasswordHasher.Hash("123456") };
        var t = new Title { TitleRu = "Тест", Kind = TitleKind.Movie, Source = TitleSource.Manual };
        _db.Users.AddRange(u1, u2);
        _db.Titles.Add(t);
        await _db.SaveChangesAsync();

        var lib = new LibraryService(_db);
        await lib.SetRatingAsync(u1.Id, t.Id, 9, CancellationToken.None);
        var res = await lib.SetRatingAsync(u2.Id, t.Id, 7, CancellationToken.None);

        Assert.Equal(8m, res.Avg);
        Assert.Equal(2, res.Count);
    }

    [Fact]
    public void SecurityChecks_RejectSsrfAndTraversal()
    {
        Assert.True(ImageProxyService.IsAllowedImageUrl("https://image.tmdb.org/t/p/w342/abc.jpg", out _));
        Assert.True(ImageProxyService.IsAllowedImageUrl("https://kinopoiskapiunofficial.tech/images/posters/kp/326.jpg", out _));
        Assert.False(ImageProxyService.IsAllowedImageUrl("http://image.tmdb.org/t/p/w342/abc.jpg", out _));
        Assert.False(ImageProxyService.IsAllowedImageUrl("https://127.0.0.1:8080/secret.png", out _));
        Assert.False(ImageProxyService.IsAllowedImageUrl("https://user@image.tmdb.org/a.jpg", out _));
        Assert.False(ImageProxyService.IsAllowedImageUrl("https://evil.example.com/a.jpg", out _));

        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Storage:UploadsPath"] = "/tmp/oc-uploads-test"
        }).Build();
        var media = new LocalMediaService(cfg);
        Assert.Throws<ArgumentException>(() => media.ResolveSafePath("../../etc/passwd"));

        var hash = PasswordHasher.Hash("StrongPass123!");
        Assert.True(PasswordHasher.Verify("StrongPass123!", hash));
        Assert.False(PasswordHasher.Verify("WrongPass", hash));
    }
}
