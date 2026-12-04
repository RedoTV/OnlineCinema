import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { cinemaApi } from '../api/client';
import { TitleCard } from '../components/TitleCard';

const COLLECTIONS = [
  { slug: 'top250-movies', label: 'Топ-250 фильмов' },
  { slug: 'top250-tv', label: 'Топ-250 сериалов' },
  { slug: 'popular-movies', label: 'Популярные фильмы' },
  { slug: 'popular-tv', label: 'Популярные сериалы' },
  { slug: 'latest', label: 'Последние релизы' },
];

export function CollectionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initial = searchParams.get('tab') ?? 'top250-movies';
  const [activeTab, setActiveTab] = useState(
    COLLECTIONS.some((c) => c.slug === initial) ? initial : 'top250-movies',
  );
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['collection-page', activeTab, page],
    queryFn: () => cinemaApi.getCollection(activeTab, page, 24),
  });

  function switchTab(slug: string) {
    setActiveTab(slug);
    setPage(1);
    setSearchParams({ tab: slug }, { replace: true });
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div>
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Подборки Кинопоиска и тренды</h1>
        <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
          Нажмите на любую карточку — данные, актёры и сезоны автоматически сохранятся в наш каталог PostgreSQL.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {COLLECTIONS.map((col) => (
          <button
            key={col.slug}
            type="button"
            onClick={() => switchTab(col.slug)}
            className={`btn-press rounded-xl px-4 py-2 text-sm font-medium border cursor-pointer ${
              activeTab === col.slug
                ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
            }`}
          >
            {col.label}
          </button>
        ))}
      </div>

      {query.isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
          ))}
        </div>
      ) : query.data && query.data.items.length > 0 ? (
        <div className="space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-7">
            {query.data.items.map((item, idx) => (
              <TitleCard
                key={`${activeTab}-${item.tmdbId ?? item.kinopoiskId ?? item.imdbId ?? idx}`}
                item={item}
              />
            ))}
          </div>

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-press rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-sm disabled:opacity-40 cursor-pointer"
            >
              Назад
            </button>
            <span className="text-sm text-[var(--ink-secondary)] tabular-nums">Страница {page}</span>
            <button
              type="button"
              disabled={query.data.items.length < 24}
              onClick={() => setPage((p) => p + 1)}
              className="btn-press rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-sm disabled:opacity-40 cursor-pointer"
            >
              Вперёд
            </button>
          </div>
        </div>
      ) : (
        <div className="surface-card p-10 text-center text-sm text-[var(--ink-secondary)]">
          Список подборки временно пуст. Проверьте настройку KINO_LIVE_API.
        </div>
      )}
    </div>
  );
}
