import { useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useInView } from 'react-intersection-observer';
import { MagnifyingGlass, Funnel } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { TitleCard } from '../components/TitleCard';

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [scope, setScope] = useState<'unified' | 'local' | 'manual'>(
    (searchParams.get('scope') as 'unified' | 'local' | 'manual') || 'unified',
  );
  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [kind, setKind] = useState(searchParams.get('kind') ?? '');
  const [genre, setGenre] = useState(searchParams.get('genre') ?? '');
  const [country, setCountry] = useState(searchParams.get('country') ?? '');
  const [minRating, setMinRating] = useState(searchParams.get('minRating') ?? '');
  const [sort, setSort] = useState(searchParams.get('sort') ?? 'popularity');
  const [onlyWatchable, setOnlyWatchable] = useState(searchParams.get('includeAll') !== 'true');

  const { ref: loadMoreRef, inView } = useInView({ rootMargin: '420px' });

  const filtersQuery = useQuery({
    queryKey: ['catalog-filters'],
    queryFn: () => cinemaApi.getFilters(),
  });

  const browseQuery = useInfiniteQuery({
    queryKey: ['catalog-browse', scope, q, kind, genre, country, minRating, sort, onlyWatchable],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      cinemaApi.browseCatalog({
        scope,
        q: q.trim() || undefined,
        kind: kind || undefined,
        genre: genre || undefined,
        country: country || undefined,
        minRating: minRating || undefined,
        sort,
        includeAll: !onlyWatchable ? 'true' : undefined,
        page: pageParam,
        pageSize: 30,
      }),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
  });

  useEffect(() => {
    if (inView && browseQuery.hasNextPage && !browseQuery.isFetchingNextPage) {
      void browseQuery.fetchNextPage();
    }
  }, [inView, browseQuery]);

  function syncUrl(nextQ: string, nextScope: string) {
    const next = new URLSearchParams();
    if (nextQ.trim()) next.set('q', nextQ.trim());
    if (nextScope !== 'unified') next.set('scope', nextScope);
    setSearchParams(next, { replace: true });
  }

  const allItems = browseQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const genresList =
    scope === 'unified' && (filtersQuery.data?.kinoGenres.length ?? 0) > 0
      ? filtersQuery.data!.kinoGenres
      : filtersQuery.data?.localGenres ?? [];
  const countriesList =
    scope === 'unified' && (filtersQuery.data?.kinoCountries.length ?? 0) > 0
      ? filtersQuery.data!.kinoCountries
      : filtersQuery.data?.localCountries ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Каталог кино и сериалов</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            Единый поток из миллиона тайтлов Kino API и авторской коллекции — подгрузка новых карточек при прокрутке.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] self-start">
          {[
            { id: 'unified', label: 'Весь каталог' },
            { id: 'local', label: 'Локальная БД' },
            { id: 'manual', label: 'От редакции' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setScope(opt.id as 'unified' | 'local' | 'manual');
                syncUrl(q, opt.id);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                scope === opt.id
                  ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="surface-card p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <label className="md:col-span-5 flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2">
            <MagnifyingGlass size={18} className="text-[var(--ink-muted)] shrink-0" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                syncUrl(e.target.value, scope);
              }}
              placeholder="Название на русском или в оригинале…"
              className="w-full bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
          </label>

          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            aria-label="Тип"
            className="md:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
          >
            <option value="">Все типы</option>
            <option value="movie">Фильмы</option>
            <option value="series">Сериалы</option>
          </select>

          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            aria-label="Жанр"
            className="md:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
          >
            <option value="">Все жанры</option>
            {genresList.map((g) => (
              <option key={g.name} value={g.name}>
                {g.name.charAt(0).toUpperCase() + g.name.slice(1)}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Сортировка"
            className="md:col-span-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
          >
            <option value="popularity">По популярности</option>
            <option value="rating">По рейтингу</option>
            <option value="year">По году выхода</option>
            <option value="newest">Недавно добавленные</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
            <Funnel size={14} /> Дополнительно:
          </span>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            aria-label="Страна"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
          >
            <option value="">Любая страна</option>
            {countriesList.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            aria-label="Минимальный рейтинг"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
          >
            <option value="">Любой рейтинг</option>
            <option value="6.5">От 6.5</option>
            <option value="7">От 7.0</option>
            <option value="8">От 8.0</option>
            <option value="8.5">От 8.5</option>
          </select>

          {(q || kind || genre || country || minRating) && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                setKind('');
                setGenre('');
                setCountry('');
                setMinRating('');
                syncUrl('', scope);
              }}
              className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
            >
              Сбросить фильтры
            </button>
          )}

          <label className="ml-auto inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyWatchable}
              onChange={(e) => setOnlyWatchable(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Только с доступным просмотром
          </label>
        </div>
      </div>

      {/* Infinite Grid */}
      {browseQuery.isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="space-y-2 animate-pulse">
              <div className="aspect-[2/3] rounded-xl bg-[var(--bg-subtle)]" />
              <div className="h-4 w-3/4 rounded bg-[var(--bg-subtle)]" />
            </div>
          ))}
        </div>
      ) : allItems.length > 0 ? (
        <div className="space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
            {allItems.map((item, idx) => (
              <TitleCard
                key={`${scope}-${item.localId ?? 'ext'}-${item.tmdbId ?? item.kinopoiskId ?? item.imdbId ?? idx}-${idx}`}
                item={item}
              />
            ))}
          </div>

          <div ref={loadMoreRef} className="py-4 flex justify-center">
            {browseQuery.isFetchingNextPage ? (
              <span className="text-sm text-[var(--ink-muted)]">Подгружаем следующие карточки…</span>
            ) : browseQuery.hasNextPage ? (
              <button
                type="button"
                onClick={() => void browseQuery.fetchNextPage()}
                className="btn-press rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                Загрузить ещё
              </button>
            ) : (
              <span className="text-xs text-[var(--ink-muted)]">Показаны все результаты ({allItems.length})</span>
            )}
          </div>
        </div>
      ) : (
        <div className="surface-card p-10 text-center text-sm text-[var(--ink-secondary)]">
          По выбранным параметрам ничего не найдено.
        </div>
      )}
    </div>
  );
}
