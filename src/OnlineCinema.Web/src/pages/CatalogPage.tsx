import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { MagnifyingGlass, Funnel } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { TitleCard } from '../components/TitleCard';

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [mode, setMode] = useState<'local' | 'live'>(searchParams.get('mode') === 'live' ? 'live' : 'local');
  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [kind, setKind] = useState(searchParams.get('kind') ?? '');
  const [genre, setGenre] = useState(searchParams.get('genre') ?? '');
  const [country, setCountry] = useState(searchParams.get('country') ?? '');
  const [source, setSource] = useState(searchParams.get('source') ?? '');
  const [minRating, setMinRating] = useState(searchParams.get('minRating') ?? '');
  const [sort, setSort] = useState(searchParams.get('sort') ?? 'rating');
  const [page, setPage] = useState(1);

  const filtersQuery = useQuery({
    queryKey: ['catalog-filters'],
    queryFn: () => cinemaApi.getFilters(),
  });

  const localQuery = useQuery({
    queryKey: ['catalog-local', q, kind, genre, country, source, minRating, sort, page],
    queryFn: () =>
      cinemaApi.getCatalogTitles({
        q: q.trim() || undefined,
        kind: kind || undefined,
        genre: genre || undefined,
        country: country || undefined,
        source: source || undefined,
        minRating: minRating || undefined,
        sort,
        page,
        pageSize: 24,
      }),
    enabled: mode === 'local',
  });

  const liveQuery = useQuery({
    queryKey: ['catalog-live', q, kind],
    queryFn: () => cinemaApi.liveSearch(q.trim(), kind || undefined),
    enabled: mode === 'live' && q.trim().length >= 2,
  });

  function updateQueryString(nextQ: string, nextMode: 'local' | 'live') {
    const next = new URLSearchParams();
    if (nextQ.trim()) next.set('q', nextQ.trim());
    if (nextMode === 'live') next.set('mode', 'live');
    setSearchParams(next, { replace: true });
  }

  const totalPages = localQuery.data ? Math.max(1, Math.ceil(localQuery.data.total / localQuery.data.pageSize)) : 1;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Каталог кино и сериалов</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            Локальная база PostgreSQL с мгновенным поиском и подтягиванием новых карточек из Kino API.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] self-start">
          <button
            type="button"
            onClick={() => {
              setMode('local');
              updateQueryString(q, 'local');
            }}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
              mode === 'local'
                ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Наш каталог
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('live');
              updateQueryString(q, 'live');
            }}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
              mode === 'live'
                ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Живой поиск Kino API
          </button>
        </div>
      </div>

      {/* Filters bar */}
      <div className="surface-card p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <label className="md:col-span-5 flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2">
            <MagnifyingGlass size={18} className="text-[var(--ink-muted)] shrink-0" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
                updateQueryString(e.target.value, mode);
              }}
              placeholder={mode === 'live' ? 'Введите название для поиска в Kino API…' : 'Поиск по нашему каталогу…'}
              className="w-full bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
          </label>

          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setPage(1);
            }}
            aria-label="Тип контента"
            className="md:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
          >
            <option value="">Все типы</option>
            <option value="movie">Фильмы</option>
            <option value="series">Сериалы</option>
          </select>

          {mode === 'local' && (
            <>
              <select
                value={genre}
                onChange={(e) => {
                  setGenre(e.target.value);
                  setPage(1);
                }}
                aria-label="Жанр"
                className="md:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] capitalize"
              >
                <option value="">Все жанры</option>
                {(filtersQuery.data?.localGenres ?? []).map((g) => (
                  <option key={g.name} value={g.name}>
                    {g.name} ({g.titles})
                  </option>
                ))}
              </select>

              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
                aria-label="Сортировка"
                className="md:col-span-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
              >
                <option value="rating">По рейтингу</option>
                <option value="year">По году выхода</option>
                <option value="views">По просмотрам</option>
                <option value="newest">Недавно добавленные</option>
              </select>
            </>
          )}
        </div>

        {mode === 'local' && (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
              <Funnel size={14} /> Дополнительно:
            </span>
            <select
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setPage(1);
              }}
              aria-label="Страна"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
            >
              <option value="">Любая страна</option>
              {(filtersQuery.data?.localCountries ?? []).map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={minRating}
              onChange={(e) => {
                setMinRating(e.target.value);
                setPage(1);
              }}
              aria-label="Минимальный рейтинг"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
            >
              <option value="">Любой рейтинг</option>
              <option value="7">От 7.0</option>
              <option value="8">От 8.0</option>
              <option value="8.5">От 8.5</option>
            </select>

            <select
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setPage(1);
              }}
              aria-label="Источник"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
            >
              <option value="">Все источники</option>
              <option value="kinoapi">Kino API</option>
              <option value="manual">Добавлены вручную</option>
            </select>
          </div>
        )}
      </div>

      {/* Results */}
      {mode === 'local' ? (
        <div className="space-y-6">
          {localQuery.isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="space-y-2 animate-pulse">
                  <div className="aspect-[2/3] rounded-xl bg-[var(--bg-subtle)]" />
                  <div className="h-4 w-3/4 rounded bg-[var(--bg-subtle)]" />
                </div>
              ))}
            </div>
          ) : localQuery.data && localQuery.data.items.length > 0 ? (
            <>
              <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                Найдено тайтлов: {localQuery.data.total}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
                {localQuery.data.items.map((item) => (
                  <TitleCard key={item.localId ?? item.titleRu} item={item} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 pt-4">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="btn-press rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-sm disabled:opacity-40 cursor-pointer"
                  >
                    Назад
                  </button>
                  <span className="px-3 text-sm text-[var(--ink-secondary)] tabular-nums">
                    {page} из {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="btn-press rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-sm disabled:opacity-40 cursor-pointer"
                  >
                    Вперёд
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="surface-card p-10 text-center space-y-3">
              <p className="text-sm text-[var(--ink-secondary)]">
                По выбранным фильтрам в локальной базе ничего не найдено.
              </p>
              {q.trim().length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('live');
                    updateQueryString(q, 'live');
                  }}
                  className="btn-press rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
                >
                  Искать «{q}» в живой базе Kino API
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {q.trim().length < 2 ? (
            <div className="surface-card p-10 text-center text-sm text-[var(--ink-secondary)]">
              Введите минимум 2 символа в поле поиска выше, чтобы найти фильмы и сериалы во всей базе Kino API.
            </div>
          ) : liveQuery.isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
              ))}
            </div>
          ) : liveQuery.data ? (
            <div className="space-y-8">
              {!liveQuery.data.kinoApiConfigured && (
                <div className="surface-card p-4 text-sm text-[var(--accent)]">
                  Ключ Kino API не настроен на сервере. Добавьте KINO_LIVE_API в .env.
                </div>
              )}
              {liveQuery.data.kinoApi.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
                  {liveQuery.data.kinoApi.map((item, idx) => (
                    <TitleCard
                      key={`live-${item.tmdbId ?? item.kinopoiskId ?? item.imdbId ?? idx}`}
                      item={item}
                    />
                  ))}
                </div>
              ) : (
                <div className="surface-card p-10 text-center text-sm text-[var(--ink-secondary)]">
                  По запросу «{q}» в Kino API ничего не найдено.
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
