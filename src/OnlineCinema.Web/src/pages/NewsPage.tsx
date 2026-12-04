import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useInView } from 'react-intersection-observer';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { PosterImage } from '../components/PosterImage';
import { formatRuDate } from '../utils/date';

const CATEGORIES = [
  { id: '', label: 'Все материалы' },
  { id: 'news', label: 'Новости' },
  { id: 'review', label: 'Рецензии' },
  { id: 'editorial', label: 'Редакция' },
  { id: 'selection', label: 'Гиды и подборки' },
];

export function NewsPage() {
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const { ref: loadMoreRef, inView } = useInView({ rootMargin: '320px' });

  const query = useInfiniteQuery({
    queryKey: ['articles-list', category, q],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      cinemaApi.getArticles({
        category: category || undefined,
        q: q.trim() || undefined,
        page: pageParam,
        pageSize: 12,
      }),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

  useEffect(() => {
    if (inView && query.hasNextPage && !query.isFetchingNextPage) {
      void query.fetchNextPage();
    }
  }, [inView, query]);

  const articles = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div>
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Журнал Кинотеки</h1>
        <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
          Редакционные статьи, разборы премьер и тематические гиды со ссылками на фильмы.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id || 'all'}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`btn-press rounded-xl px-3.5 py-1.5 text-xs font-medium border cursor-pointer ${
                category === c.id
                  ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs sm:w-64">
          <MagnifyingGlass size={15} className="text-[var(--ink-muted)]" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Поиск по статьям…"
            className="w-full bg-transparent focus:outline-none"
          />
        </label>
      </div>

      {query.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-pulse">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="surface-card h-64 bg-[var(--bg-subtle)]" />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--ink-secondary)]">
          Пока в журнале нет опубликованных материалов. Редакторы могут добавлять статьи в Админке.
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {articles.map((a) => (
              <Link
                key={a.id}
                to={`/news/${a.slug}`}
                className="surface-card overflow-hidden flex flex-col hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="aspect-[16/9] bg-[var(--bg-subtle)] overflow-hidden">
                  <PosterImage src={a.coverUrl} alt={a.title} title={a.title} kind="article" />
                </div>
                <div className="p-5 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[var(--accent)]">
                      <span>{a.category}</span>
                      <span className="text-[var(--ink-muted)] tabular-nums">
                        {formatRuDate(a.publishedAt)}
                      </span>
                    </div>
                    <h2 className="font-editorial text-xl font-semibold leading-snug text-[var(--ink-primary)]">
                      {a.title}
                    </h2>
                    {a.summary && <p className="text-xs text-[var(--ink-secondary)] line-clamp-3">{a.summary}</p>}
                  </div>
                  <div className="pt-2 text-xs text-[var(--ink-muted)]">Автор: {a.authorName}</div>
                </div>
              </Link>
            ))}
          </div>

          <div ref={loadMoreRef} className="py-4 flex justify-center">
            {query.isFetchingNextPage && <span className="text-sm text-[var(--ink-muted)]">Загружаем ещё статьи…</span>}
          </div>
        </div>
      )}
    </div>
  );
}
