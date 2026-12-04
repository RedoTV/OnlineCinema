using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Features;

public sealed class LibraryService(CinemaDbContext db)
{
    public async Task<object> GetUserLibraryAsync(
        int userId,
        string? statusFilter = null,
        string? kindFilter = null,
        string? q = null,
        string? sort = null,
        int page = 1,
        int pageSize = 24,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 60);

        var allEntries = await db.UserLibraryEntries
            .AsNoTracking()
            .Where(e => e.UserId == userId)
            .Include(e => e.Title).ThenInclude(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .ToListAsync(ct);

        var ratingsMap = await db.UserRatings
            .AsNoTracking()
            .Where(r => r.UserId == userId)
            .ToDictionaryAsync(r => r.TitleId, r => r.Score, ct);

        var ratedOnly = await db.UserRatings
            .AsNoTracking()
            .Where(r => r.UserId == userId)
            .Include(r => r.Title).ThenInclude(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .OrderByDescending(r => r.UpdatedAt)
            .ToListAsync(ct);

        var completedMinutes = allEntries
            .Where(e => e.Status == LibraryStatus.Completed)
            .Sum(e => e.Title.RuntimeMinutes ?? (e.Title.Kind == TitleKind.Series ? 420 : 110));

        var stats = new
        {
            totalItems = allEntries.Count,
            watchingCount = allEntries.Count(e => e.Status == LibraryStatus.Watching),
            plannedCount = allEntries.Count(e => e.Status == LibraryStatus.Planned),
            completedCount = allEntries.Count(e => e.Status == LibraryStatus.Completed),
            favoriteCount = allEntries.Count(e => e.Status == LibraryStatus.Favorite),
            ratedCount = ratedOnly.Count,
            avgRating = ratedOnly.Count > 0 ? Math.Round(ratedOnly.Average(r => r.Score), 1) : 0.0,
            estimatedHoursWatched = Math.Round(completedMinutes / 60.0, 1)
        };

        IEnumerable<UserLibraryEntry> filtered = allEntries;
        if (!string.IsNullOrWhiteSpace(statusFilter) && Enum.TryParse<LibraryStatus>(statusFilter, true, out var parsedStatus))
            filtered = filtered.Where(e => e.Status == parsedStatus);

        if (kindFilter?.Equals("movie", StringComparison.OrdinalIgnoreCase) == true)
            filtered = filtered.Where(e => e.Title.Kind == TitleKind.Movie);
        else if (kindFilter?.Equals("series", StringComparison.OrdinalIgnoreCase) == true)
            filtered = filtered.Where(e => e.Title.Kind == TitleKind.Series);

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            filtered = filtered.Where(e =>
                e.Title.TitleRu.ToLowerInvariant().Contains(term) ||
                (e.Title.TitleOriginal != null && e.Title.TitleOriginal.ToLowerInvariant().Contains(term)));
        }

        filtered = sort switch
        {
            "rating" => filtered.OrderByDescending(e => ratingsMap.TryGetValue(e.TitleId, out var r) ? r : (double)(e.Title.KinopoiskRating ?? 0m)),
            "year" => filtered.OrderByDescending(e => e.Title.ReleaseYear ?? 0),
            "title" => filtered.OrderBy(e => e.Title.TitleRu),
            _ => filtered.OrderByDescending(e => e.UpdatedAt)
        };

        var filteredList = filtered.ToList();
        var paged = filteredList.Skip((page - 1) * pageSize).Take(pageSize).ToList();

        var items = paged.Select(e => new UserLibraryItemDto(
            e.TitleId,
            e.Status.ToString(),
            ratingsMap.TryGetValue(e.TitleId, out var sc) ? sc : null,
            e.UpdatedAt,
            CatalogService.ToSummary(e.Title, e.Status.ToString()))).ToList();

        var ratedDtos = ratedOnly.Select(r => new
        {
            titleId = r.TitleId,
            score = r.Score,
            updatedAt = r.UpdatedAt,
            title = CatalogService.ToSummary(r.Title, allEntries.FirstOrDefault(e => e.TitleId == r.TitleId)?.Status.ToString())
        }).ToList();

        var continueWatching = await GetContinueWatchingAsync(userId, ct);

        return new
        {
            stats,
            items,
            total = filteredList.Count,
            page,
            pageSize,
            hasMore = page * pageSize < filteredList.Count,
            ratings = ratedDtos,
            continueWatching
        };
    }

