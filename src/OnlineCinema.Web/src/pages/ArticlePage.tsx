import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import DOMPurify from 'dompurify';
import { ArrowLeft } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import { TitleCard } from '../components/TitleCard';
import { PosterImage } from '../components/PosterImage';
import { formatRuDate } from '../utils/date';

const CATEGORY_LABELS: Record<string, string> = {
  editorial: 'Редакция',
  news: 'Новости',
  review: 'Рецензии',
  selection: 'Гиды и подборки',
};

export function ArticlePage() {
  const { slug } = useParams();

  const query = useQuery({
    queryKey: ['article-detail', slug],
    queryFn: () => cinemaApi.getArticle(slug!),
    enabled: Boolean(slug),
  });

  const contentHtml = query.data?.contentHtml ?? '';
  const safeHtml = useMemo(() => {
    if (!contentHtml) return '';
    return DOMPurify.sanitize(contentHtml);
  }, [contentHtml]);

  if (query.isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 animate-pulse space-y-4">
        <div className="h-8 w-3/4 rounded bg-[var(--bg-subtle)]" />
        <div className="h-64 rounded-xl bg-[var(--bg-subtle)]" />
      </div>
    );
  }

  const article = query.data;
  if (!article) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-3">
        <h1 className="font-editorial text-2xl font-semibold">Статья не найдена</h1>
        <Link to="/news" className="text-sm text-[var(--accent)] hover:underline">
          К списку материалов
        </Link>
      </div>
    );
  }

  return (
    <article className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-10">
      <div className="space-y-4">
        <Link to="/news" className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
          <ArrowLeft size={14} /> Все материалы журнала
        </Link>

        <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)] tabular-nums">
          <span className="uppercase tracking-wider font-semibold text-[var(--accent)]">
            {CATEGORY_LABELS[article.category] ?? article.category}
          </span>
          <span>·</span>
          <span>{article.authorName}</span>
          <span>·</span>
          <span>{formatRuDate(article.publishedAt)}</span>
        </div>

        <h1 className="font-editorial text-3xl sm:text-5xl font-semibold leading-tight text-[var(--ink-primary)]">
          {article.title}
        </h1>

        {article.summary && (
          <p className="text-lg text-[var(--ink-secondary)] leading-relaxed max-w-[65ch]">{article.summary}</p>
        )}
      </div>

      {article.coverUrl && (
        <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] aspect-[16/9] max-h-[460px]">
          <PosterImage src={article.coverUrl} alt={article.title} title={article.title} kind="article" eager />
        </div>
      )}

      <div
        className="article-prose max-w-[68ch]"
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />

      {article.linkedTitles.length > 0 && (
        <section className="pt-8 border-t border-[var(--border-subtle)] space-y-4">
          <h2 className="font-editorial text-2xl font-semibold">Упомянутые фильмы и сериалы</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            {article.linkedTitles.map((t, idx) => (
              <TitleCard key={`${t.localId ?? idx}`} item={t} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
