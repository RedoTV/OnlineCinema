import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Play, Sparkle, Clock } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { TitleCard } from '../components/TitleCard';
import type { TitleSummary } from '../types/cinema';

export function HomePage() {
  const { user } = useAuth();

  const homeQuery = useQuery({
    queryKey: ['home-featured'],
    queryFn: () => cinemaApi.getFeaturedHome(),
  });

  const topMoviesQuery = useQuery({
    queryKey: ['collection', 'top250-movies', 1],
    queryFn: () => cinemaApi.getCollection('top250-movies', 1, 12),
  });

  const popularTvQuery = useQuery({
    queryKey: ['collection', 'popular-tv', 1],
    queryFn: () => cinemaApi.getCollection('popular-tv', 1, 12),
  });

  const continueQuery = useQuery({
    queryKey: ['continue-watching'],
    queryFn: () => cinemaApi.getContinueWatching(),
    enabled: Boolean(user),
  });

  const spotlight = homeQuery.data?.spotlight ?? topMoviesQuery.data?.items[0] ?? null;
  const catalogItems = homeQuery.data?.catalog ?? [];
  const continueItems = continueQuery.data ?? [];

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
              Каталог синхронизируется с Kino API или ожидает ручного наполнения в админ-панели.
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
            <Link to="/profile" className="text-sm font-medium text-[var(--accent)] hover:underline">
              История в профиле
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
                    {c.posterUrl && <img src={c.posterUrl} alt="" className="h-full w-full object-cover" />}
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

      {/* Local Catalog Shelf */}
      {catalogItems.length > 0 && (
        <ShelfSection
          title="В нашем каталоге"
          subtitle="Материалы из PostgreSQL: импортированные из Kino API и добавленные редакцией"
          to="/catalog"
          items={catalogItems.slice(0, 12)}
        />
      )}

      {/* KinoAPI Top 250 Movies */}
      {topMoviesQuery.data && topMoviesQuery.data.items.length > 0 && (
        <ShelfSection
          title="Топ-250 фильмов"
          subtitle="Мировая классика из живого каталога Kino API"
          to="/collections?tab=top250-movies"
          items={topMoviesQuery.data.items.slice(0, 12)}
        />
      )}

      {/* Tonight Editorial Callout */}
      <section className="surface-card flex flex-col md:flex-row items-start md:items-center justify-between gap-6 p-6 sm:p-8 bg-[var(--bg-surface)]">
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">Не знаете, что посмотреть вечером?</h2>
          <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed">
            Укажите настроение, длительность и пожелания компании до пяти человек — алгоритм подберёт фильмы и сериалы
            с прозрачным объяснением каждого совпадения.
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

      {/* KinoAPI Popular Series */}
      {popularTvQuery.data && popularTvQuery.data.items.length > 0 && (
        <ShelfSection
          title="Популярные сериалы"
          subtitle="Сериалы с сезонами, эпизодами и оценками зрителей"
          to="/collections?tab=popular-tv"
          items={popularTvQuery.data.items.slice(0, 12)}
        />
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
                <span key={g} className="capitalize text-[var(--ink-muted)]">
                  · {g}
                </span>
              ))}
            </div>

            <h1 className="font-editorial text-3xl sm:text-5xl font-semibold text-[var(--ink-primary)] leading-[1.08]">
              {item.titleRu}
            </h1>

            {item.titleOriginal && (
              <p className="text-sm text-[var(--ink-muted)]">{item.titleOriginal}</p>
            )}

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
          {item.backdropUrl || item.posterUrl ? (
            <img
              src={item.backdropUrl ?? item.posterUrl ?? ''}
              alt={item.titleRu}
              className="h-full w-full object-cover"
            />
          ) : null}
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
        <Link
          to={to}
          className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-[var(--accent)] hover:underline"
        >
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
