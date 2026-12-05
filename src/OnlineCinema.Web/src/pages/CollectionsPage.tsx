import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useInView } from 'react-intersection-observer';
import { motion } from 'motion/react';
import { cinemaApi } from '../api/client';
import { TitleCard } from '../components/TitleCard';
import type { TitleSummary } from '../types/cinema';

const TABS = [
  { slug: 'top250-movies', label: 'Топ-250 фильмов' },
  { slug: 'top250-tv', label: 'Топ-250 сериалов' },
  { slug: 'popular-movies', label: 'Популярные фильмы' },
  { slug: 'popular-tv', label: 'Популярные сериалы' },
  { slug: 'anime', label: 'Аниме' },
  { slug: 'calendar', label: 'Календарь релизов' },
  { slug: 'latest', label: 'Последние релизы' },
];

export function CollectionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initial = searchParams.get('tab') ?? 'top250-movies';
  const [activeTab, setActiveTab] = useState(
    TABS.some((c) => c.slug === initial) ? initial : 'top250-movies',
  );

  const { ref: loadMoreRef, inView } = useInView({ rootMargin: '500px' });

  const query = useInfiniteQuery({
    queryKey: ['collection-infinite', activeTab],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      if (activeTab === 'anime') return cinemaApi.getAnime(pageParam, 24);
      if (activeTab === 'calendar') return cinemaApi.getCalendar(undefined, 24, pageParam);
      return cinemaApi.getCollection(activeTab, pageParam, 20);
    },
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
  });

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    if (inView && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [inView, hasNextPage, isFetchingNextPage, fetchNextPage]);

  function switchTab(slug: string) {
    setActiveTab(slug);
    setSearchParams({ tab: slug }, { replace: true });
  }

  const allItems = useMemo(() => {
    const raw = query.data?.pages.flatMap((p) => p.items) ?? [];
    const seen = new Set<string>();
    const deduped: TitleSummary[] = [];
    for (const item of raw) {
      const key = `${item.kind}:${item.localId ?? item.tmdbId ?? item.kinopoiskId ?? item.imdbId ?? item.titleRu}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
    }
    return deduped;
  }, [query.data]);

  const reportedTotal = query.data?.pages[0]?.total ?? 0;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Подборки, аниме и календарь</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            Прямые тематические ленты Kino API с непрерывной подгрузкой при прокрутке.
          </p>
        </div>
        {allItems.length > 0 && (
          <div className="text-xs font-medium text-[var(--ink-muted)] tabular-nums">
            Показано {allItems.length}
            {reportedTotal > allItems.length ? ` из ${reportedTotal}` : ''}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((col) => {
          const active = activeTab === col.slug;
          return (
            <button
              key={col.slug}
              type="button"
              onClick={() => switchTab(col.slug)}
              className={`relative btn-press rounded-xl px-4 py-2 text-sm font-medium border cursor-pointer ${
                active
                  ? 'text-white border-[var(--ink-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="collections-tab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-[11px] bg-[var(--ink-primary)]"
                />
              )}
              <span className="relative z-10">{col.label}</span>
            </button>
          );
        })}
      </div>

      {(activeTab === 'calendar' || activeTab === 'latest') && (
        <p className="text-xs text-[var(--ink-muted)]">
          Свежие и предстоящие релизы: на странице тайтла доступны описание, актёрский состав и трейлер до появления онлайн-потоков.
        </p>
      )}

      {query.isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
          ))}
        </div>
      ) : allItems.length > 0 ? (
        <div className="space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
            {allItems.map((item, idx) => (
              <TitleCard
                key={`${activeTab}-${item.localId ?? item.tmdbId ?? item.kinopoiskId ?? item.imdbId ?? idx}-${idx}`}
                item={item}
              />
            ))}
          </div>

          <div ref={loadMoreRef} className="py-4 flex justify-center">
            {query.isFetchingNextPage ? (
              <span className="text-sm text-[var(--ink-muted)]">Загружаем продолжение подборки…</span>
            ) : query.hasNextPage ? (
              <button
                type="button"
                onClick={() => void query.fetchNextPage()}
                className="btn-press rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] cursor-pointer"
              >
                Показать ещё
              </button>
            ) : (
              <span className="text-xs text-[var(--ink-muted)]">Показаны все доступные позиции в этом разделе.</span>
            )}
          </div>
        </div>
      ) : (
        <div className="surface-card p-10 text-center text-sm text-[var(--ink-secondary)]">
          Раздел временно пуст.
        </div>
      )}
    </div>
  );
}