    public async Task<string?> SetStatusAsync(int userId, int titleId, string statusRaw, CancellationToken ct)
    {
        if (!await db.Titles.AnyAsync(t => t.Id == titleId, ct))
            throw new KeyNotFoundException("Тайтл не найден.");

        if (!Enum.TryParse<LibraryStatus>(statusRaw, true, out var status))
            throw new ArgumentException("Недопустимый статус библиотеки.");

        var entry = await db.UserLibraryEntries
            .SingleOrDefaultAsync(e => e.UserId == userId && e.TitleId == titleId, ct);

        if (entry is null)
        {
            entry = new UserLibraryEntry
            {
                UserId = userId,
                TitleId = titleId,
                Status = status,
                UpdatedAt = DateTimeOffset.UtcNow
            };
            db.UserLibraryEntries.Add(entry);
        }
        else
        {
            entry.Status = status;
            entry.UpdatedAt = DateTimeOffset.UtcNow;
        }

        await db.SaveChangesAsync(ct);
        return entry.Status.ToString();
    }

    public async Task RemoveStatusAsync(int userId, int titleId, CancellationToken ct)
    {
        var entry = await db.UserLibraryEntries
            .SingleOrDefaultAsync(e => e.UserId == userId && e.TitleId == titleId, ct);
        if (entry is null) return;
        db.UserLibraryEntries.Remove(entry);
        await db.SaveChangesAsync(ct);
    }

    public async Task<(decimal Avg, int Count, int? MyRating)> SetRatingAsync(int userId, int titleId, int score, CancellationToken ct)
    {
        if (score is < 1 or > 10)
            throw new ArgumentException("Оценка должна быть от 1 до 10.");

        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == titleId, ct)
            ?? throw new KeyNotFoundException("Тайтл не найден.");

        var rating = await db.UserRatings
            .SingleOrDefaultAsync(r => r.UserId == userId && r.TitleId == titleId, ct);

        if (rating is null)
        {
            db.UserRatings.Add(new UserRating
            {
                UserId = userId,
                TitleId = titleId,
                Score = score,
                UpdatedAt = DateTimeOffset.UtcNow
            });
        }
        else
        {
            rating.Score = score;
            rating.UpdatedAt = DateTimeOffset.UtcNow;
        }

