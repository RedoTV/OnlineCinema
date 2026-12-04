using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;

namespace OnlineCinema.Api.Features;

public sealed class AnalyticsService(CinemaDbContext db)
{
    public async Task<object> GetOverviewAsync(int days, CancellationToken ct)
    {
        var cutoff = days > 0 ? DateTimeOffset.UtcNow.AddDays(-days) : DateTimeOffset.MinValue;

        var totalTitles = await db.Titles.CountAsync(ct);
        var moviesCount = await db.Titles.CountAsync(t => t.Kind == TitleKind.Movie, ct);
        var seriesCount = await db.Titles.CountAsync(t => t.Kind == TitleKind.Series, ct);
        var manualCount = await db.Titles.CountAsync(t => t.Source == TitleSource.Manual, ct);
        var kinoApiCount = await db.Titles.CountAsync(t => t.Source == TitleSource.KinoApi, ct);
        var usersCount = await db.Users.CountAsync(ct);
        var ratingsCount = await db.UserRatings.CountAsync(ct);
        var commentsCount = await db.Comments.CountAsync(c => !c.IsHidden, ct);
        var totalViews = await db.Titles.SumAsync(t => (long)t.ViewCount, ct);

        var timelineDays = days > 0 ? Math.Min(days, 90) : 30;
        var timelineStart = DateTimeOffset.UtcNow.Date.AddDays(-(timelineDays - 1));
        var allViewEvents = await db.TitleViewEvents
            .AsNoTracking()
            .Select(e => new { e.TitleId, e.UserId, e.ViewedAt })
            .ToListAsync(ct);

        var periodEvents = allViewEvents
            .Where(e => e.ViewedAt >= cutoff)
            .ToList();

        var periodViewsByTitle = periodEvents
            .GroupBy(e => e.TitleId)
            .ToDictionary(g => g.Key, g => g.Count());

        var eventsByDay = periodEvents
            .Where(e => e.ViewedAt.UtcDateTime.Date >= timelineStart)
            .GroupBy(e => e.ViewedAt.UtcDateTime.Date)
            .ToDictionary(
                g => g.Key,
                g => new
                {
                    Views = g.Count(),
                    UniqueUsers = g.Where(x => x.UserId.HasValue).Select(x => x.UserId!.Value).Distinct().Count()
                });

        var viewsTimeline = Enumerable.Range(0, timelineDays)
            .Select(offset =>
            {
                var day = timelineStart.AddDays(offset);
                var has = eventsByDay.TryGetValue(day, out var stat);
                return new
                {
                    date = day.ToString("yyyy-MM-dd"),
                    views = has ? stat!.Views : 0,
                    uniqueUsers = has ? stat!.UniqueUsers : 0
                };
            })
            .ToList();

        var activeProgressRows = await db.PlaybackProgresses
            .AsNoTracking()
            .Where(p => p.PositionSeconds > 0)
            .Select(p => new { p.UserId, p.TitleId, p.PositionSeconds })
            .ToListAsync(ct);

        var progressByTitle = activeProgressRows
            .GroupBy(p => p.TitleId)
            .ToDictionary(g => g.Key, g => g.Count());

        var libraryCountsRaw = await db.UserLibraryEntries
            .AsNoTracking()
            .GroupBy(e => e.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var libraryMap = libraryCountsRaw.ToDictionary(x => x.Status, x => x.Count);
        var playbackEngagement = new
        {
            activeWatchers = activeProgressRows.Select(p => p.UserId).Distinct().Count(),
            activeSessions = activeProgressRows.Count,
            totalWatchedMinutes = activeProgressRows.Sum(p => p.PositionSeconds) / 60,
            libraryStatusBreakdown = new[]
            {
                new { status = "Watching", label = "Смотрю", count = libraryMap.GetValueOrDefault(LibraryStatus.Watching) },
                new { status = "Planned", label = "В планах", count = libraryMap.GetValueOrDefault(LibraryStatus.Planned) },
                new { status = "Completed", label = "Просмотрено", count = libraryMap.GetValueOrDefault(LibraryStatus.Completed) },
                new { status = "Favorite", label = "Избранное", count = libraryMap.GetValueOrDefault(LibraryStatus.Favorite) }
            }
        };

        var articlesCount = await db.Articles.CountAsync(ct);
        var activeRoomsCount = await db.SelectionRooms.CountAsync(ct);

        var titles = await db.Titles
            .AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .ToListAsync(ct);

        var genreBreakdown = titles
            .SelectMany(t => t.TitleGenres.Select(tg => new { Genre = tg.Genre.Name, t.ViewCount, Rating = (double)(t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg) }))
            .GroupBy(x => x.Genre)
            .Select(g => new
            {
                genre = g.Key,
                titlesCount = g.Count(),
                views = g.Sum(x => x.ViewCount),
                avgRating = Math.Round(g.Where(x => x.Rating > 0).Select(x => x.Rating).DefaultIfEmpty(0).Average(), 2)
            })
            .OrderByDescending(x => x.titlesCount)
            .Take(12)
            .ToList();

        var ratingScores = await db.UserRatings.AsNoTracking().Select(r => r.Score).ToListAsync(ct);
        var ratingHistogram = Enumerable.Range(1, 10)
            .Select(score => new { score, count = ratingScores.Count(s => s == score) })
            .ToList();

        var catalogRows = titles
            .Select(t =>
            {
                var pViews = periodViewsByTitle.TryGetValue(t.Id, out var pv) ? pv : 0;
                var effectiveViews = pViews > 0 ? pViews : t.ViewCount;
                var kpOrImdb = t.KinopoiskRating ?? t.ImdbRating ?? 0m;
                return new
                {
                    id = t.Id,
                    kind = t.Kind == TitleKind.Series ? "series" : "movie",
                    source = t.Source == TitleSource.Manual ? "manual" : "kinoapi",
                    titleRu = t.TitleRu,
                    releaseYear = t.ReleaseYear,
                    posterUrl = MediaUrlHelper.ToDisplayUrl(t.PosterUrl),
                    genres = t.TitleGenres.Select(tg => tg.Genre.Name).ToList(),
                    kinopoiskRating = t.KinopoiskRating,
                    imdbRating = t.ImdbRating,
                    localRatingAvg = t.LocalRatingAvg,
                    localRatingCount = t.LocalRatingCount,
                    periodViews = pViews,
                    totalViews = t.ViewCount,
                    trendScore = effectiveViews * 1.5 + (double)kpOrImdb * 4.0 + t.LocalRatingCount * 3.0
                };
            })
            .OrderByDescending(x => x.trendScore)
            .ToList();

        var catalogHealth = new
        {
            publishedCount = titles.Count(t => t.IsPublished),
            draftCount = titles.Count(t => !t.IsPublished),
            withLocalVideoCount = titles.Count(t => !string.IsNullOrWhiteSpace(t.CustomHlsPlaylistPath) || !string.IsNullOrWhiteSpace(t.CustomVideoPath)),
            withKinopoiskIdCount = titles.Count(t => t.KinopoiskId.HasValue),
            articlesCount,
            activeRoomsCount
        };

        var topWatchedTitles = catalogRows
            .OrderByDescending(x => x.totalViews)
            .ThenByDescending(x => x.trendScore)
            .Take(6)
            .Select(x => new
            {
                x.id,
                x.titleRu,
                x.kind,
                x.releaseYear,
                x.posterUrl,
                x.kinopoiskRating,
                x.totalViews,
                x.periodViews,
                activeSessions = progressByTitle.GetValueOrDefault(x.id)
            })
            .ToList();

        var recentRatings = (await db.UserRatings
            .AsNoTracking()
            .Include(r => r.User)
            .Include(r => r.Title)
            .ToListAsync(ct))
            .OrderByDescending(r => r.UpdatedAt)
            .Take(8)
            .Select(r => new
            {
                type = "rating",
                actor = r.User.DisplayName,
                titleId = r.TitleId,
                titleRu = r.Title.TitleRu,
                detail = $"Оценка {r.Score}/10",
                timestamp = r.UpdatedAt
            })
            .ToList();

        var recentComments = (await db.Comments
            .AsNoTracking()
            .Where(c => !c.IsHidden)
            .Include(c => c.User)
            .Include(c => c.Title)
            .ToListAsync(ct))
            .OrderByDescending(c => c.CreatedAt)
            .Take(8)
            .Select(c => new
            {
                type = "comment",
                actor = c.User.DisplayName,
                titleId = c.TitleId,
                titleRu = c.Title.TitleRu,
                detail = c.Body.Length > 72 ? c.Body.Substring(0, 72) + "…" : c.Body,
                timestamp = c.CreatedAt
            })
            .ToList();

        var recentTitles = titles
            .OrderByDescending(t => t.CreatedAt)
            .Take(6)
            .Select(t => new
            {
                type = "catalog",
                actor = t.Source == TitleSource.Manual ? "Редакция" : "Kino API",
                titleId = t.Id,
                titleRu = t.TitleRu,
                detail = t.Source == TitleSource.Manual ? "Добавлен вручную" : "Импортирован в каталог",
                timestamp = t.CreatedAt
            })
            .ToList();

        var activity = recentRatings
            .Concat(recentComments)
            .Concat(recentTitles)
            .OrderByDescending(a => a.timestamp)
            .Take(15)
            .ToList();

        return new
        {
            days,
            summary = new
            {
                totalTitles,
                moviesCount,
                seriesCount,
                manualCount,
                kinoApiCount,
                usersCount,
                ratingsCount,
                commentsCount,
                totalViews,
                periodViews = periodViewsByTitle.Values.Sum()
            },
            genreBreakdown,
            ratingHistogram,
            viewsTimeline,
            playbackEngagement,
            catalogHealth,
            topWatchedTitles,
            trending = catalogRows.Take(8).ToList(),
            catalogTable = catalogRows,
            activity
        };
    }
}
