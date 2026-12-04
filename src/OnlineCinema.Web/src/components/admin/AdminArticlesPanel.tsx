import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MagnifyingGlass, PencilSimple, Plus, Trash, X } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../../api/client';
import { RichEditor } from '../RichEditor';
import { PosterImage } from '../PosterImage';
import { MediaDropzone } from './MediaDropzone';
import { formatRuDate } from '../../utils/date';
import type { AdminTitleRow } from '../../types/cinema';

const CATEGORY_LABELS: Record<string, string> = {
  editorial: 'Редакция',
  news: 'Новости',
  review: 'Рецензии',
  selection: 'Гиды и подборки',
};

interface LinkedChip {
  id: number;
  titleRu: string;
}

export function AdminArticlesPanel() {
  const queryClient = useQueryClient();

  const [articleId, setArticleId] = useState<number | null>(null);
  const [artTitle, setArtTitle] = useState('');
  const [artSummary, setArtSummary] = useState('');
  const [artCategory, setArtCategory] = useState('editorial');
  const [artCoverUrl, setArtCoverUrl] = useState<string | null>(null);
  const [artCoverProgress, setArtCoverProgress] = useState<number | null>(null);
  const [artHtml, setArtHtml] = useState('<p>Текст редакционного материала…</p>');
  const [artPublished, setArtPublished] = useState(true);
  const [linkedChips, setLinkedChips] = useState<LinkedChip[]>([]);
  const [artTitleSearch, setArtTitleSearch] = useState('');

  const [listSearch, setListSearch] = useState('');
  const [listCategory, setListCategory] = useState('');

  const artLinkSearchQuery = useQuery({
    queryKey: ['admin-art-link-titles', artTitleSearch.trim()],
    queryFn: () => cinemaApi.adminSearchTitles({ q: artTitleSearch.trim() || undefined, page: 1, pageSize: 20 }),
  });

  const articlesQuery = useQuery({
    queryKey: ['admin-articles'],
    queryFn: () => cinemaApi.getArticles({ page: 1, pageSize: 30 }),
  });

  const saveArticleMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        title: artTitle,
        summary: artSummary,
        contentHtml: artHtml,
        category: artCategory,
        coverUrl: null,
        isPublished: artPublished,
        linkedTitleIds: linkedChips.map((c) => c.id),
      };
      return articleId ? cinemaApi.adminUpdateArticle(articleId, payload) : cinemaApi.adminCreateArticle(payload);
    },
    onSuccess: (saved) => {
      toast.success(articleId ? 'Статья обновлена' : 'Статья опубликована');
      setArticleId(saved.id);
      setArtCoverUrl(saved.coverUrl);
      void queryClient.invalidateQueries({ queryKey: ['admin-articles'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  function resetEditor() {
    setArticleId(null);
    setArtTitle('');
    setArtSummary('');
    setArtCategory('editorial');
    setArtCoverUrl(null);
    setArtHtml('<p>Текст редакционного материала…</p>');
    setArtPublished(true);
    setLinkedChips([]);
  }

  function toggleLinkedTitle(title: AdminTitleRow) {
    setLinkedChips((prev) => {
      if (prev.some((c) => c.id === title.id)) {
        return prev.filter((c) => c.id !== title.id);
      }
      return [...prev, { id: title.id, titleRu: title.titleRu }];
    });
  }

  const filteredArticles = useMemo(() => {
    const items = articlesQuery.data?.items ?? [];
    const term = listSearch.trim().toLowerCase();
    return items.filter((a) => {
      if (listCategory && a.category !== listCategory) return false;
      if (term && !a.title.toLowerCase().includes(term) && !a.summary.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [articlesQuery.data, listSearch, listCategory]);

  const linkedSet = useMemo(() => new Set(linkedChips.map((c) => c.id)), [linkedChips]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 surface-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-editorial text-xl font-semibold">
            {articleId ? `Редактор статьи #${articleId}` : 'Новая статья журнала'}
          </h2>
          {articleId && (
            <button
              type="button"
              onClick={resetEditor}
              className="btn-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
            >
              <Plus size={13} />
              Создать новую
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveArticleMutation.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="sm:col-span-2 space-y-1">
              <span className="font-medium text-[var(--ink-secondary)]">Заголовок *</span>
              <input
                type="text"
                required
                value={artTitle}
                onChange={(e) => setArtTitle(e.target.value)}
                placeholder="Например: Главные триллеры зимы"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[var(--ink-secondary)]">Рубрика</span>
              <select
                value={artCategory}
                onChange={(e) => setArtCategory(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="editorial">Редакция</option>
                <option value="news">Новости</option>
                <option value="review">Рецензии</option>
                <option value="selection">Гиды и подборки</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--ink-secondary)]">Лид / краткое описание</span>
            <input
              type="text"
              value={artSummary}
              onChange={(e) => setArtSummary(e.target.value)}
              placeholder="Короткое вступление для карточки в журнале…"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </label>

          <div className="space-y-1">
            <span className="font-medium text-[var(--ink-secondary)] block">Текст материала</span>
            <RichEditor value={artHtml} onChange={setArtHtml} />
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-[var(--ink-secondary)]">
                Привязанные фильмы и сериалы ({linkedChips.length})
              </span>
              <label className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 focus-within:border-[var(--accent)]">
                <MagnifyingGlass size={13} className="text-[var(--ink-muted)]" />
                <input
                  type="text"
                  value={artTitleSearch}
                  onChange={(e) => setArtTitleSearch(e.target.value)}
                  placeholder="Найти фильм для привязки…"
                  aria-label="Найти фильм для привязки"
                  className="w-44 bg-transparent text-xs rounded px-1 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                />
              </label>
            </div>

            {linkedChips.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {linkedChips.map((chip) => (
                  <span
                    key={chip.id}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--ink-primary)] px-2.5 py-1 text-[11px] font-medium text-white"
                  >
                    <span>{chip.titleRu}</span>
                    <button
                      type="button"
                      onClick={() => setLinkedChips((prev) => prev.filter((x) => x.id !== chip.id))}
                      aria-label={`Отвязать ${chip.titleRu}`}
                      className="rounded-full p-0.5 hover:bg-white/20 cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="admin-scroll flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              {(artLinkSearchQuery.data?.items ?? []).map((t: AdminTitleRow) => {
                const active = linkedSet.has(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleLinkedTitle(t)}
                    className={`rounded-md px-2 py-1 text-[11px] border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-hover)] border-[var(--accent)]/40 font-medium'
                        : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {t.titleRu}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[var(--ink-secondary)]">
              <input type="checkbox" checked={artPublished} onChange={(e) => setArtPublished(e.target.checked)} />
              Опубликована
            </label>

            <button
              type="submit"
              disabled={saveArticleMutation.isPending}
              className="btn-press rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              {articleId ? 'Сохранить статью' : 'Опубликовать'}
            </button>
          </div>

          {articleId && (
            <MediaDropzone
              mode="image"
              aspectClass="aspect-video w-20"
              label="Обложка статьи"
              hint="JPG, PNG, WebP или AVIF — перетащите файл для загрузки"
              previewUrl={artCoverUrl}
              progress={artCoverProgress}
              onFileSelected={async (file) => {
                setArtCoverProgress(0);
                try {
                  const res = await cinemaApi.adminUploadArticleCover(articleId, file, setArtCoverProgress);
                  setArtCoverUrl(res.coverUrl);
                  toast.success('Обложка загружена');
                  void queryClient.invalidateQueries({ queryKey: ['admin-articles'] });
                } catch (err) {
                  toast.error(extractErrorMessage(err));
                } finally {
                  setArtCoverProgress(null);
                }
              }}
            />
          )}
        </form>
      </div>

      <div className="lg:col-span-5 surface-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-editorial text-xl font-semibold">Статьи журнала</h2>
          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
            {filteredArticles.length} из {articlesQuery.data?.total ?? 0}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <label className="flex flex-1 min-w-[160px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 focus-within:border-[var(--accent)]">
            <MagnifyingGlass size={14} className="text-[var(--ink-muted)] shrink-0" />
            <input
              type="text"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              placeholder="Поиск статьи…"
              aria-label="Поиск статьи"
              className="w-full bg-transparent text-xs rounded px-1 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            />
          </label>
          <select
            value={listCategory}
            onChange={(e) => setListCategory(e.target.value)}
            aria-label="Рубрика"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          >
            <option value="">Все рубрики</option>
            <option value="editorial">Редакция</option>
            <option value="news">Новости</option>
            <option value="review">Рецензии</option>
            <option value="selection">Гиды и подборки</option>
          </select>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/45 overflow-hidden">
          <div className="admin-scroll max-h-[540px] overflow-y-auto divide-y divide-[var(--border-subtle)] p-2">
            {filteredArticles.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
                Статей по текущему фильтру не найдено.
              </div>
            ) : (
              filteredArticles.map((a) => (
                <div
                  key={a.id}
                  className={`py-2.5 px-2.5 rounded-lg flex items-center justify-between gap-3 text-xs transition-colors ${
                    articleId === a.id ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-11 w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-subtle)]">
                      <PosterImage src={a.coverUrl} alt={a.title} title={a.title} kind="article" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <Link to={`/news/${a.slug}`} className="font-medium truncate block hover:text-[var(--accent)]">
                        {a.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-muted)] tabular-nums">
                        <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                          {CATEGORY_LABELS[a.category] ?? a.category}
                        </span>
                        <span>· {formatRuDate(a.publishedAt)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      title="Редактировать статью"
                      aria-label={`Редактировать ${a.title}`}
                      onClick={async () => {
                        try {
                          const d = await cinemaApi.getArticle(a.slug);
                          setArticleId(d.id);
                          setArtTitle(d.title);
                          setArtSummary(d.summary);
                          setArtCategory(d.category);
                          setArtCoverUrl(d.coverUrl);
                          setArtHtml(d.contentHtml);
                          setArtPublished(d.isPublished);
                          setLinkedChips(
                            d.linkedTitles
                              .filter((x): x is typeof x & { localId: number } => Boolean(x.localId))
                              .map((x) => ({ id: x.localId, titleRu: x.titleRu })),
                          );
                        } catch (err) {
                          toast.error(extractErrorMessage(err));
                        }
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <PencilSimple size={14} />
                    </button>
                    <button
                      type="button"
                      title="Удалить статью"
                      aria-label={`Удалить ${a.title}`}
                      onClick={async () => {
                        if (!window.confirm(`Удалить статью «${a.title}»?`)) return;
                        try {
                          await cinemaApi.adminDeleteArticle(a.id);
                          toast.success('Статья удалена');
                          if (articleId === a.id) resetEditor();
                          void queryClient.invalidateQueries({ queryKey: ['admin-articles'] });
                          void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
                        } catch (err) {
                          toast.error(extractErrorMessage(err));
                        }
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
