using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using OnlineCinema.Domain.Entities;
using OnlineCinema.Domain.Enums;
using OnlineCinema.Infrastructure.Persistence;
using OnlineCinema.Infrastructure.Security;

namespace OnlineCinema.Infrastructure.Seeding;

public static partial class DemoCommunitySeeder
{
    private static readonly (string Username, string DisplayName)[] DemoAccounts =
    [
        ("demo_anna", "Анна Громова"),
        ("demo_dmitry", "Дмитрий Соловьёв"),
        ("demo_elena", "Елена Волкова"),
        ("demo_maxim", "Максим Орлов"),
        ("demo_olga", "Ольга Нестерова"),
        ("demo_artem", "Артём Калинин"),
        ("demo_natalia", "Наталья Белова"),
        ("demo_sergey", "Сергей Кузнецов"),
        ("demo_maria", "Мария Сафонова"),
        ("demo_ivan", "Иван Мельников"),
        ("demo_polina", "Полина Фролова"),
        ("demo_nikita", "Никита Ефимов"),
        ("demo_irina", "Ирина Тихонова"),
        ("demo_pavel", "Павел Захаров"),
        ("demo_daria", "Дарья Ковалёва"),
        ("demo_egor", "Егор Новиков"),
        ("demo_svetlana", "Светлана Морозова"),
        ("demo_roman", "Роман Богданов"),
        ("demo_alina", "Алина Лебедева"),
        ("demo_kirill", "Кирилл Поляков")
    ];

    private static readonly string[] MovieCommentsPool =
    [
        "Отличная постановка и плотный темп — два часа пролетели совершенно незаметно.",
        "Сильная операторская работа: многие кадры хочется поставить на паузу и рассматривать.",
        "Пересматриваю уже не первый раз, финал по-прежнему держит в напряжении.",
        "Очень живые диалоги и точный подбор актёров, ни одной лишней сцены.",
        "Саундтрек здесь делает половину атмосферы, идеально ложится на визуальный ряд.",
        "Сначала казалось, что сюжет предсказуем, но во второй половине фильм приятно удивил.",
        "Хорошее кино для вечернего просмотра без спешки — оставляет долгое послевкусие.",
        "Крепкий сценарий, персонажи развиваются естественно и вызывают сопереживание."
    ];

    private static readonly string[] SeriesCommentsPool =
    [
        "Затягивает буквально с первой серии, концовка сезона выше всяких похвал.",
        "Редкий случай, когда сериал держит планку качества на протяжении всех сезонов.",
        "Понравилось, как прописаны второстепенные герои — у каждого своя мотивация.",
        "Идеальный ритм повествования, отлично смотрится по две-три серии за вечер.",
        "Визуально очень дорого снято, по уровню постановки не уступает полному метру.",
        "Очень крутые сюжетные арки, уже жду пересмотра первых сезонов.",
        "Атмосфера передана потрясающе, музыка в заставке сразу настраивает на нужный лад."
    ];

    private static readonly string[] GenreTailoredPool =
    [
        "Отличный баланс юмора и драмы — и посмеяться, и задуматься.",
        "Напряжение нарастает постепенно, до самой развязки невозможно оторваться.",
        "Очень тёплая история, после которой остаётся приятное настроение.",
        "Необычная концепция и внимание к деталям — фантастика сделана с душой.",
        "Порадовало отсутствие клише, мотивация героев выглядит убедительно."
    ];

    private static readonly string[] SpoilerCommentsPool =
    [
        "Спойлер: момент с развязкой в финальном акте полностью переворачивает смысл первых сцен!",
        "Спойлер: если присмотреться к деталям в начале, становится ясно, кто стоял за всем с самого старта."
    ];

    private static readonly string[] ReplyCommentsPool =
    [
        "Полностью согласен, тоже обратил внимание на музыку и свет.",
        "Да! Именно финальная треть делает эту историю по-настоящему запоминающейся.",
        "Пересматривал на прошлой неделе — впечатления ровно такие же."
    ];