        await db.SaveChangesAsync(ct);
        await RecalculateTitleRatingAsync(title, ct);
        return (title.LocalRatingAvg, title.LocalRatingCount, score);
    }

    public async Task<(decimal Avg, int Count)> RemoveRatingAsync(int userId, int titleId, CancellationToken ct)
    {
        var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == titleId, ct)
            ?? throw new KeyNotFoundException("Тайтл не найден.");

        var rating = await db.UserRatings
            .SingleOrDefaultAsync(r => r.UserId == userId && r.TitleId == titleId, ct);

        if (rating is not null)
        {
            db.UserRatings.Remove(rating);
            await db.SaveChangesAsync(ct);
            await RecalculateTitleRatingAsync(title, ct);
        }

        return (title.LocalRatingAvg, title.LocalRatingCount);
    }

    private async Task RecalculateTitleRatingAsync(Title title, CancellationToken ct)
    {
        var scores = await db.UserRatings
            .Where(r => r.TitleId == title.Id)
            .Select(r => r.Score)
            .ToListAsync(ct);

        title.LocalRatingCount = scores.Count;
        title.LocalRatingAvg = scores.Count > 0 ? Math.Round((decimal)scores.Average(), 2) : 0m;
        await db.SaveChangesAsync(ct);
    }

    public async Task<List<CommentDto>> GetCommentsAsync(int titleId, int? currentUserId, bool includeHidden, CancellationToken ct)
    {
        var q = db.Comments
            .AsNoTracking()
            .Where(c => c.TitleId == titleId)
            .Include(c => c.User)
            .AsQueryable();

        if (!includeHidden) q = q.Where(c => !c.IsHidden);

        var rows = await q.OrderByDescending(c => c.CreatedAt).ToListAsync(ct);

        HashSet<int> likedIds = [];
        if (currentUserId.HasValue && rows.Count > 0)
        {
            var ids = rows.Select(r => r.Id).ToList();
            likedIds = (await db.CommentLikes.AsNoTracking()
                .Where(l => l.UserId == currentUserId.Value && ids.Contains(l.CommentId))
                .Select(l => l.CommentId)
                .ToListAsync(ct))
                .ToHashSet();
        }

        var map = rows.ToDictionary(
            r => r.Id,
            r => new CommentDto(
                r.Id,
                r.TitleId,
                r.UserId,
                r.User.Username,
                r.User.DisplayName,
                r.ParentId,
                r.Body,
                r.IsSpoiler,
                r.IsHidden,
                r.LikesCount,
                likedIds.Contains(r.Id),
                r.CreatedAt,
                []));

        var roots = new List<CommentDto>();
        foreach (var r in rows)
        {
            var dto = map[r.Id];
            if (r.ParentId.HasValue && map.TryGetValue(r.ParentId.Value, out var parent))
                parent.Replies.Add(dto);
            else
                roots.Add(dto);
        }

        foreach (var root in roots)
            root.Replies.Sort((a, b) => a.CreatedAt.CompareTo(b.CreatedAt));

        return roots;
    }

    public async Task<CommentDto> AddCommentAsync(int userId, int titleId, int? parentId, string body, bool isSpoiler, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(body))
            throw new ArgumentException("Текст отзыва не может быть пустым.");
        if (!await db.Titles.AnyAsync(t => t.Id == titleId, ct))
            throw new KeyNotFoundException("Тайтл не найден.");

        if (parentId.HasValue)
        {
            var parentExists = await db.Comments.AnyAsync(c => c.Id == parentId.Value && c.TitleId == titleId, ct);
            if (!parentExists) throw new ArgumentException("Родительский комментарий не найден.");
        }

        var comment = new Comment
        {
            UserId = userId,
            TitleId = titleId,
            ParentId = parentId,
            Body = body.Trim(),
            IsSpoiler = isSpoiler,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };
        db.Comments.Add(comment);
        await db.SaveChangesAsync(ct);

        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId, ct);
        return new CommentDto(
            comment.Id,
            comment.TitleId,
            comment.UserId,
            user.Username,
            user.DisplayName,
            comment.ParentId,
            comment.Body,
            comment.IsSpoiler,
            comment.IsHidden,
            0,
            false,
            comment.CreatedAt,
            []);
    }

    public async Task<(int LikesCount, bool Liked)> ToggleCommentLikeAsync(int userId, int commentId, CancellationToken ct)
    {
        var comment = await db.Comments.SingleOrDefaultAsync(c => c.Id == commentId, ct)
            ?? throw new KeyNotFoundException("Комментарий не найден.");

        var existing = await db.CommentLikes
            .SingleOrDefaultAsync(l => l.UserId == userId && l.CommentId == commentId, ct);

        bool liked;
        if (existing is null)
        {
            db.CommentLikes.Add(new CommentLike { UserId = userId, CommentId = commentId });
            comment.LikesCount += 1;
            liked = true;
        }
        else
        {
            db.CommentLikes.Remove(existing);
            comment.LikesCount = Math.Max(0, comment.LikesCount - 1);
            liked = false;
        }

        await db.SaveChangesAsync(ct);
        return (comment.LikesCount, liked);
    }

    public async Task DeleteOwnOrAdminCommentAsync(int userId, bool isModeratorOrAdmin, int commentId, CancellationToken ct)
    {
        var comment = await db.Comments.SingleOrDefaultAsync(c => c.Id == commentId, ct)
            ?? throw new KeyNotFoundException("Комментарий не найден.");

        if (!isModeratorOrAdmin && comment.UserId != userId)
            throw new UnauthorizedAccessException("Недостаточно прав для удаления этого комментария.");

        db.Comments.Remove(comment);
        await db.SaveChangesAsync(ct);
    }

    public async Task SavePlaybackProgressAsync(
        int userId,
        int titleId,
        int? episodeId,
        int? seasonNumber,
        int? episodeNumber,
        int positionSeconds,
        int durationSeconds,
        CancellationToken ct)
    {
        if (!await db.Titles.AnyAsync(t => t.Id == titleId, ct))
            throw new KeyNotFoundException("Тайтл не найден.");

        if (!episodeId.HasValue && seasonNumber.HasValue && episodeNumber.HasValue)
        {
            episodeId = await db.Episodes
                .AsNoTracking()
                .Where(e => e.Season.TitleId == titleId &&
                            e.Season.SeasonNumber == seasonNumber.Value &&
                            e.EpisodeNumber == episodeNumber.Value)
                .Select(e => (int?)e.Id)
                .FirstOrDefaultAsync(ct);
        }
        else if (episodeId.HasValue && (!seasonNumber.HasValue || !episodeNumber.HasValue))
        {
            var epInfo = await db.Episodes
                .AsNoTracking()
                .Where(e => e.Id == episodeId.Value && e.Season.TitleId == titleId)
                .Select(e => new { e.Season.SeasonNumber, e.EpisodeNumber })
                .FirstOrDefaultAsync(ct);
            if (epInfo is not null)
            {
                seasonNumber ??= epInfo.SeasonNumber;
                episodeNumber ??= epInfo.EpisodeNumber;
            }
        }

        PlaybackProgress? existing;
        if (episodeId.HasValue)
        {
            existing = await db.PlaybackProgresses
                .OrderByDescending(p => p.Id)
                .FirstOrDefaultAsync(p => p.UserId == userId && p.TitleId == titleId && p.EpisodeId == episodeId.Value, ct);
        }
        else if (seasonNumber.HasValue && episodeNumber.HasValue)
        {
            existing = await db.PlaybackProgresses
                .OrderByDescending(p => p.Id)
                .FirstOrDefaultAsync(p =>
                    p.UserId == userId &&
                    p.TitleId == titleId &&
                    p.SeasonNumber == seasonNumber.Value &&
                    p.EpisodeNumber == episodeNumber.Value, ct);
        }
        else
        {
            existing = await db.PlaybackProgresses
                .OrderByDescending(p => p.Id)
                .FirstOrDefaultAsync(p =>
                    p.UserId == userId &&
                    p.TitleId == titleId &&
                    p.EpisodeId == null &&
                    p.SeasonNumber == null &&
                    p.EpisodeNumber == null, ct);
        }

        if (existing is null)
        {
            db.PlaybackProgresses.Add(new PlaybackProgress
            {
                UserId = userId,
                TitleId = titleId,
                EpisodeId = episodeId,
                SeasonNumber = seasonNumber,
                EpisodeNumber = episodeNumber,
                PositionSeconds = Math.Max(0, positionSeconds),
                DurationSeconds = Math.Max(0, durationSeconds),
                UpdatedAt = DateTimeOffset.UtcNow
            });
        }
        else
        {
            existing.EpisodeId ??= episodeId;
            existing.SeasonNumber = seasonNumber ?? existing.SeasonNumber;
            existing.EpisodeNumber = episodeNumber ?? existing.EpisodeNumber;
            existing.PositionSeconds = Math.Max(0, positionSeconds);
            existing.DurationSeconds = Math.Max(0, durationSeconds);
            existing.UpdatedAt = DateTimeOffset.UtcNow;
        }

        await db.SaveChangesAsync(ct);
    }

    public async Task RemovePlaybackProgressAsync(int userId, int titleId, CancellationToken ct)
    {
        var rows = await db.PlaybackProgresses
            .Where(p => p.UserId == userId && p.TitleId == titleId)
            .ToListAsync(ct);
        if (rows.Count == 0) return;
        db.PlaybackProgresses.RemoveRange(rows);
        await db.SaveChangesAsync(ct);
    }

    public async Task<List<ContinueWatchingDto>> GetContinueWatchingAsync(int userId, CancellationToken ct)
    {
        var rows = (await db.PlaybackProgresses
            .AsNoTracking()
            .Where(p => p.UserId == userId && p.PositionSeconds > 0)
            .Include(p => p.Title)
            .Include(p => p.Episode).ThenInclude(e => e!.Season)
            .ToListAsync(ct))
            .OrderByDescending(p => p.UpdatedAt)
            .ToList();

        return rows
            .GroupBy(r => r.TitleId)
            .Select(g => g.First())
            .Where(p => !(p.Title.Kind == TitleKind.Movie && p.DurationSeconds > 60 && p.PositionSeconds >= p.DurationSeconds * 0.96))
            .Take(12)
            .Select(p => new ContinueWatchingDto(
                p.TitleId,
                p.Title.Kind == TitleKind.Series ? "series" : "movie",
                p.Title.TitleRu,
                MediaUrlHelper.ToDisplayUrl(p.Title.PosterUrl),
                p.EpisodeId,
                p.SeasonNumber ?? p.Episode?.Season.SeasonNumber,
                p.EpisodeNumber ?? p.Episode?.EpisodeNumber,
                p.Episode?.Name,
                p.PositionSeconds,
                p.DurationSeconds,
                p.UpdatedAt))
            .ToList();
    }
}
