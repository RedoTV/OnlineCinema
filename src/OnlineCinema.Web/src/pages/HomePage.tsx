import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Play, Sparkle, Clock } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { TitleCard } from '../components/TitleCard';
import { PosterImage } from '../components/PosterImage';
import type { TitleSummary } from '../types/cinema';

export function HomePage() {
  const { user } = useAuth();

  const homeQuery = useQuery({
    queryKey: ['home-featured'],
    queryFn: () => cinemaApi.getFeaturedHome(),
  });

  const personalizedQuery = useQuery({
    queryKey: ['home-personalized'],
    queryFn: () => cinemaApi.getPersonalized(),
    enabled: Boolean(user),
  });

  const topMoviesQuery = useQuery({
    queryKey: ['collection', 'top250-movies', 1],
    queryFn: () => cinemaApi.getCollection('top250-movies', 1, 12),
  });

  const popularTvQuery = useQuery({
    queryKey: ['collection', 'popular-tv', 1],
    queryFn: () => cinemaApi.getCollection('popular-tv', 1, 12),
  });

  const articlesQuery = useQuery({
    queryKey: ['home-articles'],
    queryFn: () => cinemaApi.getArticles({ page: 1, pageSize: 3 }),
  });

  const continueQuery = useQuery({
    queryKey: ['continue-watching'],
    queryFn: () => cinemaApi.getContinueWatching(),
    enabled: Boolean(user),
  });

  const spotlight = homeQuery.data?.spotlight ?? topMoviesQuery.data?.items[0] ?? null;
  const catalogItems = homeQuery.data?.catalog ?? [];
  const personalizedItems = personalizedQuery.data ?? [];
  const continueItems = continueQuery.data ?? [];
  const articles = articlesQuery.data?.items ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-12 space-y-14">
      {/* Editorial Spotlight */}
      <section aria-label="Выбор редакции">
        {homeQuery.isLoading && !spotlight ? (
          <div className="surface-card grid grid-cols-1 md:grid-cols-12 gap-8 p-6 sm:p-8 animate-pulse">
            <div className="md:col-span-4 aspect-[2/3] rounded-xl bg-[var(--bg-subtle)]" />
            <div className="md:col-span-8 space-y-4 py-4">
              <div className="h-10 w-3/4 rounded bg-[var(--bg-subtle)]" />
              <div className="h-5 w-1/2 rounded bg-[var(--bg-subtle)]" />
              <div className="h-24 w-full rounded bg-[var(--bg-subtle)]" />
            </div>
          </div>
        ) : spotlight ? (
          <SpotlightHero item={spotlight} />
        ) : (
          <div className="surface-card p-8 text-center space-y-3">
            <h1 className="font-editorial text-3xl font-semibold">Добро пожаловать в Кинотеку</h1>
            <p className="text-sm text-[var(--ink-secondary)] max-w-xl mx-auto">
              Каталог синхронизируется с Kino API или ожидает наполнения в админ-панели.
            </p>
            <div className="pt-2 flex justify-center gap-3">
              <Link
                to="/catalog"
                className="btn-press rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Открыть каталог
              </Link>
              <Link
                to="/collections"
                className="btn-press rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--ink-primary)]"
              >
                Подборки Kino API
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Continue Watching */}
      {user && continueItems.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-editorial text-2xl font-semibold">Продолжить просмотр</h2>
            <Link to="/library" className="text-sm font-medium text-[var(--accent)] hover:underline">
              Вся медиатека
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {continueItems.slice(0, 4).map((c) => {
              const pct = c.durationSeconds > 0 ? Math.min(100, Math.round((c.positionSeconds / c.durationSeconds) * 100)) : 0;
              return (
                <Link
                  key={`${c.titleId}-${c.episodeId ?? 'm'}`}
                  to={`/title/${c.titleId}`}
                  className="surface-card flex items-center gap-3.5 p-3 hover:border-[var(--border-strong)] transition-colors"
                >
                  <div className="h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-subtle)]">
                    <PosterImage src={c.posterUrl} alt={c.titleRu} title={c.titleRu} kind={c.kind} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="truncate text-sm font-medium text-[var(--ink-primary)]">{c.titleRu}</div>
                    <div className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)] tabular-nums">
                      <Clock size={13} />
                      {c.seasonNumber && c.episodeNumber
                        ? `S${String(c.seasonNumber).padStart(2, '0')}·E${String(c.episodeNumber).padStart(2, '0')}`
                        : `${Math.floor(c.positionSeconds / 60)} мин`}
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Personalized */}
      {user && personalizedItems.length > 0 && (
        <ShelfSection
          title="Подобрано для вас"
          subtitle="На основе ваших любимых жанров и высоких оценок"
          to="/library"
          items={personalizedItems.slice(0, 6)}
        />
      )}

      {/* Catalog Shelf */}
      {catalogItems.length > 0 && (
        <ShelfSection
          title="В нашем каталоге"
          subtitle="Популярное кино и сериалы из базы PostgreSQL и редакции"
          to="/catalog"
          items={catalogItems.slice(0, 12)}
        />
      )}

      {/* Top 250 Movies */}
      {topMoviesQuery.data && topMoviesQuery.data.items.length > 0 && (
        <ShelfSection
          title="Топ-250 фильмов"
          subtitle="Мировая классика из живого каталога Kino API"
          to="/collections?tab=top250-movies"
          items={topMoviesQuery.data.items.slice(0, 12)}
        />
      )}

      {/* Tonight Callout */}
      <section className="surface-card flex flex-col md:flex-row items-start md:items-center justify-between gap-6 p-6 sm:p-8 bg-[var(--bg-surface)]">
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">Не знаете, что посмотреть вечером?</h2>
          <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed">
            Создайте совместную комнату с ссылкой для друзей или выберите настроение в пару кликов — алгоритм найдёт
            компромисс до пяти участников с понятным объяснением.
          </p>
        </div>
        <Link
          to="/tonight"
          className="btn-press inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          <Sparkle size={18} weight="fill" />
          Подобрать кино на вечер
        </Link>
      </section>

      {/* Popular TV */}
      {popularTvQuery.data && popularTvQuery.data.items.length > 0 && (
        <ShelfSection
          title="Популярные сериалы"
          subtitle="Сериалы с сезонами, эпизодами и оценками зрителей"
          to="/collections?tab=popular-tv"
          items={popularTvQuery.data.items.slice(0, 12)}
        />
      )}

      {/* Editorial Journal */}
      {articles.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)]">Журнал Кинотеки</h2>
              <p className="mt-0.5 text-sm text-[var(--ink-muted)]">Статьи, рецензии и тематические гиды</p>
            </div>
            <Link to="/news" className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent)] hover:underline">
              Все материалы <ArrowRight size={14} />
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {articles.map((a) => (
              <Link
                key={a.id}
                to={`/news/${a.slug}`}
                className="surface-card overflow-hidden flex flex-col hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="aspect-[16/9] bg-[var(--bg-subtle)] overflow-hidden">
                  <PosterImage src={a.coverUrl} alt={a.title} title={a.title} kind="article" />
                </div>
                <div className="p-4 space-y-2 flex-1">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--accent)]">
                    {a.category}
                  </div>
                  <h3 className="font-editorial text-lg font-semibold leading-snug">{a.title}</h3>
                  {a.summary && <p className="text-xs text-[var(--ink-secondary)] line-clamp-2">{a.summary}</p>}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function SpotlightHero({ item }: { item: TitleSummary }) {
  const rating = item.kinopoiskRating ?? item.imdbRating ?? (item.localRatingCount > 0 ? item.localRatingAvg : null);

  return (
    <div className="surface-card overflow-hidden">
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] tabular-nums">
              <span className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 text-[var(--ink-primary)]">
                {item.kind === 'series' ? 'Сериал' : 'Фильм'}
              </span>
              {item.releaseYear && <span>{item.releaseYear}</span>}
              {item.runtimeMinutes && (
                <>
                  <span>·</span>
                  <span>{item.runtimeMinutes} мин</span>
                </>
              )}
              {item.genres.slice(0, 3).map((g) => (
                <span key={g} className="text-[var(--ink-muted)]">
                  · {g}
                </span>
              ))}
            </div>

            <h1 className="font-editorial text-3xl sm:text-5xl font-semibold text-[var(--ink-primary)] leading-[1.08]">
              {item.titleRu}
            </h1>

            {item.titleOriginal && <p className="text-sm text-[var(--ink-muted)]">{item.titleOriginal}</p>}

            {item.shortDescription && (
              <p className="text-[16px] leading-relaxed text-[var(--ink-secondary)] max-w-[62ch]">
                {item.shortDescription}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            {item.localId ? (
              <Link
                to={`/title/${item.localId}`}
                className="btn-press inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <Play size={16} weight="fill" />
                Открыть карточку и смотреть
              </Link>
            ) : (
              <Link
                to="/catalog"
                className="btn-press inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Перейти в каталог
              </Link>
            )}

            <div className="flex items-center gap-4 text-sm tabular-nums">
              {item.kinopoiskRating && (
                <div>
                  <span className="text-[var(--ink-muted)] text-xs block">Кинопоиск</span>
                  <span className="font-semibold text-[var(--rating-kp)]">{item.kinopoiskRating.toFixed(1)}</span>
                </div>
              )}
              {item.imdbRating && (
                <div>
                  <span className="text-[var(--ink-muted)] text-xs block">IMDb</span>
                  <span className="font-semibold text-[var(--ink-primary)]">{item.imdbRating.toFixed(1)}</span>
                </div>
              )}
              {!item.kinopoiskRating && !item.imdbRating && rating && (
                <div>
                  <span className="text-[var(--ink-muted)] text-xs block">Рейтинг</span>
                  <span className="font-semibold text-[var(--ink-primary)]">{rating.toFixed(1)}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[280px] lg:min-h-[420px] bg-[var(--bg-subtle)] border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)]">
          <PosterImage
            src={item.backdropUrl ?? item.posterUrl}
            fallbackSrc={item.posterUrl}
            alt={item.titleRu}
            title={item.titleRu}
            subtitle={item.titleOriginal}
            year={item.releaseYear}
            kind={item.kind}
            eager
          />
        </div>
      </div>
    </div>
  );
}

function ShelfSection({
  title,
  subtitle,
  to,
  items,
}: {
  title: string;
  subtitle: string;
  to: string;
  items: TitleSummary[];
}) {
  return (
    <section className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)]">{title}</h2>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">{subtitle}</p>
        </div>
        <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-[var(--accent)] hover:underline">
          Все <ArrowRight size={14} />
        </Link>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
        {items.map((item, idx) => (
          <TitleCard
            key={`${item.localId ?? 'k'}-${item.tmdbId ?? item.kinopoiskId ?? item.imdbId ?? idx}`}
            item={item}
          />
        ))}
      </div>
    </section>
  );
}
