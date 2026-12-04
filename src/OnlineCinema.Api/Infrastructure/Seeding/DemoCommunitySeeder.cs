using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;
using OnlineCinema.Api.Infrastructure.Security;

namespace OnlineCinema.Api.Infrastructure.Seeding;

public static class DemoCommunitySeeder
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

    public static async Task EnsureEditorialArticlesAsync(CinemaDbContext db, ILogger logger, CancellationToken ct)
    {
        var author = await db.Users
            .OrderByDescending(u => u.Role == UserRole.Admin)
            .ThenBy(u => u.Id)
            .FirstOrDefaultAsync(ct);
        if (author is null) return;

        var existingSlugs = (await db.Articles.AsNoTracking()
            .Select(a => a.Slug)
            .ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var sampleTitles = await db.Titles.AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Where(t => t.IsPublished && t.BackdropUrl != null)
            .OrderByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? 0)
            .Take(120)
            .ToListAsync(ct);

        if (sampleTitles.Count == 0) return;

        List<Title> FilterByGenre(string substr) => sampleTitles
            .Where(t => t.TitleGenres.Any(g => g.Genre.Name.Contains(substr, StringComparison.OrdinalIgnoreCase)))
            .Take(6)
            .ToList();

        var topMovies = sampleTitles.Where(t => t.Kind == TitleKind.Movie).Take(6).ToList();
        var topSeries = sampleTitles.Where(t => t.Kind == TitleKind.Series).Take(6).ToList();
        var sciFi = FilterByGenre("фантастик");
        var thriller = FilterByGenre("триллер");
        var comedy = FilterByGenre("комед");
        var drama = FilterByGenre("драм");
        var detective = FilterByGenre("детектив");
        var animation = FilterByGenre("мульт");
        var classics = sampleTitles.Where(t => t.ReleaseYear is >= 1990 and <= 2010).Take(6).ToList();
        var recent = sampleTitles.Where(t => t.ReleaseYear is >= 2020).Take(6).ToList();

        List<Title> Pick(List<Title> preferred, int shift = 0) =>
            preferred.Count >= 3 ? preferred : sampleTitles.Skip(shift).Take(5).ToList();

        var now = DateTimeOffset.UtcNow;
        var seedArticles = new (string Slug, string Title, string Summary, string Category, string Html, List<Title> Linked, int DaysAgo)[]
        {
            (
                "kak-sobrat-idealnyj-kinovecher",
                "Как собрать идеальный киновечер: гид по жанрам и настроениям",
                "Почему компании друзей сложно договориться о фильме и как система совместного подбора решает этот спор за пару кликов.",
                "editorial",
                """
                <p>Выбор фильма в компании часто занимает больше времени, чем сам просмотр. Чтобы вечер не превратился в бесконечное пролистывание каталога, достаточно разделить предпочтения на три простых критерия: общее настроение, предельная длительность и жанры-исключения.</p>
                <h2>С чего начать подбор</h2>
                <p>Откройте раздел «Кино на вечер» и выберите режим совпадения «Все выбранные вместе (И)», если хотите точное пересечение нескольких жанров сразу, или «Умный компромисс» для большой компании.</p>
                <blockquote>Главное правило хорошего киновечера — сначала убрать неподходящее, а уже потом выбирать лучшее из оставшегося.</blockquote>
                <ul>
                  <li>Для уютного вечера подойдут комедии, приключения и семейное кино до 120 минут.</li>
                  <li>Для динамики — триллеры, детективы и фантастика с рейтингом от 7.5.</li>
                  <li>Спорные новинки лучше оставить для сольного просмотра или отложить в «В планы».</li>
                </ul>
                """,
                Pick(sciFi, 0),
                1
            ),
            (
                "zolotoj-fond-serialov",
                "Золотой фонд сериалов: шоу, которые изменили телевидение",
                "От культовых ситкомов 90-х до масштабных драматических саг: подборка сериалов, к которым хочется возвращаться.",
                "selection",
                """
                <p>Хороший сериал держится не только на громкой завязке, но и на ритме внутри каждого сезона. В нашей редакции собраны шоу, которые выдержали проверку временем и отлично смотрятся и в первом, и в пятом сезоне.</p>
                <h2>Почему мы пересматриваем проверенные сезоны</h2>
                <p>Сильные ансамбли персонажей и чёткая драматургия позволяют быстро вернуться в историю с любой серии. В карточке каждого сериала на Кинотеке переключение серий расположено прямо под плеером, а таймкод сохраняется автоматически.</p>
                """,
                Pick(topSeries, 5),
                3
            ),
            (
                "glavnye-nakhodki-kataloga",
                "Главные находки каталога: что посмотреть в первую очередь",
                "Свежий разбор самых высоко оценённых фильмов и сериалов каталога по версиям зрителей Кинопоиска и IMDb.",
                "news",
                """
                <p>Гибридный каталог Кинотеки объединяет проверенную базу редакции с полной витриной Kino API. Мы отобрали несколько ярких лент с высокими зрительскими оценками, которые стоит добавить в список «В планах» уже на этих выходных.</p>
                <h2>На что обратить внимание</h2>
                <p>Используйте быстрый поиск <strong>⌘K</strong> или фильтры в каталоге по рейтингу и стране, а понравившиеся карточки добавляйте в библиотеку одной кнопкой прямо с постера.</p>
                """,
                Pick(topMovies, 10),
                4
            ),
            (
                "pochemu-klassika-90h-i-2000h-ne-stareet",
                "Почему кино 90-х и 2000-х до сих пор держит зрителя сильнее блокбастеров",
                "Разбираем магию практических эффектов, живых диалогов и камерной режиссуры на примере ключевых лент рубежа веков.",
                "review",
                """
                <p>Конец девяностых и двухтысячные подарили кинематографу редкий баланс авторского высказывания и большого зрительского кино. В этих фильмах почти нет лишнего визуального шума — каждая сцена работает на характер и напряжение.</p>
                <h2>Секрет долговечности</h2>
                <p>Когда сценарий опирается на конфликт характеров, а не только на масштаб графики, фильм остаётся актуальным спустя двадцать и тридцать лет.</p>
                """,
                Pick(classics, 15),
                6
            ),
            (
                "sci-fi-kotoryj-zastavlyaet-dumat",
                "Научная фантастика о времени и памяти: 6 фильмов без лишнего пафоса",
                "Подборка умных фантастических историй, где главная загадка строится вокруг человеческих решений, а не спецэффектов.",
                "selection",
                """
                <p>Лучшая фантастика всегда говорит о настоящем. Временные петли, альтернативные воспоминания и далёкие экспедиции здесь служат увеличительным стеклом для самых простых и понятных чувств.</p>
                <blockquote>Хорошая фантастическая идея помещается в одно предложение, но разворачивается в десятки вопросов после титров.</blockquote>
                <p>Ниже — картины каталога, которые особенно интересно смотреть вдвоём и обсуждать сразу после финала.</p>
                """,
                Pick(sciFi, 20),
                8
            ),
            (
                "anatomiya-napryazheniya-v-trillerah",
                "Анатомия напряжения: как детективы и триллеры удерживают внимание с первой минуты",
                "Саспенс без дешёвых скримеров: почему ритм монтажа, звук и недосказанность работают лучше громких сцен.",
                "review",
                """
                <p>Настоящий саспенс рождается в тот момент, когда зритель знает ровно столько же, сколько и главный герой, — или на один шаг больше. Именно поэтому классические и современные детективы так любят пересматривать, подмечая скрытые подсказки.</p>
                <h2>Три приёма лучших режиссёров жанра</h2>
                <ul>
                  <li>Ограниченное пространство и дефицит времени.</li>
                  <li>Музыкальная тема, работающая на контрапункте со сценой.</li>
                  <li>Честная загадка, где разгадка лежит на виду с первых минут.</li>
                </ul>
                """,
                Pick(thriller.Count >= 3 ? thriller : detective, 25),
                10
            ),
            (
                "komedii-kotorye-spasayut-budni",
                "Комедии с высоким рейтингом: что включить, когда хочется лёгкости без глупости",
                "Редкие комедийные и семейные картины, которым одинаково верят критики, зрители и редакции киножурналов.",
                "selection",
                """
                <p>Снять умную комедию сложнее, чем серьёзную драму: фальшивая интонация здесь заметна моментально. Мы выбрали фильмы и сериалы каталога с рейтингом выше 7.5, где юмор строится на характерах и ситуациях, а не на шаблонах.</p>
                <p>Добавьте их в закладки «В планах» — пригодятся в любой загруженный вечер.</p>
                """,
                Pick(comedy, 30),
                12
            ),
            (
                "animaciya-ne-tolko-dlya-detej",
                "Анимация для взрослых и всей семьи: от Миядзаки до современных мини-сериалов",
                "Почему анимационное кино всё чаще становится главным высказыванием года и побеждает в зрительских топах.",
                "editorial",
                """
                <p>Анимация давно перестала быть жанром с возрастным ограничением. Свобода визуального языка позволяет говорить о взрослении, памяти и мечте так тонко, как редко удаётся игровому кино.</p>
                <h2>С чего начать знакомство в каталоге</h2>
                <p>Загляните в раздел «Подборки → Аниме» или откройте наши фавориты из списка ниже — у каждого из них стабильно высокие оценки зрителей.</p>
                """,
                Pick(animation, 35),
                14
            ),
            (
                "sovremennye-serialy-na-odin-vecher",
                "Короткие сериалы и мини-истории, которые реально досмотреть за выходные",
                "Если не хочется подписываться на восемь сезонов вперёд: динамичные шоу с цельным финалом.",
                "news",
                """
                <p>Формат мини-сериала стал золотым стандартом современного стриминга: за шесть–десять эпизодов авторы успевают рассказать законченный роман без провисания в середине.</p>
                <p>В каталоге Кинотеки такие проекты удобно отмечать статусом «Смотрю», чтобы сразу продолжать с нужной серии на главной странице.</p>
                """,
                Pick(topSeries.Skip(1).ToList(), 40),
                16
            ),
            (
                "kamernye-dramy-s-bolshim-poslevkusiem",
                "Камерные драмы: когда вся вселенная фильма помещается в одной комнате",
                "О диалогах, актёрских дуэлях и сценариях, которым не нужны миллионные декорации.",
                "review",
                """
                <p>Один стол, несколько героев и правда, которая постепенно выходит наружу — камерная драма доказывает, что главный спецэффект кино — крупный план хорошего актёра.</p>
                <blockquote>Чем теснее декорации, тем громче звучит каждое сказанное слово.</blockquote>
                """,
                Pick(drama, 45),
                19
            ),
            (
                "novye-relizy-i-kalendar-kataloga",
                "Свежие релизы и громкие премьеры последних лет в нашей коллекции",
                "Какие картины и сериалы последних лет быстрее всего завоевали высокие оценки зрителей.",
                "news",
                """
                <p>Обновляем ориентиры по свежему кино: от неожиданных жанровых хитов до продолжений любимых франшиз. В разделе «Подборки → Календарь релизов» можно следить за ближайшими премьерами и добавлять заинтересовавшие тайтлы в список ожидания.</p>
                """,
                Pick(recent, 50),
                22
            ),
            (
                "detektivnye-zagadki-s-neozhidannym-finalom",
                "Детективы с двойным дном: истории, которые хочется пересмотреть сразу после титров",
                "Пять картин и сериалов, где финальный поворот заставляет заново сложить весь пазл.",
                "selection",
                """
                <p>Главная проверка хорошего детектива — желание отмотать его в самое начало уже через минуту после финальной сцены. Все фильмы в этой подборке именно такие.</p>
                <p>Осторожнее в комментариях под карточками — используйте переключатель «Спойлер», если захотите обсудить концовку с другими зрителями.</p>
                """,
                Pick(detective, 55),
                25
            )
        };

        var created = 0;
        foreach (var (slug, title, summary, category, html, linked, daysAgo) in seedArticles)
        {
            if (existingSlugs.Contains(slug)) continue;

            var cover = linked.FirstOrDefault(x => !string.IsNullOrWhiteSpace(x.BackdropUrl))?.BackdropUrl
                ?? sampleTitles.FirstOrDefault()?.BackdropUrl;

            var article = new Article
            {
                Slug = slug,
                Title = title,
                Summary = summary,
                Category = category,
                CoverUrl = cover,
                ContentHtml = html.Trim(),
                AuthorId = author.Id,
                IsPublished = true,
                PublishedAt = now.AddDays(-daysAgo),
                CreatedAt = now.AddDays(-daysAgo),
                UpdatedAt = now.AddDays(-daysAgo)
            };
            db.Articles.Add(article);
            await db.SaveChangesAsync(ct);

            foreach (var t in linked.Take(5).DistinctBy(x => x.Id))
            {
                db.ArticleTitles.Add(new ArticleTitle
                {
                    ArticleId = article.Id,
                    TitleId = t.Id
                });
            }
            await db.SaveChangesAsync(ct);
            created++;
        }

        if (created > 0)
            logger.LogInformation("Seeded {Count} editorial articles.", created);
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
}
