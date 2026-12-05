using Microsoft.AspNetCore.SignalR;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using OnlineCinema.Api.Controllers;
using OnlineCinema.Api.Features.Games;
using OnlineCinema.Api.Features.Tonight;
using OnlineCinema.Api.Hubs;
using OnlineCinema.Domain.Contracts;
using OnlineCinema.Domain.Entities;
using OnlineCinema.Domain.Enums;
using OnlineCinema.Infrastructure.KinoApi;
using OnlineCinema.Infrastructure.Persistence;
using OnlineCinema.Infrastructure.Seeding;
using Xunit;

namespace OnlineCinema.Api.Tests;

public sealed class SyncAndLeaderboardTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly ServiceProvider _services;

    public SyncAndLeaderboardTests()
    {
        _connection = new SqliteConnection("DataSource=:memory:");
        _connection.Open();

        var sc = new ServiceCollection();
        sc.AddSingleton(_connection);
        sc.AddDbContext<CinemaDbContext>(o => o.UseSqlite(_connection));
        sc.AddScoped<IKinoApiClient, FakeKinoApiClient>();
        sc.AddScoped<IAiCuratorClient>(_ => null!);
        sc.AddScoped<TonightService>();
        sc.AddScoped<GameLeaderboardService>();
        sc.AddSingleton<IHubContext<TonightRoomHub>, NoopTonightHubContext>();
        sc.AddLogging();
        sc.AddSingleton<TonightRoomCoordinator>();

        _services = sc.BuildServiceProvider();

        using var scope = _services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
        db.Database.EnsureCreated();
    }

    public void Dispose()
    {
        _services.Dispose();
        _connection.Dispose();
    }

    [Fact]
    public async Task RoomCoordinator_DeduplicatesConcurrentSelectionAndPersistsReadyState()
    {
        var aiCalls = 0;
        var countingAi = new CountingAiCurator(() => Interlocked.Increment(ref aiCalls));

        var sc = new ServiceCollection();
        sc.AddDbContext<CinemaDbContext>(o => o.UseSqlite(_connection));
        sc.AddScoped<IKinoApiClient, FakeKinoApiClient>();
        sc.AddSingleton<IAiCuratorClient>(countingAi);
        sc.AddScoped<TonightService>();
        sc.AddSingleton<IHubContext<TonightRoomHub>, NoopTonightHubContext>();
        sc.AddLogging();
        sc.AddSingleton<TonightRoomCoordinator>();

        await using var sp = sc.BuildServiceProvider();

        using (var setupScope = sp.CreateScope())
        {
            var db = setupScope.ServiceProvider.GetRequiredService<CinemaDbContext>();
            var g = new Genre { Name = "комедия", Slug = "comedy" };
            db.Genres.Add(g);
            var title = new Title
            {
                Kind = TitleKind.Movie,
                Source = TitleSource.Manual,
                TitleRu = "Синхронный фильм",
                KinopoiskRating = 8.4m,
                IsPublished = true
            };
            title.TitleGenres.Add(new TitleGenre { Genre = g });
            db.Titles.Add(title);

            var room = new SelectionRoom
            {
                Code = "sync42",
                Name = "Комната",
                Participants =
                [
                    new SelectionRoomParticipant { DisplayName = "Аня", PreferredGenres = ["комедия"], ExcludedGenres = [] }
                ]
            };
            db.SelectionRooms.Add(room);
            await db.SaveChangesAsync();
        }

        var coordinator = sp.GetRequiredService<TonightRoomCoordinator>();
        var t1 = coordinator.RunOrJoinSelectionAsync("sync42", new RoomRecommendRequest("any", "весёлое кино", true, "Аня"), CancellationToken.None);
        var t2 = coordinator.RunOrJoinSelectionAsync("sync42", new RoomRecommendRequest("any", "весёлое кино", true, "Борис"), CancellationToken.None);

        var all = await Task.WhenAll(t1, t2);

        Assert.Equal(1, aiCalls);
        Assert.Equal(all[0].Count, all[1].Count);
        Assert.Single(all[0]);
        Assert.Equal("Синхронный фильм", all[0][0].Title.TitleRu);

        using var verifyScope = sp.CreateScope();
        var verifyTonight = verifyScope.ServiceProvider.GetRequiredService<TonightService>();
        var dto = await verifyTonight.GetRoomAsync("sync42", CancellationToken.None);
        Assert.NotNull(dto?.SelectionState);
        Assert.Equal("ready", dto!.SelectionState!.Status);
        Assert.Equal("Аня", dto.SelectionState.StartedBy);
        Assert.True(dto.SelectionState.GameSeed > 0);
        Assert.Single(dto.SelectionState.Results);
    }

    [Fact]
    public async Task GameLeaderboardService_RecordsScoresRanksAndDemoSeeds()
    {
        using var scope = _services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();
        var service = scope.ServiceProvider.GetRequiredService<GameLeaderboardService>();

        var r1 = await service.SubmitScoreAsync(null, new SubmitGameScoreRequest("flappy", "solo", "Лиза", 14, 2), CancellationToken.None);
        Assert.True(r1.IsNewRecord);
        Assert.Equal(14, r1.PersonalBest);
        Assert.Equal(1, r1.Rank);

        var r2 = await service.SubmitScoreAsync(null, new SubmitGameScoreRequest("flappy", "coop", "Антон", 28, 4, "room1"), CancellationToken.None);
        Assert.True(r2.IsNewRecord);
        Assert.Equal(1, r2.Rank);

        var r3 = await service.SubmitScoreAsync(null, new SubmitGameScoreRequest("flappy", "solo", "Лиза", 9, 1), CancellationToken.None);
        Assert.False(r3.IsNewRecord);
        Assert.Equal(14, r3.PersonalBest);
        Assert.Equal(2, r3.Rank);

        var board = await service.GetLeaderboardAsync("flappy", null, 20, null, "Лиза", CancellationToken.None);
        Assert.Equal(2, board.TotalPlayers);
        Assert.Equal(3, board.TotalRuns);
        Assert.Equal("Антон", board.Entries[0].PlayerName);
        Assert.Equal(28, board.Entries[0].BestScore);
        Assert.Equal(3, board.Entries[1].TotalCoins);
        Assert.Equal(2, board.CurrentUserEntry?.Rank);

        // Verify DemoCommunitySeeder seeds leaderboard scores cleanly once
        db.Titles.Add(new Title { Kind = TitleKind.Movie, Source = TitleSource.Manual, TitleRu = "Seed Title", IsPublished = true });
        await db.SaveChangesAsync();

        var prevCount = await db.GameScores.CountAsync();
        Assert.Equal(3, prevCount);

        // Clear custom rows so EnsureDemoGameScoresAsync sees empty table and seeds 16 demo entries
        db.GameScores.RemoveRange(db.GameScores);
        await db.SaveChangesAsync();

        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["SEED_DEMO_DATA"] = "true" }).Build();
        await DemoCommunitySeeder.SeedIfEnabledAsync(db, cfg, NullLogger.Instance, CancellationToken.None);
        Assert.Equal(16, await db.GameScores.CountAsync());
    }

    private sealed class CountingAiCurator(Action onAnalyze) : IAiCuratorClient
    {
        public bool IsConfigured => true;
        public string ActiveModel => "test-model";
        public Task<AiRuntimeSettings> GetSettingsAsync(CancellationToken ct = default) =>
            Task.FromResult(new AiRuntimeSettings(true, true, "test-model", "", "localhost", null));
        public Task<AiRuntimeSettings> UpdateSettingsAsync(bool enabled, string primaryModel, string? fallbackModel, CancellationToken ct = default) =>
            throw new NotSupportedException();
        public Task<List<AiModelOption>> ListAvailableModelsAsync(bool forceRefresh = false, CancellationToken ct = default) =>
            Task.FromResult<List<AiModelOption>>([]);
        public Task<AiTestResult> TestModelAsync(string? modelOverride, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public async Task<AiPromptAnalysis?> AnalyzePromptAsync(string prompt, TonightRequest request, CancellationToken ct)
        {
            onAnalyze();
            await Task.Delay(120, ct);
            return new AiPromptAnalysis([], ["синхронный"], ["комедия"], "movie");
        }

        public Task<List<AiCuratedPick>> CurateAsync(string? prompt, TonightRequest request, IReadOnlyList<TonightCandidateDto> candidates, CancellationToken ct) =>
            Task.FromResult<List<AiCuratedPick>>([]);
    }

    private sealed class NoopTonightHubContext : IHubContext<TonightRoomHub>
    {
        public IHubClients Clients { get; } = new NoopHubClients();
        public IGroupManager Groups { get; } = new NoopGroupManager();
    }

    private sealed class NoopHubClients : IHubClients
    {
        private static readonly IClientProxy Proxy = new NoopClientProxy();
        public IClientProxy All => Proxy;
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => Proxy;
        public IClientProxy Client(string connectionId) => Proxy;
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => Proxy;
        public IClientProxy Group(string groupName) => Proxy;
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => Proxy;
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => Proxy;
        public IClientProxy User(string userId) => Proxy;
        public IClientProxy Users(IReadOnlyList<string> userIds) => Proxy;
    }

    private sealed class NoopClientProxy : IClientProxy
    {
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class NoopGroupManager : IGroupManager
    {
        public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }
}
