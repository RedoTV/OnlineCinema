using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Mapping;
using OnlineCinema.Infrastructure.KinoApi;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Api.Features.Tonight;

public sealed partial class TonightService(
    CinemaDbContext db,
    IAiCuratorClient? aiCurator = null,
    IKinoApiClient? kinoApi = null)
{
    public async Task<List<TonightCandidateDto>> RecommendAsync(TonightRequest request, int? currentUserId, CancellationToken ct) =>
        await ComputeRecommendationsAsync(request, currentUserId.HasValue ? [currentUserId.Value] : [], ct);

    public async Task<SelectionRoomDto> CreateRoomAsync(CreateRoomRequest req, int? creatorUserId, string? creatorDisplayName, CancellationToken ct)
    {
        var code = GenerateRoomCode();
        var room = new SelectionRoom
        {
            Code = code,
            Name = string.IsNullOrWhiteSpace(req.Name) ? "Совместный кинозал" : req.Name.Trim(),
            CreatorUserId = creatorUserId,
            Mood = req.Mood,
            Kind = req.Kind,
            MaxRuntimeMinutes = req.MaxRuntimeMinutes,
            MinRating = req.MinRating,
            ExcludeWatched = req.ExcludeWatched,
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(3),
            GameSeed = Random.Shared.Next(1000, 999999)
        };
        db.SelectionRooms.Add(room);
        await db.SaveChangesAsync(ct);

        if (!string.IsNullOrWhiteSpace(creatorDisplayName) || creatorUserId.HasValue)
        {
            db.SelectionRoomParticipants.Add(new SelectionRoomParticipant
            {
                RoomId = room.Id,
                UserId = creatorUserId,
                DisplayName = string.IsNullOrWhiteSpace(creatorDisplayName) ? "Создатель" : creatorDisplayName.Trim(),
                IncludeWatchHistory = creatorUserId.HasValue
            });
            await db.SaveChangesAsync(ct);
        }

        return (await GetRoomAsync(code, ct))!;
    }

    public async Task<SelectionRoomDto?> GetRoomAsync(string code, CancellationToken ct)
    {
        var room = await db.SelectionRooms
            .AsNoTracking()
            .Include(r => r.Participants)
            .SingleOrDefaultAsync(r => r.Code == code.Trim().ToLowerInvariant(), ct);

        return room is null || room.ExpiresAt < DateTimeOffset.UtcNow ? null : CinemaMapper.ToSelectionRoom(room);
    }

    public async Task<SelectionRoomDto> UpsertParticipantAsync(string code, int? userId, JoinRoomParticipantRequest req, CancellationToken ct)
    {
        var room = await db.SelectionRooms
            .Include(r => r.Participants)
            .SingleOrDefaultAsync(r => r.Code == code.Trim().ToLowerInvariant(), ct)
            ?? throw new KeyNotFoundException("Комната не найдена.");

        var displayName = req.DisplayName.Trim();
        if (string.IsNullOrWhiteSpace(displayName))
            throw new ArgumentException("Укажите имя участника.");

        var preferred = NormalizeGenreList(req.PreferredGenres);
        var excluded = NormalizeGenreList(req.ExcludedGenres);

        var existing = room.Participants.FirstOrDefault(p =>
            (userId.HasValue && p.UserId == userId.Value) ||
            string.Equals(p.DisplayName, displayName, StringComparison.OrdinalIgnoreCase));

        if (existing is null)
        {
            if (room.Participants.Count >= 8)
                throw new ArgumentException("В комнате может быть не более 8 участников.");

            room.Participants.Add(new SelectionRoomParticipant
            {
                UserId = userId,
                DisplayName = displayName,
                PreferredGenres = preferred,
                ExcludedGenres = excluded,
                IncludeWatchHistory = req.IncludeWatchHistory
            });
        }
        else
        {
            existing.DisplayName = displayName;
            existing.PreferredGenres = preferred;
            existing.ExcludedGenres = excluded;
            existing.IncludeWatchHistory = req.IncludeWatchHistory;
        }

        await db.SaveChangesAsync(ct);
        return (await GetRoomAsync(code, ct))!;
    }

    public async Task<SelectionRoomDto> RemoveParticipantAsync(string code, int participantId, CancellationToken ct)
    {
        var room = await db.SelectionRooms
            .Include(r => r.Participants)
            .SingleOrDefaultAsync(r => r.Code == code.Trim().ToLowerInvariant(), ct)
            ?? throw new KeyNotFoundException("Комната не найдена.");

        var p = room.Participants.FirstOrDefault(x => x.Id == participantId);
        if (p is not null)
        {
            db.SelectionRoomParticipants.Remove(p);
            await db.SaveChangesAsync(ct);
        }

        return (await GetRoomAsync(code, ct))!;
    }

    public Task<List<TonightCandidateDto>> RecommendForRoomAsync(string code, CancellationToken ct) =>
        RecommendForRoomAsync(code, null, null, true, ct);

    public Task<List<TonightCandidateDto>> RecommendForRoomAsync(string code, string? genreMatchMode, CancellationToken ct) =>
        RecommendForRoomAsync(code, genreMatchMode, null, true, ct);

    public async Task<List<TonightCandidateDto>> RecommendForRoomAsync(
        string code,
        string? genreMatchMode,
        string? prompt,
        bool useAi,
        CancellationToken ct)
    {
        var room = await db.SelectionRooms
            .AsNoTracking()
            .Include(r => r.Participants)
            .SingleOrDefaultAsync(r => r.Code == code.Trim().ToLowerInvariant(), ct)
            ?? throw new KeyNotFoundException("Комната не найдена.");

        var participants = room.Participants
            .Select(p => new TonightParticipant(p.DisplayName, p.PreferredGenres, p.ExcludedGenres))
            .ToList();

        var historyUserIds = room.Participants
            .Where(p => p.IncludeWatchHistory && p.UserId.HasValue)
            .Select(p => p.UserId!.Value)
            .Distinct()
            .ToList();

        var req = new TonightRequest(
            room.Mood,
            room.Kind,
            room.MaxRuntimeMinutes,
            room.YearFrom,
            room.YearTo,
            room.MinRating,
            room.ExcludeWatched,
            participants,
            string.IsNullOrWhiteSpace(genreMatchMode) ? "all" : genreMatchMode.Trim().ToLowerInvariant(),
            string.IsNullOrWhiteSpace(prompt) ? null : prompt.Trim(),
            useAi);

        return await ComputeRecommendationsAsync(req, historyUserIds, ct);
    }

    private static List<string> NormalizeGenreList(IEnumerable<string> genres) =>
        genres.Where(g => !string.IsNullOrWhiteSpace(g))
            .Select(g => g.Trim().ToLowerInvariant())
            .Distinct()
            .ToList();

    private static string GenerateRoomCode()
    {
        const string alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
        Span<byte> bytes = stackalloc byte[6];
        RandomNumberGenerator.Fill(bytes);
        var chars = new char[6];
        for (var i = 0; i < 6; i++)
            chars[i] = alphabet[bytes[i] % alphabet.Length];
        return new string(chars);
    }
}
