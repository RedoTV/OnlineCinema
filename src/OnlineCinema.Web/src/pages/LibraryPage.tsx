import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useInView } from 'react-intersection-observer';
import { Clock, MagnifyingGlass, Trash } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { TitleCard } from '../components/TitleCard';
import { PosterImage } from '../components/PosterImage';
import type { LibraryStatus } from '../types/cinema';

const TABS: { id: string; label: string }[] = [
  { id: '', label: 'Вся медиатека' },
  { id: 'Watching', label: 'Смотрю' },
  { id: 'Planned', label: 'В планах' },
  { id: 'Completed', label: 'Просмотрено' },
  { id: 'Favorite', label: 'Избранное' },
  { id: 'Ratings', label: 'Мои оценки' },
];

const STATUS_LABELS: { value: LibraryStatus; label: string }[] = [
  { value: 'Watching', label: 'Смотрю' },
  { value: 'Planned', label: 'В планах' },
  { value: 'Completed', label: 'Просмотрено' },
  { value: 'Favorite', label: 'Избранное' },
];

export function LibraryPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<string>('');
  const [kind, setKind] = useState<string>('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('updated');

  const { ref: loadMoreRef, inView } = useInView({ rootMargin: '320px' });

  const libQuery = useInfiniteQuery({
    queryKey: ['user-library-full', tab, kind, q, sort],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      cinemaApi.getLibrary({
        status: tab && tab !== 'Ratings' ? tab : undefined,
        kind: kind || undefined,
        q: q.trim() || undefined,
        sort,
        page: pageParam,
        pageSize: 24,
      }),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (inView && libQuery.hasNextPage && !libQuery.isFetchingNextPage) {
      void libQuery.fetchNextPage();
    }
  }, [inView, libQuery]);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <h1 className="font-editorial text-3xl font-semibold">Личная медиатека</h1>
        <p className="text-sm text-[var(--ink-secondary)]">
          Войдите в аккаунт, чтобы вести списки «Смотрю», «В планах», «Просмотрено», ставить оценки и сохранять прогресс.
        </p>
        <Link to="/login" className="btn-press inline-block rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-medium text-white">
          Войти
        </Link>
      </div>
    );
  }

  const firstPage = libQuery.data?.pages[0];
  const stats = firstPage?.stats;
  const continueWatching = firstPage?.continueWatching ?? [];
  const items = libQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const ratings = firstPage?.ratings ?? [];

  async function changeStatus(titleId: number, status: LibraryStatus) {
    await cinemaApi.setStatus(titleId, status);
    toast.success('Статус обновлён');
    void queryClient.invalidateQueries({ queryKey: ['user-library-full'] });
  }

  async function removeFromLibrary(titleId: number) {
    await cinemaApi.removeStatus(titleId);
    toast('Удалено из списка');
    void queryClient.invalidateQueries({ queryKey: ['user-library-full'] });
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Моя медиатека</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Ваша коллекция фильмов, сериалов, оценок и незавершённых просмотров.
          </p>
        </div>
        <Link
          to="/catalog"
          className="btn-press self-start rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          Пополнить из каталога
        </Link>
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
          <div className="surface-card p-4">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">В коллекции</div>
            <div className="text-2xl font-semibold mt-1">{stats.totalItems}</div>
            <div className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Смотрю: {stats.watchingCount} · В планах: {stats.plannedCount}
            </div>
          </div>
          <div className="surface-card p-4">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Просмотрено</div>
            <div className="text-2xl font-semibold mt-1">{stats.completedCount}</div>
            <div className="text-xs text-[var(--ink-secondary)] mt-0.5">Избранного: {stats.favoriteCount}</div>
          </div>
          <div className="surface-card p-4">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Оценки</div>
            <div className="text-2xl font-semibold mt-1">{stats.ratedCount}</div>
            <div className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Средняя: {stats.avgRating > 0 ? stats.avgRating.toFixed(1) : '—'}
            </div>
          </div>
          <div className="surface-card p-4">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">Время просмотра</div>
            <div className="text-2xl font-semibold mt-1">{stats.estimatedHoursWatched} ч</div>
            <div className="text-xs text-[var(--ink-secondary)] mt-0.5">По завершённым тайтлам</div>
          </div>
        </div>
      )}

      {/* Continue Watching */}
      {continueWatching.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl font-semibold">Продолжить просмотр</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {continueWatching.map((c) => {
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

      {/* Tabs + Controls */}
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.id || 'all'}
              type="button"
              onClick={() => setTab(t.id)}
              className={`btn-press rounded-xl px-4 py-2 text-sm font-medium border cursor-pointer ${
                tab === t.id
                  ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab !== 'Ratings' && (
          <div className="surface-card p-3.5 flex flex-wrap items-center gap-3">
            <label className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5">
              <MagnifyingGlass size={16} className="text-[var(--ink-muted)]" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Поиск в моей библиотеке…"
                className="w-full bg-transparent text-sm focus:outline-none"
              />
            </label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
            >
              <option value="">Фильмы и сериалы</option>
              <option value="movie">Только фильмы</option>
              <option value="series">Только сериалы</option>
            </select>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
            >
              <option value="updated">По дате обновления</option>
              <option value="rating">По оценке</option>
              <option value="year">По году выхода</option>
              <option value="title">По алфавиту</option>
            </select>
          </div>
        )}
      </div>

      {/* Grid */}
      {libQuery.isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 animate-pulse">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] rounded-xl bg-[var(--bg-subtle)]" />
          ))}
        </div>
      ) : tab === 'Ratings' ? (
        ratings.length === 0 ? (
          <div className="surface-card p-10 text-center text-sm text-[var(--ink-muted)]">
            Вы пока не поставили ни одной оценки.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-7">
            {ratings.map((r) => (
              <div key={r.titleId} className="space-y-1.5">
                <TitleCard item={r.title} />
                <div className="text-xs font-semibold text-[var(--accent)] tabular-nums">
                  Ваша оценка: {r.score}/10
                </div>
              </div>
            ))}
          </div>
        )
      ) : items.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <p className="text-sm text-[var(--ink-secondary)]">В выбранной категории пока пусто.</p>
          <Link to="/catalog" className="inline-block text-sm font-medium text-[var(--accent)] hover:underline">
            Открыть каталог
          </Link>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-7">
            {items.map((entry) => (
              <div key={entry.titleId} className="space-y-2">
                <TitleCard item={entry.title} />
                <div className="flex items-center gap-1.5">
                  <select
                    value={entry.status}
                    onChange={(e) => void changeStatus(entry.titleId, e.target.value as LibraryStatus)}
                    aria-label="Статус"
                    className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--ink-secondary)]"
                  >
                    {STATUS_LABELS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void removeFromLibrary(entry.titleId)}
                    title="Убрать из списка"
                    aria-label="Убрать из списка"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                  >
                    <Trash size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div ref={loadMoreRef} className="py-4 flex justify-center">
            {libQuery.isFetchingNextPage && (
              <span className="text-sm text-[var(--ink-muted)]">Загружаем ещё…</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
