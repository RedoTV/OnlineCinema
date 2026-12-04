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

        var periodViewsByTitle = await db.TitleViewEvents
            .AsNoTracking()
            .Where(e => e.ViewedAt >= cutoff)
            .GroupBy(e => e.TitleId)
            .Select(g => new { TitleId = g.Key, Views = g.Count() })
            .ToDictionaryAsync(x => x.TitleId, x => x.Views, ct);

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

        var recentRatings = await db.UserRatings
            .AsNoTracking()
            .Include(r => r.User)
            .Include(r => r.Title)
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
            .ToListAsync(ct);

        var recentComments = await db.Comments
            .AsNoTracking()
            .Where(c => !c.IsHidden)
            .Include(c => c.User)
            .Include(c => c.Title)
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
            .ToListAsync(ct);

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
            trending = catalogRows.Take(8).ToList(),
            catalogTable = catalogRows,
            activity
        };
    }
}
