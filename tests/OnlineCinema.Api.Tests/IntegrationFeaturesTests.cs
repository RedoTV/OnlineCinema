using System.Security.Claims;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using OnlineCinema.Api.Controllers;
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

    public KinoClientMetrics GetMetrics() => new(true, 10, 2, 1, 0, 0);

    public KinoTitleCard SampleMovie { get; set; } = new(
        550, 361, "tt0137523", TitleKind.Movie, "Бойцовский клуб", "Fight Club",
        "Слоган", "Коротко", "Описание фильма", 1999, "1999-10-15", 139, "18+", "Released",
        "https://image.tmdb.org/t/p/w342/a.jpg", "https://image.tmdb.org/t/p/original/b.jpg", null, "R1KrYM4Srn0",
        8.7m, 1000, 8.8m, 2000, 8.4m, ["драма", "триллер"], ["США"], []);

    public Task<KinoPagedResult<KinoTitleCard>> SearchTitlesAsync(string query, TitleKind? kind, int page, int limit, CancellationToken ct) =>
        Task.FromResult(new KinoPagedResult<KinoTitleCard>([SampleMovie], 1, page, limit, false));

    public Task<KinoPagedResult<KinoTitleCard>> BrowseTitlesAsync(TitleKind? kind, string? genre, string? country, int? yearFrom, int? yearTo, decimal? minRating, int? minVotes, string? sort, int page, int limit, CancellationToken ct) =>
        Task.FromResult(new KinoPagedResult<KinoTitleCard>([SampleMovie], 100, page, limit, true));

    public Task<KinoPagedResult<KinoTitleCard>> GetCollectionAsync(string slug, int page, int limit, CancellationToken ct) =>
        Task.FromResult(new KinoPagedResult<KinoTitleCard>([SampleMovie], 1, page, limit, false));

    public Task<KinoPagedResult<KinoTitleCard>> GetAnimeAsync(int page, int limit, CancellationToken ct) =>
        Task.FromResult(new KinoPagedResult<KinoTitleCard>([SampleMovie], 1, page, limit, false));

    public Task<KinoPagedResult<KinoTitleCard>> GetCalendarAsync(string? from, string? to, TitleKind? kind, int limit, CancellationToken ct) =>
        Task.FromResult(new KinoPagedResult<KinoTitleCard>([SampleMovie], 1, 1, limit, false));

    public Task<List<KinoSuggestItem>> GetSuggestAsync(string query, TitleKind? kind, int limit, CancellationToken ct) =>
        Task.FromResult<List<KinoSuggestItem>>([new KinoSuggestItem(550, TitleKind.Movie, "Бойцовский клуб", "Fight Club", 1999, null, 8.7m)]);

    public Task<List<KinoTitleCard>> GetSimilarAsync(TitleKind kind, int tmdbId, int limit, CancellationToken ct) =>
        Task.FromResult<List<KinoTitleCard>>([SampleMovie]);

    public Task<List<KinoTitleCard>> GetRecommendationsAsync(TitleKind kind, int tmdbId, int limit, CancellationToken ct) =>
        Task.FromResult<List<KinoTitleCard>>([]);

    public Task<List<KinoTitleCard>> GetBatchTitlesAsync(IReadOnlyList<KinoBatchLookupItem> items, CancellationToken ct) =>
        Task.FromResult<List<KinoTitleCard>>([SampleMovie]);

    public Task<KinoChangesPage> GetChangesAsync(string? cursor, int limit, CancellationToken ct) =>
        Task.FromResult(new KinoChangesPage([], false, "cur-1"));

    public Task<KinoSkipMarkers?> GetSkipMarkersAsync(string source, string externalId, TitleKind kind, int? season, int? episode, CancellationToken ct) =>
        Task.FromResult<KinoSkipMarkers?>(new KinoSkipMarkers(5, 65, null, null, 7200, 7400));

    public Task<JsonNode?> GetKinoStatsAsync(CancellationToken ct) =>
        Task.FromResult<JsonNode?>(null);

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
    public async Task MaterializeAndBulkUpsert_RespectsManualOverride()
    {
        var kino = new FakeKinoApiClient();
        var catalog = new CatalogService(_db, kino, NullLogger<CatalogService>.Instance);

        var first = await catalog.MaterializeFromKinoAsync("tmdb", "550", TitleKind.Movie, true, false, null, CancellationToken.None);
        Assert.Equal(1, await _db.Titles.CountAsync());

        var entity = await _db.Titles.SingleAsync(t => t.Id == first.Id);
        entity.TitleRu = "Авторское название";
        entity.ManualOverride = true;
        await _db.SaveChangesAsync();

        await catalog.UpsertCardsBulkAsync([kino.SampleMovie], CancellationToken.None);
        var after = await _db.Titles.SingleAsync(t => t.Id == first.Id);
        Assert.Equal("Авторское название", after.TitleRu);
    }

    [Fact]
    public async Task SelectionRooms_AndArticles_WorkEndToEnd()
    {
        var admin = new User { Username = "ed", Email = "ed@test.local", DisplayName = "Editor", PasswordHash = PasswordHasher.Hash("StrongPass123!"), Role = UserRole.Admin };
        _db.Users.Add(admin);
        var gDrama = new Genre { Name = "драма", Slug = "drama" };
        _db.Genres.Add(gDrama);
        await _db.SaveChangesAsync();

        var t1 = new Title { TitleRu = "Драма вечера", Kind = TitleKind.Movie, Source = TitleSource.Manual, ReleaseYear = 2024, RuntimeMinutes = 110, KinopoiskRating = 8.4m };
        _db.Titles.Add(t1);
        await _db.SaveChangesAsync();
        _db.TitleGenres.Add(new TitleGenre { TitleId = t1.Id, GenreId = gDrama.Id });
        await _db.SaveChangesAsync();

        var tonight = new TonightService(_db);
        var room = await tonight.CreateRoomAsync(new CreateRoomRequest("Пятница", "deep", "movie", 140, 7.5m, true), admin.Id, "Editor", CancellationToken.None);
        Assert.NotEmpty(room.Code);

        await tonight.UpsertParticipantAsync(room.Code, null, new JoinRoomParticipantRequest("Гость", ["драма"], [], false), CancellationToken.None);
        var picks = await tonight.RecommendForRoomAsync(room.Code, CancellationToken.None);
        Assert.Single(picks);
        Assert.Equal("Драма вечера", picks[0].Title.TitleRu);

        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Storage:UploadsPath"] = "/tmp/oc-uploads" }).Build();
        var articles = new ArticleService(_db, new LocalMediaService(cfg));
        var createdArticle = await articles.CreateArticleAsync(admin.Id, new UpsertArticleRequest(
            "Итоги недели", "Краткое превью", "<p>Текст статьи</p>", "editorial", null, true, [t1.Id]), CancellationToken.None);
        Assert.Single(createdArticle.LinkedTitles);
        Assert.Equal(t1.Id, createdArticle.LinkedTitles[0].LocalId);
    }

    [Fact]
    public async Task AuthSetup_LocksAfterFirstAdminCreated()
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["JwtSettings:Secret"] = "SuperSecretKeyForTestingAtLeast32CharactersLong!",
            ["JwtSettings:Issuer"] = "OnlineCinema",
            ["JwtSettings:Audience"] = "OnlineCinemaUsers"
        }).Build();
        var controller = new AuthController(_db, new JwtTokenService(cfg), Microsoft.Extensions.Logging.Abstractions.NullLogger<AuthController>.Instance);

        var first = await controller.SetupInitialAdmin(new SetupAdminRequest("owner", "owner@site.local", "StrongPass123!", "Владелец"), CancellationToken.None);
        Assert.IsType<OkObjectResult>(first.Result);

        var second = await controller.SetupInitialAdmin(new SetupAdminRequest("hacker", "hacker@site.local", "StrongPass123!", "Hacker"), CancellationToken.None);
        var statusResult = Assert.IsType<ObjectResult>(second.Result);
        Assert.Equal(403, statusResult.StatusCode);
    }

    [Fact]
    public void ExtendedParsers_ParseChangesSuggestAndSkipMarkers()
    {
        var changesJson = """{"data":[{"id":{"tmdb":100,"kinopoisk":200},"type":"movie","updatedAt":"2026-12-03T08:42:55Z"}],"meta":{"hasMore":true,"nextCursor":"abc"}}""";
        var changes = KinoApiParser.ParseChanges(JsonNode.Parse(changesJson));
        Assert.True(changes.HasMore);
        Assert.Equal("abc", changes.NextCursor);
        Assert.Single(changes.Items);
        Assert.Equal(100, changes.Items[0].TmdbId);

        var suggestJson = """{"data":[{"id":438631,"type":"movie","title_ru":"Дюна","year":2021,"rating":7.8}]}""";
        var suggest = KinoApiParser.ParseSuggest(JsonNode.Parse(suggestJson));
        Assert.Single(suggest);
        Assert.Equal("Дюна", suggest[0].TitleRu);

        var skipJson = """{"data":{"introStart":10.5,"introEnd":95.0,"creditsStart":5400.0,"creditsEnd":5600.0}}""";
        var skip = KinoApiParser.ParseSkipMarkers(JsonNode.Parse(skipJson));
        Assert.NotNull(skip);
        Assert.Equal(10.5, skip.IntroStart);
        Assert.Equal(5400.0, skip.CreditsStart);
    }

    [Fact]
    public void SecurityChecks_RejectSsrfAndTraversal()
    {
        Assert.True(ImageProxyService.IsAllowedImageUrl("https://image.tmdb.org/t/p/w342/abc.jpg", out _));
        Assert.False(ImageProxyService.IsAllowedImageUrl("http://image.tmdb.org/t/p/w342/abc.jpg", out _));
        Assert.False(ImageProxyService.IsAllowedImageUrl("https://127.0.0.1:8080/secret.png", out _));
        Assert.False(ImageProxyService.IsAllowedImageUrl("https://evil.example.com/a.jpg", out _));

        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Storage:UploadsPath"] = "/tmp/oc-uploads-test" }).Build();
        var media = new LocalMediaService(cfg);
        Assert.Throws<ArgumentException>(() => media.ResolveSafePath("../../etc/passwd"));
    }

    [Fact]
    public async Task PlaybackProgress_PersistsSeasonEpisodeAndRestoresOnDetail()
    {
        var user = new User { Username = "viewer", Email = "viewer@test.local", DisplayName = "Viewer", PasswordHash = PasswordHasher.Hash("StrongPass123!"), Role = UserRole.User };
        _db.Users.Add(user);
        var series = new Title { TitleRu = "Тест сериал", Kind = TitleKind.Series, Source = TitleSource.KinoApi, KinopoiskId = 77777, ReleaseYear = 2022 };
        _db.Titles.Add(series);
        await _db.SaveChangesAsync();

        var library = new LibraryService(_db);
        var kino = new FakeKinoApiClient();
        var catalog = new CatalogService(_db, kino, NullLogger<CatalogService>.Instance);

        await library.SavePlaybackProgressAsync(user.Id, series.Id, null, 2, 7, 195, 2600, CancellationToken.None);

        var detail = await catalog.GetTitleDetailAsync(series.Id, user.Id, CancellationToken.None);
        Assert.NotNull(detail?.MyProgress);
        Assert.Equal(2, detail!.MyProgress!.SeasonNumber);
        Assert.Equal(7, detail.MyProgress.EpisodeNumber);
        Assert.Equal(195, detail.MyProgress.PositionSeconds);

        var cont = await library.GetContinueWatchingAsync(user.Id, CancellationToken.None);
        Assert.Single(cont);
        Assert.Equal(2, cont[0].SeasonNumber);
        Assert.Equal(7, cont[0].EpisodeNumber);
        Assert.Equal(195, cont[0].PositionSeconds);

        await library.RemovePlaybackProgressAsync(user.Id, series.Id, CancellationToken.None);
        var contAfter = await library.GetContinueWatchingAsync(user.Id, CancellationToken.None);
        Assert.Empty(contAfter);
    }

    [Fact]
    public async Task Analytics_IsRestrictedToAdminOrModerator_AndReturnsTelemetry()
    {
        var authAttr = typeof(AnalyticsController)
            .GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), inherit: true)
            .Cast<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>()
            .SingleOrDefault();

        Assert.NotNull(authAttr);
        Assert.Equal("Admin,Moderator", authAttr!.Roles);

        var svc = new AnalyticsService(_db);
        var payload = await svc.GetOverviewAsync(7, CancellationToken.None);
        var json = System.Text.Json.JsonSerializer.Serialize(payload);
        Assert.Contains("viewsTimeline", json);
        Assert.Contains("playbackEngagement", json);
        Assert.Contains("catalogHealth", json);
        Assert.Contains("topWatchedTitles", json);
    }

    [Fact]
    public async Task ChangePassword_AndAdminUserManagement_WorkAndEnforceGuards()
    {
        var admin = new User { Username = "adm", Email = "adm@test.local", DisplayName = "Admin", PasswordHash = PasswordHasher.Hash("StrongPass123!"), Role = UserRole.Admin };
        var viewer = new User { Username = "usr", Email = "usr@test.local", DisplayName = "Viewer", PasswordHash = PasswordHasher.Hash("OldPass123!"), Role = UserRole.User };
        _db.Users.AddRange(admin, viewer);
        await _db.SaveChangesAsync();

        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["JwtSettings:Secret"] = "SuperSecretKeyForTestingAtLeast32CharactersLong!",
            ["JwtSettings:Issuer"] = "OnlineCinema",
            ["JwtSettings:Audience"] = "OnlineCinemaUsers",
            ["Storage:UploadsPath"] = "/tmp/oc-uploads-test"
        }).Build();

        var auth = new AuthController(_db, new JwtTokenService(cfg), NullLogger<AuthController>.Instance)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, viewer.Id.ToString())], "test"))
                }
            }
        };

        var wrongPw = await auth.ChangePassword(new ChangePasswordRequest("WrongPass", "NewPass123!"), CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(wrongPw);

        var okPw = await auth.ChangePassword(new ChangePasswordRequest("OldPass123!", "NewPass123!"), CancellationToken.None);
        Assert.IsType<OkObjectResult>(okPw);

        var relogin = await auth.Login(new LoginRequest("usr", "NewPass123!"), CancellationToken.None);
        Assert.IsType<OkObjectResult>(relogin.Result);

        var kino = new FakeKinoApiClient();
        var catalog = new CatalogService(_db, kino, NullLogger<CatalogService>.Instance);
        var adminSvc = new AdminService(_db, catalog, kino, new LocalMediaService(cfg), null!, null!);

        var usersJson = System.Text.Json.JsonSerializer.Serialize(await adminSvc.GetUsersAsync(CancellationToken.None));
        Assert.Contains("libraryCount", usersJson);
        Assert.Contains("ratingsCount", usersJson);
        Assert.Contains("commentsCount", usersJson);

        await Assert.ThrowsAsync<ArgumentException>(() => adminSvc.UpdateUserRoleAsync(admin.Id, admin.Id, "User", CancellationToken.None));
        await Assert.ThrowsAsync<ArgumentException>(() => adminSvc.DeleteUserAsync(admin.Id, admin.Id, CancellationToken.None));

        await adminSvc.DeleteUserAsync(admin.Id, viewer.Id, CancellationToken.None);
        Assert.Null(await _db.Users.SingleOrDefaultAsync(u => u.Id == viewer.Id));
    }

    [Fact]
    public async Task Pagination_TonightTensorMatcher_AndDemoSeeder_WorkAsExpected()
    {
        // 1. Kino API collection pagination with 20-item page cap & 250 total
        var colNode = JsonNode.Parse("""{"data":[{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}],"meta":{"page":1,"total":250}}""");
        var meta = KinoApiParser.ParseMetaPagination(colNode, 20, 1, 24);
        Assert.Equal(250, meta.Total);
        Assert.Equal(20, meta.Limit);
        Assert.True(meta.HasNext);

        // 2. Tonight multi-genre strict AND + TensorPrimitives CosineSimilarity + fallback
        var gComedy = new Genre { Name = "комедия", Slug = "comedy" };
        var gSciFi = new Genre { Name = "фантастика", Slug = "scifi" };
        var gDrama = new Genre { Name = "драма", Slug = "drama" };
        _db.Genres.AddRange(gComedy, gSciFi, gDrama);
        await _db.SaveChangesAsync();

        var bothGenres = new Title { TitleRu = "Назад в будущее", Kind = TitleKind.Movie, Source = TitleSource.Manual, ReleaseYear = 1985, KinopoiskRating = 8.6m, BackdropUrl = "https://image.tmdb.org/t/p/original/1.jpg" };
        var onlyComedy = new Title { TitleRu = "Чистая комедия", Kind = TitleKind.Movie, Source = TitleSource.Manual, ReleaseYear = 2020, KinopoiskRating = 8.9m, BackdropUrl = "https://image.tmdb.org/t/p/original/2.jpg" };
        var onlySciFi = new Title { TitleRu = "Чистая фантастика", Kind = TitleKind.Movie, Source = TitleSource.Manual, ReleaseYear = 2021, KinopoiskRating = 8.8m, BackdropUrl = "https://image.tmdb.org/t/p/original/3.jpg" };
        _db.Titles.AddRange(bothGenres, onlyComedy, onlySciFi);
        await _db.SaveChangesAsync();

        _db.TitleGenres.AddRange(
            new TitleGenre { TitleId = bothGenres.Id, GenreId = gComedy.Id },
            new TitleGenre { TitleId = bothGenres.Id, GenreId = gSciFi.Id },
            new TitleGenre { TitleId = onlyComedy.Id, GenreId = gComedy.Id },
            new TitleGenre { TitleId = onlySciFi.Id, GenreId = gSciFi.Id });
        await _db.SaveChangesAsync();

        var tonight = new TonightService(_db);
        var strictPicks = await tonight.RecommendAsync(
            new TonightRequest(null, null, null, null, null, null, true,
                [new TonightParticipant("Вы", ["комедия", "фантастика"], [])], "all"),
            null, CancellationToken.None);

        Assert.Single(strictPicks);
        Assert.Equal("Назад в будущее", strictPicks[0].Title.TitleRu);
        Assert.True(strictPicks[0].IsExactMatch);
        Assert.Equal(2, strictPicks[0].MatchedGenres!.Count);
        Assert.Empty(strictPicks[0].MissingGenres!);

        var anyPicks = await tonight.RecommendAsync(
            new TonightRequest(null, null, null, null, null, null, true,
                [new TonightParticipant("Вы", ["комедия", "фантастика"], [])], "any"),
            null, CancellationToken.None);

        Assert.Equal(3, anyPicks.Count);
        Assert.Equal("Назад в будущее", anyPicks[0].Title.TitleRu);
        Assert.True(anyPicks[0].MatchScore > anyPicks[1].MatchScore);

        var impossibleStrict = await tonight.RecommendAsync(
            new TonightRequest(null, null, null, null, null, null, true,
                [new TonightParticipant("Вы", ["комедия", "фантастика", "драма"], [])], "all"),
            null, CancellationToken.None);
        Assert.All(impossibleStrict, p => Assert.False(p.IsExactMatch));

        // 3. DemoCommunitySeeder is idempotent and populates users, articles, views, comments, ratings
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["SEED_DEMO_DATA"] = "true" }).Build();
        await OnlineCinema.Api.Infrastructure.Seeding.DemoCommunitySeeder.SeedIfEnabledAsync(_db, cfg, NullLogger.Instance, CancellationToken.None);
        var usersFirst = await _db.Users.CountAsync();
        var articlesFirst = await _db.Articles.CountAsync();
        var commentsFirst = await _db.Comments.CountAsync();
        Assert.Equal(20, usersFirst);
        Assert.Equal(12, articlesFirst);
        Assert.True(commentsFirst >= 4);

        await OnlineCinema.Api.Infrastructure.Seeding.DemoCommunitySeeder.SeedIfEnabledAsync(_db, cfg, NullLogger.Instance, CancellationToken.None);
        Assert.Equal(usersFirst, await _db.Users.CountAsync());
        Assert.Equal(articlesFirst, await _db.Articles.CountAsync());
    }
}