    public static async Task SeedIfEnabledAsync(
        CinemaDbContext db,
        IConfiguration configuration,
        ILogger logger,
        CancellationToken ct)
    {
        var enabled = configuration.GetValue("SEED_DEMO_DATA", true);
        if (!enabled) return;

        var rng = new Random(20261204);
        var now = DateTimeOffset.UtcNow;

        var demoUsers = await EnsureDemoUsersAsync(db, rng, now, ct);
        if (demoUsers.Count == 0) return;

        await EnsureEditorialArticlesAsync(db, logger, ct);

        var titles = await db.Titles
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Where(t => t.IsPublished)
            .OrderByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? t.LocalRatingAvg)
            .ThenByDescending(t => t.Id)
            .ToListAsync(ct);

        if (titles.Count == 0) return;

        await EnsureOrganicViewsAsync(db, titles, demoUsers, rng, now, logger, ct);
        await EnsureDemoCommentsAsync(db, titles, demoUsers, rng, now, logger, ct);
        await EnsureRatingsLibraryAndProgressAsync(db, titles, demoUsers, rng, now, logger, ct);
        await EnsureDemoGameScoresAsync(db, demoUsers, rng, now, logger, ct);
    }

    private static async Task<List<User>> EnsureDemoUsersAsync(
        CinemaDbContext db, Random rng, DateTimeOffset now, CancellationToken ct)
    {
        var existingByUsername = (await db.Users.AsNoTracking()
            .Select(u => u.Username.ToLower())
            .ToListAsync(ct))
            .ToHashSet();

        var added = 0;
        foreach (var (username, displayName) in DemoAccounts)
        {
            if (existingByUsername.Contains(username.ToLowerInvariant())) continue;

            // Random unguessable credential per account; demo profiles are content authors, not login fixtures.
            var randomSecret = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
            db.Users.Add(new User
            {
                Username = username,
                Email = $"{username}@community.kinoteka.local",
                DisplayName = displayName,
                PasswordHash = PasswordHasher.Hash(randomSecret),
                Role = UserRole.User,
                CreatedAt = now.AddDays(-rng.Next(2, 65)).AddMinutes(-rng.Next(10, 500))
            });
            added++;
        }

        if (added > 0)
            await db.SaveChangesAsync(ct);

        var demoUsernames = DemoAccounts.Select(a => a.Username).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return await db.Users
            .Where(u => demoUsernames.Contains(u.Username))
            .OrderBy(u => u.Id)
            .ToListAsync(ct);
    }


    private static async Task EnsureOrganicViewsAsync(
        CinemaDbContext db,
        List<Title> titles,
        List<User> demoUsers,
        Random rng,
        DateTimeOffset now,
        ILogger logger,
        CancellationToken ct)
    {
        var existingEvents = await db.TitleViewEvents.CountAsync(ct);
        var unviewedCount = titles.Count(t => t.ViewCount <= 0);
        if (existingEvents >= 1500 && unviewedCount <= Math.Max(2, titles.Count / 10))
            return;

        // Give ~96% of all published titles organic view counts proportional to rank
        var coverageLimit = (int)Math.Ceiling(titles.Count * 0.96);
        var modifiedTitles = 0;
        for (var i = 0; i < coverageLimit && i < titles.Count; i++)
        {
            var t = titles[i];
            if (t.ViewCount > 12) continue;

            int baseline;
            if (i < 20) baseline = rng.Next(480, 1250);
            else if (i < 80) baseline = rng.Next(180, 480);
            else if (i < 220) baseline = rng.Next(65, 190);
            else baseline = rng.Next(18, 75);

            t.ViewCount = Math.Max(t.ViewCount, baseline);
            modifiedTitles++;
        }

        if (modifiedTitles > 0)
            await db.SaveChangesAsync(ct);

        if (existingEvents < 1500)
        {
            var eventsToCreate = Math.Min(2400, Math.Max(800, titles.Count * 5));
            var topPoolSize = Math.Min(titles.Count, Math.Max(1, (int)Math.Ceiling(titles.Count * 0.96)));
            var newEvents = new List<TitleViewEvent>(eventsToCreate);

            for (var i = 0; i < eventsToCreate; i++)
            {
                // Power-law skew so popular titles lead charts while the long tail still gets hits
                var u = rng.NextDouble();
                var idx = Math.Min(topPoolSize - 1, (int)(Math.Pow(u, 2.2) * topPoolSize));
                var title = titles[idx];
                var dayOffset = rng.Next(0, 30);
                var viewedAt = now.AddDays(-dayOffset).AddHours(-rng.Next(0, 24)).AddMinutes(-rng.Next(0, 60));
                int? viewerId = rng.NextDouble() < 0.65
                    ? demoUsers[rng.Next(demoUsers.Count)].Id
                    : null;

                newEvents.Add(new TitleViewEvent
                {
                    TitleId = title.Id,
                    UserId = viewerId,
                    ViewedAt = viewedAt
                });
            }

            db.TitleViewEvents.AddRange(newEvents);
            await db.SaveChangesAsync(ct);
            logger.LogInformation("Seeded {Events} view events across {Titles} titles.", newEvents.Count, coverageLimit);
        }
    }

    private static async Task EnsureDemoCommentsAsync(
        CinemaDbContext db,
        List<Title> titles,
        List<User> demoUsers,
        Random rng,
        DateTimeOffset now,
        ILogger logger,
        CancellationToken ct)
    {
        var existingComments = await db.Comments.CountAsync(ct);
        if (existingComments >= 80) return;

        var targetTitles = titles.Take(Math.Min(90, titles.Count)).ToList();
        var topLevelComments = new List<Comment>();
        var totalPlanned = Math.Min(115, targetTitles.Count * 2);

        for (var i = 0; i < totalPlanned; i++)
        {
            var t = targetTitles[i % targetTitles.Count];
            var author = demoUsers[(i * 7 + rng.Next(demoUsers.Count)) % demoUsers.Count];
            var isSpoiler = i % 10 == 4;
            var isHidden = i % 23 == 19;

            string body;
            if (isSpoiler)
            {
                body = SpoilerCommentsPool[i % SpoilerCommentsPool.Length];
            }
            else if (i % 5 == 0)
            {
                body = GenreTailoredPool[i % GenreTailoredPool.Length];
            }
            else
            {
                body = t.Kind == TitleKind.Series
                    ? SeriesCommentsPool[rng.Next(SeriesCommentsPool.Length)]
                    : MovieCommentsPool[rng.Next(MovieCommentsPool.Length)];
            }

            var created = now.AddDays(-rng.Next(0, 28)).AddHours(-rng.Next(0, 23));
            var c = new Comment
            {
                TitleId = t.Id,
                UserId = author.Id,
                Body = body,
                IsSpoiler = isSpoiler,
                IsHidden = isHidden,
                LikesCount = isHidden ? 0 : rng.Next(0, 18),
                CreatedAt = created,
                UpdatedAt = created
            };
            topLevelComments.Add(c);
        }

        db.Comments.AddRange(topLevelComments);
        await db.SaveChangesAsync(ct);

        // Add natural replies on some top visible comments
        var replies = new List<Comment>();
        var replyCandidates = topLevelComments.Where(c => !c.IsHidden && !c.IsSpoiler).Take(16).ToList();
        for (var i = 0; i < replyCandidates.Count; i++)
        {
            var parent = replyCandidates[i];
            var replier = demoUsers[(i + 5) % demoUsers.Count];
            if (replier.Id == parent.UserId) replier = demoUsers[(i + 6) % demoUsers.Count];
            replies.Add(new Comment
            {
                TitleId = parent.TitleId,
                UserId = replier.Id,
                ParentId = parent.Id,
                Body = ReplyCommentsPool[i % ReplyCommentsPool.Length],
                LikesCount = rng.Next(0, 6),
                CreatedAt = parent.CreatedAt.AddHours(rng.Next(1, 36)),
                UpdatedAt = parent.CreatedAt.AddHours(rng.Next(1, 36))
            });
        }

        db.Comments.AddRange(replies);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Seeded {Count} community comments and replies.", topLevelComments.Count + replies.Count);
    }

    private static async Task EnsureRatingsLibraryAndProgressAsync(
        CinemaDbContext db,
        List<Title> titles,
        List<User> demoUsers,
        Random rng,
        DateTimeOffset now,
        ILogger logger,
        CancellationToken ct)
    {
        var popularPool = titles.Take(Math.Min(110, titles.Count)).ToList();
        if (popularPool.Count == 0) return;

        var existingRatings = (await db.UserRatings.AsNoTracking()
            .Select(r => new { r.UserId, r.TitleId })
            .ToListAsync(ct))
            .Select(r => (r.UserId, r.TitleId))
            .ToHashSet();

        if (existingRatings.Count < 150)
        {
            var newRatings = new List<UserRating>();
            var touchedTitleIds = new HashSet<int>();
            var targetNew = 240 - existingRatings.Count;

            for (var attempt = 0; attempt < 1000 && newRatings.Count < targetNew; attempt++)
            {
                var u = demoUsers[rng.Next(demoUsers.Count)];
                var t = popularPool[rng.Next(popularPool.Count)];
                if (!existingRatings.Add((u.Id, t.Id))) continue;

                var anchor = (double)(t.KinopoiskRating ?? t.ImdbRating ?? 7.5m);
                var score = Math.Clamp((int)Math.Round(anchor + (rng.NextDouble() * 2.4 - 1.0)), 5, 10);
                var ts = now.AddDays(-rng.Next(0, 35));

                newRatings.Add(new UserRating
                {
                    UserId = u.Id,
                    TitleId = t.Id,
                    Score = score,
                    UpdatedAt = ts
                });
                touchedTitleIds.Add(t.Id);
            }

            if (newRatings.Count > 0)
            {
                db.UserRatings.AddRange(newRatings);
                await db.SaveChangesAsync(ct);

                var aggregates = await db.UserRatings.AsNoTracking()
                    .Where(r => touchedTitleIds.Contains(r.TitleId))
                    .GroupBy(r => r.TitleId)
                    .Select(g => new { TitleId = g.Key, Avg = g.Average(x => x.Score), Count = g.Count() })
                    .ToListAsync(ct);

                var titleLookup = popularPool.ToDictionary(t => t.Id);
                foreach (var agg in aggregates)
                {
                    if (titleLookup.TryGetValue(agg.TitleId, out var t))
                    {
                        t.LocalRatingAvg = Math.Round((decimal)agg.Avg, 1);
                        t.LocalRatingCount = agg.Count;
                    }
                }
                await db.SaveChangesAsync(ct);
                logger.LogInformation("Seeded {Count} user ratings.", newRatings.Count);
            }
        }

        var existingLib = (await db.UserLibraryEntries.AsNoTracking()
            .Select(e => new { e.UserId, e.TitleId })
            .ToListAsync(ct))
            .Select(e => (e.UserId, e.TitleId))
            .ToHashSet();

        if (existingLib.Count < 150)
        {
            var statuses = new[]
            {
                LibraryStatus.Completed,
                LibraryStatus.Completed,
                LibraryStatus.Favorite,
                LibraryStatus.Planned,
                LibraryStatus.Watching
            };
            var newLib = new List<UserLibraryEntry>();
            var targetLib = 220 - existingLib.Count;

            for (var attempt = 0; attempt < 1000 && newLib.Count < targetLib; attempt++)
            {
                var u = demoUsers[rng.Next(demoUsers.Count)];
                var t = popularPool[rng.Next(popularPool.Count)];
                if (!existingLib.Add((u.Id, t.Id))) continue;

                newLib.Add(new UserLibraryEntry
                {
                    UserId = u.Id,
                    TitleId = t.Id,
                    Status = statuses[rng.Next(statuses.Length)],
                    UpdatedAt = now.AddDays(-rng.Next(0, 30))
                });
            }

            if (newLib.Count > 0)
            {
                db.UserLibraryEntries.AddRange(newLib);
                await db.SaveChangesAsync(ct);
            }
        }

        var existingProgressCount = await db.PlaybackProgresses.CountAsync(ct);
        if (existingProgressCount < 25)
        {
            var existingProgressPairs = (await db.PlaybackProgresses.AsNoTracking()
                .Select(p => new { p.UserId, p.TitleId })
                .ToListAsync(ct))
                .Select(p => (p.UserId, p.TitleId))
                .ToHashSet();

            var newProgress = new List<PlaybackProgress>();
            for (var i = 0; i < 40 && i < popularPool.Count; i++)
            {
                var u = demoUsers[i % demoUsers.Count];
                var t = popularPool[i];
                if (!existingProgressPairs.Add((u.Id, t.Id))) continue;

                var duration = (t.RuntimeMinutes ?? 110) * 60;
                var pos = rng.Next(180, Math.Max(300, (int)(duration * 0.72)));
                newProgress.Add(new PlaybackProgress
                {
                    UserId = u.Id,
                    TitleId = t.Id,
                    SeasonNumber = t.Kind == TitleKind.Series ? 1 : null,
                    EpisodeNumber = t.Kind == TitleKind.Series ? rng.Next(1, 5) : null,
                    PositionSeconds = pos,
                    DurationSeconds = duration,
                    UpdatedAt = now.AddHours(-rng.Next(1, 140))
                });
            }

            if (newProgress.Count > 0)
            {
                db.PlaybackProgresses.AddRange(newProgress);
                await db.SaveChangesAsync(ct);
            }
        }
    }

    private static async Task EnsureDemoGameScoresAsync(
        CinemaDbContext db,
        List<User> demoUsers,
        Random rng,
        DateTimeOffset now,
        ILogger logger,
        CancellationToken ct)
    {
        if (demoUsers.Count == 0 || await db.GameScores.AnyAsync(ct))
            return;

        var flappySeeds = new (int UserIdx, string Mode, int Score, int Coins)[]
        {
            (0, "coop", 42, 8),
            (1, "solo", 37, 6),
            (3, "coop", 33, 5),
            (6, "solo", 29, 4),
            (2, "coop", 26, 4),
            (8, "solo", 22, 3),
            (5, "coop", 19, 3),
            (10, "solo", 16, 2),
            (4, "solo", 12, 1),
            (11, "coop", 9, 1)
        };

        var blitzSeeds = new (int UserIdx, string Mode, int Score)[]
        {
            (0, "coop", 580),
            (2, "solo", 510),
            (4, "coop", 460),
            (7, "solo", 420),
            (9, "solo", 360),
            (12, "coop", 310)
        };

        var rows = new List<GameScore>();
        foreach (var (userIdx, mode, score, coins) in flappySeeds)
        {
            var u = demoUsers[userIdx % demoUsers.Count];
            rows.Add(new GameScore
            {
                GameKey = "flappy",
                Mode = mode,
                UserId = u.Id,
                PlayerName = u.DisplayName,
                Score = score,
                CoinsCollected = coins,
                PlayedAt = now.AddHours(-rng.Next(2, 120))
            });
        }

        foreach (var (userIdx, mode, score) in blitzSeeds)
        {
            var u = demoUsers[userIdx % demoUsers.Count];
            rows.Add(new GameScore
            {
                GameKey = "blitz",
                Mode = mode,
                UserId = u.Id,
                PlayerName = u.DisplayName,
                Score = score,
                CoinsCollected = 0,
                PlayedAt = now.AddHours(-rng.Next(4, 150))
            });
        }

        db.GameScores.AddRange(rows);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Demo game leaderboard seeded ({Count} records).", rows.Count);
    }
}
