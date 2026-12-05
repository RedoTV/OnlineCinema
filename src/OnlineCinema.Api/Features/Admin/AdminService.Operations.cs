using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Background;
using OnlineCinema.Api.Features.Catalog;
using OnlineCinema.Infrastructure.KinoApi;
using OnlineCinema.Infrastructure.Media;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Api.Features.Admin;

public sealed partial class AdminService(
    CinemaDbContext db,
    CatalogService catalogService,
    IKinoApiClient kinoApi,
    LocalMediaService mediaService,
    VideoTranscodeQueue transcodeQueue,
    CatalogSyncService syncService)
{
    public async Task<object> GetDashboardAsync(CancellationToken ct)
    {
        var totalTitles = await db.Titles.CountAsync(ct);
        var manualTitles = await db.Titles.CountAsync(t => t.Source == TitleSource.Manual, ct);
        var kinoTitles = await db.Titles.CountAsync(t => t.Source == TitleSource.KinoApi, ct);
        var usersCount = await db.Users.CountAsync(ct);
        var commentsCount = await db.Comments.CountAsync(ct);
        var hiddenComments = await db.Comments.CountAsync(c => c.IsHidden, ct);
        var articlesCount = await db.Articles.CountAsync(ct);
        var transcodingCount = await db.Titles.CountAsync(t =>
            t.VideoTranscodeStatus == VideoTranscodeStatus.Pending ||
            t.VideoTranscodeStatus == VideoTranscodeStatus.Processing, ct);

        return new
        {
            totalTitles,
            manualTitles,
            kinoTitles,
            usersCount,
            commentsCount,
            hiddenComments,
            articlesCount,
            transcodingCount,
            kinoApiConfigured = kinoApi.IsConfigured
        };
    }

    public async Task<object> GetSyncStatusAsync(CancellationToken ct)
    {
        var state = await db.SyncStates.AsNoTracking()
            .SingleOrDefaultAsync(s => s.Id == CatalogSyncService.ChangesSyncKey, ct);
        var cacheCount = await db.KinoApiCacheEntries.CountAsync(ct);
        var totalTitles = await db.Titles.CountAsync(ct);

        return new
        {
            totalTitles,
            cacheEntries = cacheCount,
            metrics = kinoApi.GetMetrics(),
            cursor = state?.Cursor,
            lastSyncedAt = state?.LastSyncedAt,
            lastBatchCount = state?.LastBatchCount ?? 0,
            totalSyncedTitles = state?.TotalSyncedTitles ?? 0,
            lastError = state?.LastError
        };
    }

    public async Task<object> TriggerCursorSyncAsync(CancellationToken ct)
    {
        var (updatedCount, nextCursor) = await syncService.RunIncrementalCursorSyncAsync(ct);
        return new { updatedCount, nextCursor };
    }

    public async Task<object> TriggerBulkPagesAsync(BulkSyncRequest req, CancellationToken ct)
    {
        var pages = Math.Clamp(req.Pages, 1, 6);
        var kind = req.Kind?.Equals("series", StringComparison.OrdinalIgnoreCase) == true
            ? TitleKind.Series
            : TitleKind.Movie;

        var startPage = Math.Max(1, (await db.Titles.CountAsync(t => t.Kind == kind, ct) / 50) + 1);
        var added = 0;
        for (var i = 0; i < pages; i++)
        {
            var res = await kinoApi.BrowseTitlesAsync(kind, null, null, null, null, null, null, "popularity", startPage + i, 50, ct);
            if (res.Items.Count == 0)
                break;
            added += await catalogService.UpsertCardsBulkAsync(res.Items, ct);
        }
        return new { added, kind = kind == TitleKind.Series ? "series" : "movie", startPage, pages };
    }

    public async Task<object> GetGenresAsync(CancellationToken ct) =>
        await db.Genres.AsNoTracking()
            .OrderBy(g => g.Name)
            .Select(g => new { id = g.Id, name = g.Name, slug = g.Slug, titlesCount = g.TitleGenres.Count })
            .ToListAsync(ct);

    public async Task<object> CreateGenreAsync(string name, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException("Укажите название жанра.");
        var clean = name.Trim().ToLowerInvariant();
        var slug = MediaUrlHelper.Slugify(clean);
        if (await db.Genres.AnyAsync(g => g.Name == clean || g.Slug == slug, ct))
            throw new ArgumentException("Такой жанр уже существует.");

        var genre = new Genre { Name = clean, Slug = slug };
        db.Genres.Add(genre);
        await db.SaveChangesAsync(ct);
        return new { id = genre.Id, name = genre.Name, slug = genre.Slug, titlesCount = 0 };
    }

    public async Task DeleteGenreAsync(int id, CancellationToken ct)
    {
        var genre = await db.Genres.SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new KeyNotFoundException("Жанр не найден.");
        db.Genres.Remove(genre);
        await db.SaveChangesAsync(ct);
    }

    public async Task<object> GetPeopleAsync(string? q, CancellationToken ct)
    {
        var query = db.People.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(p => p.NameRu.ToLower().Contains(term) || (p.NameEn != null && p.NameEn.ToLower().Contains(term)));
        }

        return await query.OrderBy(p => p.NameRu).Take(120)
            .Select(p => new
            {
                id = p.Id,
                nameRu = p.NameRu,
                nameEn = p.NameEn,
                birthDate = p.BirthDate,
                creditsCount = p.Credits.Count
            })
            .ToListAsync(ct);
    }

    public async Task<object> CreatePersonAsync(UpsertPersonRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.NameRu))
            throw new ArgumentException("Укажите имя персоны.");

        var person = new Person
        {
            NameRu = req.NameRu.Trim(),
            NameEn = req.NameEn?.Trim(),
            PhotoUrl = string.IsNullOrWhiteSpace(req.PhotoUrl) ? null : req.PhotoUrl.Trim(),
            BirthDate = req.BirthDate?.Trim(),
            Bio = req.Bio?.Trim()
        };
        db.People.Add(person);
        await db.SaveChangesAsync(ct);
        return new { id = person.Id, nameRu = person.NameRu, nameEn = person.NameEn, birthDate = person.BirthDate, creditsCount = 0 };
    }

    public async Task DeletePersonAsync(int id, CancellationToken ct)
    {
        var person = await db.People.SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new KeyNotFoundException("Персона не найдена.");
        db.People.Remove(person);
        await db.SaveChangesAsync(ct);
    }

    public async Task<object> GetCommentsModerationAsync(CancellationToken ct) =>
        await db.Comments
            .AsNoTracking()
            .Include(c => c.User)
            .Include(c => c.Title)
            .OrderByDescending(c => c.CreatedAt)
            .Take(100)
            .Select(c => new
            {
                id = c.Id,
                titleId = c.TitleId,
                titleRu = c.Title.TitleRu,
                username = c.User.Username,
                displayName = c.User.DisplayName,
                body = c.Body,
                isSpoiler = c.IsSpoiler,
                isHidden = c.IsHidden,
                likesCount = c.LikesCount,
                createdAt = c.CreatedAt
            })
            .ToListAsync(ct);

    public async Task SetCommentVisibilityAsync(int commentId, bool isHidden, CancellationToken ct)
    {
        var comment = await db.Comments.SingleOrDefaultAsync(x => x.Id == commentId, ct)
            ?? throw new KeyNotFoundException("Комментарий не найден.");
        comment.IsHidden = isHidden;
        await db.SaveChangesAsync(ct);
    }

    public async Task<object> GetUsersAsync(CancellationToken ct) =>
        await db.Users
            .AsNoTracking()
            .OrderBy(u => u.Id)
            .Select(u => new
            {
                id = u.Id,
                username = u.Username,
                email = u.Email,
                displayName = u.DisplayName,
                role = u.Role.ToString(),
                createdAt = u.CreatedAt,
                libraryCount = u.LibraryEntries.Count,
                ratingsCount = u.Ratings.Count,
                commentsCount = u.Comments.Count
            })
            .ToListAsync(ct);

    public async Task UpdateUserRoleAsync(int currentAdminId, int userId, string roleRaw, CancellationToken ct)
    {
        if (!Enum.TryParse<UserRole>(roleRaw, true, out var role))
            throw new ArgumentException("Недопустимая роль.");
        if (currentAdminId == userId && role != UserRole.Admin)
            throw new ArgumentException("Нельзя понизить собственную роль администратора.");
        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new KeyNotFoundException("Пользователь не найден.");
        user.Role = role;
        await db.SaveChangesAsync(ct);
    }

    public async Task DeleteUserAsync(int currentAdminId, int userId, CancellationToken ct)
    {
        if (currentAdminId == userId)
            throw new ArgumentException("Нельзя удалить собственный аккаунт.");

        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new KeyNotFoundException("Пользователь не найден.");

        if (user.Role == UserRole.Admin && await db.Users.CountAsync(u => u.Role == UserRole.Admin, ct) <= 1)
            throw new ArgumentException("Нельзя удалить последнего администратора.");

        if (await db.Articles.AnyAsync(a => a.AuthorId == userId, ct))
            throw new ArgumentException("У пользователя есть статьи в журнале — сначала удалите их.");

        db.Users.Remove(user);
        await db.SaveChangesAsync(ct);
    }
}
