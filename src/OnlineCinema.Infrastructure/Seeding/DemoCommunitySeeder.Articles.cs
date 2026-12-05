using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using OnlineCinema.Domain.Entities;
using OnlineCinema.Domain.Enums;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Infrastructure.Seeding;

public static partial class DemoCommunitySeeder
{
    public static async Task EnsureEditorialArticlesAsync(CinemaDbContext db, ILogger logger, CancellationToken ct)
    {
        var author = await db.Users
            .OrderByDescending(u => u.Role == UserRole.Admin)
            .ThenBy(u => u.Id)
            .FirstOrDefaultAsync(ct);
        if (author is null) return;

        var existingArticles = await db.Articles.ToListAsync(ct);
        var existingBySlug = existingArticles.ToDictionary(a => a.Slug, StringComparer.OrdinalIgnoreCase);

        var sampleTitles = await db.Titles.AsNoTracking()
            .Include(t => t.TitleGenres).ThenInclude(tg => tg.Genre)
            .Where(t => t.IsPublished && (t.BackdropUrl != null || t.PosterUrl != null))
            .OrderByDescending(t => t.BackdropUrl != null)
            .ThenByDescending(t => t.KinopoiskRating ?? t.ImdbRating ?? 0)
            .Take(160)
            .ToListAsync(ct);

        if (sampleTitles.Count == 0) return;

        List<Title> FilterByGenre(string substr) => sampleTitles
            .Where(t => t.TitleGenres.Any(g => g.Genre.Name.Contains(substr, StringComparison.OrdinalIgnoreCase)))
            .Take(8)
            .ToList();

        var topMovies = sampleTitles.Where(t => t.Kind == TitleKind.Movie).Take(8).ToList();
        var topSeries = sampleTitles.Where(t => t.Kind == TitleKind.Series).Take(8).ToList();
        var sciFi = FilterByGenre("фантастик");
        var thriller = FilterByGenre("триллер");
        var comedy = FilterByGenre("комед");
        var drama = FilterByGenre("драм");
        var detective = FilterByGenre("детектив");
        var animation = FilterByGenre("мульт");
        var classics = sampleTitles.Where(t => t.ReleaseYear is >= 1990 and <= 2010).Take(8).ToList();
        var recent = sampleTitles.Where(t => t.ReleaseYear is >= 2020).Take(8).ToList();

        List<Title> Pick(List<Title> preferred, int shift = 0) =>
            preferred.Count >= 3 ? preferred : sampleTitles.Skip(shift % Math.Max(1, sampleTitles.Count - 5)).Take(5).ToList();

        var usedCovers = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        string? PickUniqueCover(List<Title> linked)
        {
            var candidate = linked
                .Select(x => x.BackdropUrl)
                .FirstOrDefault(u => !string.IsNullOrWhiteSpace(u) && !usedCovers.Contains(u!));

            candidate ??= sampleTitles
                .Select(x => x.BackdropUrl)
                .FirstOrDefault(u => !string.IsNullOrWhiteSpace(u) && !usedCovers.Contains(u!));

            candidate ??= sampleTitles
                .Select(x => x.PosterUrl)
                .FirstOrDefault(u => !string.IsNullOrWhiteSpace(u) && !usedCovers.Contains(u!));

            if (!string.IsNullOrWhiteSpace(candidate))
                usedCovers.Add(candidate);

            return candidate;
        }

        var now = DateTimeOffset.UtcNow;
        var seedArticles = new (string Slug, string Title, string Summary, string Category, string Html, List<Title> Linked, int DaysAgo)[]
        {
            (
                "atlas-oformleniya-zhurnala-rakurs",
                "Атлас редакции «Ракурса»: как оформлены наши разборы и гиды",
                "Эталонная редакционная статья с заголовками двух уровней, цитатами, списками, ссылками на разделы и привязанными фильмами.",
                "editorial",
                """
                <p>Журнал платформы <strong>«Ракурс»</strong> объединяет авторские рецензии, навигаторы по жанрам и быстрые подборки на вечер. Эта статья собрана в нашем встроенном редакторе как пример <em>полного визуального оформления</em>.</p>
                <h2>Заголовок второго уровня: структура хорошего материала</h2>
                <p>В основе каждой публикации — чистая типографика, воздух между абзацами и прямые переходы в <a href="/catalog">единый каталог фильмов</a> или в <a href="/tonight">AI-подбор на вечер</a>.</p>
                <blockquote>Кино — это не просто рейтинг в таблице, а разговор, который продолжается после финальных титров.</blockquote>
                <h3>Маркированный список: что поддерживается в редакторе</h3>
                <ul>
                  <li><strong>Жирные акценты</strong> и <em>деликатный курсив</em> для имён режиссёров и названий.</li>
                  <li>Редакционные цитаты с вермильоновой акцентной полосой слева.</li>
                  <li>Прямые ссылки на разделы сайта, например <a href="/collections">подборки Топ-250 и аниме</a>.</li>
                </ul>
                <hr />
                <h3>Нумерованный план просмотра на выходные</h3>
                <ol>
                  <li>Откройте любую карточку фильма ниже и сохраните её в статус «В планах».</li>
                  <li>Запустите воспроизведение онлайн — плеер запомнит точный таймкод в вашей медиатеке.</li>
                  <li>Оцените картину от 1 до 10 и оставьте отзыв для других зрителей.</li>
                </ol>
                """,
                Pick(topMovies, 0),
                0
            ),
            (
                "kak-sobrat-idealnyj-kinovecher",
                "Как собрать идеальный киновечер: гид по жанрам, настроению и AI-подбору",
                "Почему компании друзей сложно договориться о фильме и как векторный алгоритм с AI-куратором решает этот спор за секунды.",
                "editorial",
                """
                <p>Выбор фильма в компании часто занимает больше времени, чем сам просмотр. Чтобы вечер не превратился в бесконечное пролистывание каталога, достаточно задать желаемое настроение, жанры и коротко описать запрос своими словами.</p>
                <h2>С чего начать подбор</h2>
                <p>Откройте раздел <a href="/tonight">«Кино на вечер»</a> и выберите режим совпадения <strong>«Все выбранные вместе (И)»</strong>, если хотите точное пересечение нескольких жанров сразу, или <em>«Умный компромисс»</em> для большой компании.</p>
                <blockquote>Главное правило хорошего киновечера — сначала убрать неподходящее, а уже потом выбирать лучшее из оставшегося.</blockquote>
                <ul>
                  <li>Для уютного вечера подойдут комедии, приключения и семейное кино до 120 минут.</li>
                  <li>Для динамики — триллеры, детективы и фантастика с рейтингом от 7.5.</li>
                  <li>Спорные новинки лучше оставить для сольного просмотра или отложить в «В планы».</li>
                </ul>
                """,
                Pick(sciFi, 4),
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
                <blockquote>Сильные ансамбли персонажей позволяют вернуться в любимую историю с любой серии.</blockquote>
                <ul>
                  <li>Переключение сезонов и озвучек прямо возле плеера.</li>
                  <li>Автоматическое сохранение прогресса и кнопка «Продолжить просмотр» на главной.</li>
                </ul>
                """,
                Pick(topSeries, 8),
                3
            ),
            (
                "glavnye-nakhodki-kataloga",
                "Главные находки каталога: что посмотреть в первую очередь",
                "Свежий разбор самых высоко оценённых фильмов и сериалов каталога по версиям зрителей Кинопоиска и IMDb.",
                "news",
                """
                <p>Гибридный каталог <strong>«Ракурса»</strong> объединяет проверенную базу редакции с полной витриной Kino API. Мы отобрали несколько ярких лент с высокими зрительскими оценками, которые стоит добавить в список «В планах» уже на этих выходных.</p>
                <h2>На что обратить внимание</h2>
                <ul>
                  <li>Используйте быстрый поиск <strong>⌘K</strong> и фильтры по рейтингу, году и стране.</li>
                  <li>Добавляйте понравившиеся карточки в медиатеку одной кнопкой прямо с постера.</li>
                </ul>
                """,
                Pick(topMovies.Skip(1).ToList(), 12),
                4
            ),
            (
                "pochemu-klassika-90h-i-2000h-ne-stareet",
                "Почему кино 90-х и 2000-х до сих пор держит зрителя сильнее блокбастеров",
                "Разбираем магию практических эффектов, живых диалогов и камерной режиссуры на примере ключевых лент рубежа веков.",
                "review",
                """
                <p>Конец девяностых и двухтысячные подарили кинематографу редкий баланс <em>авторского высказывания</em> и большого зрительского кино. В этих фильмах почти нет лишнего визуального шума — каждая сцена работает на характер и напряжение.</p>
                <h2>Секрет долговечности</h2>
                <blockquote>Когда сценарий опирается на конфликт характеров, фильм остаётся актуальным спустя десятилетия.</blockquote>
                <p>Ниже собраны проверенные картины той эпохи с высокими оценками сообщества.</p>
                """,
                Pick(classics, 16),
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
                Pick(sciFi.Skip(1).ToList(), 20),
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
                <ol>
                  <li>Ограниченное пространство и острый дефицит времени.</li>
                  <li>Музыкальная тема, работающая на контрапункте со сценой.</li>
                  <li>Честная загадка, где разгадка лежит на виду с первых минут.</li>
                </ol>
                """,
                Pick(thriller.Count >= 3 ? thriller : detective, 24),
                10
            ),
            (
                "komedii-kotorye-spasayut-budni",
                "Комедии с высоким рейтингом: что включить, когда хочется лёгкости без глупости",
                "Редкие комедийные и семейные картины, которым одинаково верят критики, зрители и редакции киножурналов.",
                "selection",
                """
                <p>Снять умную комедию сложнее, чем серьёзную драму: фальшивая интонация здесь заметна моментально. Мы выбрали фильмы и сериалы каталога с рейтингом выше 7.5, где юмор строится на характерах и ситуациях, а не на шаблонах.</p>
                <blockquote>Хорошая комедия не боится тишины и тонкой иронии вместо громких гэгов.</blockquote>
                <p>Добавьте их в закладки «В планах» — пригодятся в любой загруженный вечер.</p>
                """,
                Pick(comedy.Skip(1).ToList(), 28),
                12
            ),
            (
                "animaciya-ne-tolko-dlya-detej",
                "Анимация для взрослых и всей семьи: от классики до современных мини-сериалов",
                "Почему анимационное кино всё чаще становится главным высказыванием года и побеждает в зрительских топах.",
                "editorial",
                """
                <p>Анимация давно перестала быть жанром с возрастным ограничением. Свобода визуального языка позволяет говорить о взрослении, памяти и мечте так тонко, как редко удаётся игровому кино.</p>
                <h2>С чего начать знакомство</h2>
                <p>Загляните в раздел <a href="/collections?tab=anime">«Подборки → Аниме»</a> или откройте наши фавориты из списка ниже — у каждого из них стабильно высокие оценки зрителей.</p>
                """,
                Pick(animation.Skip(1).ToList(), 32),
                14
            ),
            (
                "sovremennye-serialy-na-odin-vecher",
                "Короткие сериалы и мини-истории, которые реально досмотреть за выходные",
                "Если не хочется подписываться на восемь сезонов вперёд: динамичные шоу с цельным финалом.",
                "news",
                """
                <p>Формат мини-сериала стал золотым стандартом современного стриминга: за шесть–десять эпизодов авторы успевают рассказать законченный роман без провисания в середине.</p>
                <p>В каталоге <strong>«Ракурса»</strong> такие проекты удобно отмечать статусом «Смотрю», чтобы сразу продолжать с нужной серии на главной странице.</p>
                """,
                Pick(topSeries.Skip(2).ToList(), 36),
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
                Pick(drama.Skip(2).ToList(), 40),
                19
            ),
            (
                "novye-relizy-i-kalendar-kataloga",
                "Свежие релизы и громкие премьеры последних лет в нашей коллекции",
                "Какие картины и сериалы последних лет быстрее всего завоевали высокие оценки зрителей.",
                "news",
                """
                <p>Обновляем ориентиры по свежему кино: от неожиданных жанровых хитов до продолжений любимых франшиз. В разделе <a href="/collections?tab=calendar">«Календарь релизов»</a> можно следить за ближайшими премьерами.</p>
                """,
                Pick(recent, 44),
                22
            ),
            (
                "detektivnye-zagadki-s-neozhidannym-finalom",
                "Детективы с двойным дном: истории, которые хочется пересмотреть сразу после титров",
                "Картины и сериалы, где финальный поворот заставляет заново сложить весь пазл.",
                "selection",
                """
                <p>Главная проверка хорошего детектива — желание отмотать его в самое начало уже через минуту после финальной сцены. Все фильмы в этой подборке именно такие.</p>
                <blockquote>Лучшая разгадка та, которая всё время лежала на самом видном месте.</blockquote>
                <p>Осторожнее в комментариях под карточками — используйте отметку «Спойлер», если захотите обсудить концовку с другими зрителями.</p>
                """,
                Pick(detective.Skip(1).ToList(), 48),
                25
            )
        };

        var seedSlugs = seedArticles.Select(s => s.Slug).ToHashSet(StringComparer.OrdinalIgnoreCase);

        // Preserve any custom/user-created articles' covers first so we never collide with them
        foreach (var existing in existingArticles)
        {
            if (!seedSlugs.Contains(existing.Slug) && !string.IsNullOrWhiteSpace(existing.CoverUrl))
                usedCovers.Add(existing.CoverUrl);
        }

        var created = 0;
        var updated = 0;
        foreach (var (slug, title, summary, category, html, linked, daysAgo) in seedArticles)
        {
            if (existingBySlug.TryGetValue(slug, out var existing))
            {
                var changed = false;
                if (string.IsNullOrWhiteSpace(existing.CoverUrl) || usedCovers.Contains(existing.CoverUrl))
                {
                    existing.CoverUrl = PickUniqueCover(linked);
                    changed = true;
                }
                else
                {
                    usedCovers.Add(existing.CoverUrl);
                }

                if (existing.ContentHtml.Contains("Кинотек", StringComparison.OrdinalIgnoreCase) ||
                    existing.Title.Contains("Кинотек", StringComparison.OrdinalIgnoreCase) ||
                    slug == "atlas-oformleniya-zhurnala-rakurs")
                {
                    existing.Title = title;
                    existing.Summary = summary;
                    existing.ContentHtml = html.Trim();
                    existing.UpdatedAt = now;
                    changed = true;
                }

                if (changed) updated++;
                continue;
            }

            var cover = PickUniqueCover(linked);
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

        if (updated > 0)
            await db.SaveChangesAsync(ct);

        if (created > 0 || updated > 0)
            logger.LogInformation("Editorial articles ready: +{Created} created, {Updated} updated with unique covers.", created, updated);
    }

}
