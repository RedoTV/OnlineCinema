import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowsClockwise,
  CaretLeft,
  CaretRight,
  DownloadSimple,
  Eye,
  EyeSlash,
  MagnifyingGlass,
  PencilSimple,
  Trash,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { RichEditor } from '../components/RichEditor';
import { PosterImage } from '../components/PosterImage';
import { AdminTitleStudio } from '../components/admin/AdminTitleStudio';
import { AdminAnalyticsDashboard } from '../components/admin/AdminAnalyticsDashboard';
import {
  detailToFormState,
  EMPTY_TITLE_FORM,
  type TitleFormState,
} from '../components/admin/adminTitleForm';
import { MediaDropzone } from '../components/admin/MediaDropzone';
import { formatRuDate } from '../utils/date';
import type { AdminTitleRow, TitleDetail, TitleSummary } from '../types/cinema';

type AdminTab = 'sync' | 'manual' | 'analytics' | 'articles' | 'directories' | 'moderation';
const VALID_ADMIN_TABS = new Set<AdminTab>(['sync', 'manual', 'analytics', 'articles', 'directories', 'moderation']);

interface AdminCommentRow {
  id: number;
  titleId: number;
  titleRu: string;
  username: string;
  displayName: string;
  body: string;
  isHidden: boolean;
  createdAt: string;
}

interface AdminUserRow {
  id: number;
  username: string;
  email: string;
  displayName: string;
  role: string;
}

interface SyncStatusDto {
  totalTitles: number;
  cacheEntries: number;
  cursor: string | null;
  lastSyncedAt: string | null;
  lastBatchCount: number;
  totalSyncedTitles: number;
  metrics: {
    configured: boolean;
    cacheHitsL1: number;
    cacheHitsL2: number;
    upstreamRequests: number;
    coalescedHits: number;
    rateLimit429Count: number;
  };
}

export function AdminPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const urlTab = searchParams.get('tab') as AdminTab | null;
  const tab: AdminTab = urlTab && VALID_ADMIN_TABS.has(urlTab) ? urlTab : 'sync';
  const setTab = (next: AdminTab) => {
    const updated = new URLSearchParams(searchParams);
    if (next === 'sync') updated.delete('tab');
    else updated.set('tab', next);
    setSearchParams(updated, { replace: true });
  };

  // KinoAPI search & batch
  const [kinoQuery, setKinoQuery] = useState('');
  const [kinoResults, setKinoResults] = useState<TitleSummary[]>([]);
  const [kinoSearching, setKinoSearching] = useState(false);
  const [batchSlug, setBatchSlug] = useState('top250-movies');
  const [batchCount, setBatchCount] = useState(5);

  // Admin Catalog Search & Filters
  const [adminQ, setAdminQ] = useState('');
  const [adminKindFilter, setAdminKindFilter] = useState('');
  const [adminSourceFilter, setAdminSourceFilter] = useState('');
  const [adminPublishedFilter, setAdminPublishedFilter] = useState<string>('');
  const [adminPage, setAdminPage] = useState(1);

  // Manual CRUD & Series Editor
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<TitleFormState>(EMPTY_TITLE_FORM);
  const [selectedTitleDetail, setSelectedTitleDetail] = useState<TitleDetail | null>(null);

  // Articles CRUD
  const [articleId, setArticleId] = useState<number | null>(null);
  const [artTitle, setArtTitle] = useState('');
  const [artSummary, setArtSummary] = useState('');
  const [artCategory, setArtCategory] = useState('editorial');
  const [artCoverUrl, setArtCoverUrl] = useState<string | null>(null);
  const [artCoverProgress, setArtCoverProgress] = useState<number | null>(null);
  const [artHtml, setArtHtml] = useState('<p>Текст редакционного материала…</p>');
  const [artPublished, setArtPublished] = useState(true);
  const [artLinkedIds, setArtLinkedIds] = useState<number[]>([]);
  const [artTitleSearch, setArtTitleSearch] = useState('');

  // Directories
  const [newGenre, setNewGenre] = useState('');
  const [newPersonName, setNewPersonName] = useState('');
  const [newPersonEn, setNewPersonEn] = useState('');

  const isStaff = user?.role === 'Admin' || user?.role === 'Moderator';

  const dashQuery = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => cinemaApi.adminDashboard(),
    enabled: isStaff,
  });

  const syncQuery = useQuery<SyncStatusDto>({
    queryKey: ['admin-sync-status'],
    queryFn: () => cinemaApi.adminSyncStatus(),
    enabled: isStaff && tab === 'sync',
  });

  const adminTitlesQuery = useQuery({
    queryKey: ['admin-local-titles', adminQ.trim(), adminKindFilter, adminSourceFilter, adminPublishedFilter, adminPage],
    queryFn: () =>
      cinemaApi.adminSearchTitles({
        q: adminQ.trim() || undefined,
        kind: adminKindFilter || undefined,
        source: adminSourceFilter || undefined,
        published: adminPublishedFilter === '' ? undefined : adminPublishedFilter === 'true',
        page: adminPage,
        pageSize: 15,
      }),
    enabled: isStaff && tab === 'manual',
  });

  const artLinkSearchQuery = useQuery({
    queryKey: ['admin-art-link-titles', artTitleSearch.trim()],
    queryFn: () => cinemaApi.adminSearchTitles({ q: artTitleSearch.trim() || undefined, page: 1, pageSize: 20 }),
    enabled: isStaff && tab === 'articles',
  });

  const articlesQuery = useQuery({
    queryKey: ['admin-articles'],
    queryFn: () => cinemaApi.getArticles({ page: 1, pageSize: 50 }),
    enabled: isStaff && tab === 'articles',
  });

  const genresQuery = useQuery({
    queryKey: ['admin-genres'],
    queryFn: () => cinemaApi.adminGenres(),
    enabled: isStaff && tab === 'directories',
  });

  const peopleQuery = useQuery({
    queryKey: ['admin-people'],
    queryFn: () => cinemaApi.adminPeople(),
    enabled: isStaff && tab === 'directories',
  });

  const commentsQuery = useQuery<AdminCommentRow[]>({
    queryKey: ['admin-comments'],
    queryFn: () => cinemaApi.adminComments(),
    enabled: isStaff && tab === 'moderation',
  });

  const usersQuery = useQuery<AdminUserRow[]>({
    queryKey: ['admin-users'],
    queryFn: () => cinemaApi.adminUsers(),
    enabled: user?.role === 'Admin' && tab === 'moderation',
  });

  const cursorSyncMutation = useMutation({
    mutationFn: () => cinemaApi.adminSyncChanges(),
    onSuccess: (res) => {
      toast.success(`Синхронизация по курсору завершена: обновлено ${res.updatedCount} карточек`);
      void queryClient.invalidateQueries({ queryKey: ['admin-sync-status'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const bulkSyncMutation = useMutation({
    mutationFn: (kind: 'movie' | 'series') => cinemaApi.adminSyncBulk({ kind, pages: 3 }),
    onSuccess: (res) => {
      toast.success(`Добавлено/обновлено карточек: ${res.added}`);
      void queryClient.invalidateQueries({ queryKey: ['admin-sync-status'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const batchImportMutation = useMutation({
    mutationFn: () =>
      cinemaApi.adminImportCollection({
        collectionSlug: batchSlug,
        count: batchCount,
        importEpisodes: true,
      }),
    onSuccess: (res) => {
      toast.success(`Импортировано из ${batchSlug}: ${res.importedCount} из ${res.requested}`);
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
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
        linkedTitleIds: artLinkedIds,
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

  function applyTitleDetailToForm(detail: TitleDetail) {
    setEditingId(detail.id);
    setSelectedTitleDetail(detail);
    setForm(detailToFormState(detail));
    const updated = new URLSearchParams(searchParams);
    updated.delete('edit');
    updated.set('tab', 'manual');
    setSearchParams(updated, { replace: true });
  }

  const editParam = searchParams.get('edit');
  useEffect(() => {
    const id = Number(editParam);
    if (!isStaff || !editParam || !Number.isFinite(id) || id <= 0) return;
    let cancelled = false;
    void cinemaApi.getTitle(id).then((detail) => {
      if (cancelled) return;
      setEditingId(detail.id);
      setSelectedTitleDetail(detail);
      setForm(detailToFormState(detail));
      setSearchParams({ tab: 'manual' }, { replace: true });
    });
    return () => {
      cancelled = true;
    };
  }, [editParam, isStaff, setSearchParams]);

  if (!isStaff) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-3">
        <h1 className="font-editorial text-2xl font-semibold">Доступ ограничен</h1>
        <p className="text-sm text-[var(--ink-secondary)]">Панель управления доступна администраторам и модераторам.</p>
        <Link to="/login" className="text-sm font-medium text-[var(--accent)] hover:underline">
          Войти
        </Link>
      </div>
    );
  }

  async function searchKino(e: FormEvent) {
    e.preventDefault();
    if (kinoQuery.trim().length < 2) return;
    setKinoSearching(true);
    try {
      const res = await cinemaApi.liveSearch(kinoQuery.trim());
      setKinoResults(res.kinoApi);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setKinoSearching(false);
    }
  }

  async function importSingleKino(item: TitleSummary) {
    const source = item.tmdbId ? 'tmdb' : item.kinopoiskId ? 'kinopoisk' : item.imdbId ? 'imdb' : null;
    const extId = item.tmdbId?.toString() ?? item.kinopoiskId?.toString() ?? item.imdbId ?? null;
    if (!source || !extId) return;
    try {
      const saved = await cinemaApi.adminImportKino({
        source,
        externalId: extId,
        kind: item.kind,
        importEpisodes: true,
        forceRefresh: true,
      });
      toast.success(`Импортирован тайтл «${saved.titleRu}»`);
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  }

  async function loadIntoEditor(id: number) {
    try {
      const detail = await cinemaApi.getTitle(id);
      applyTitleDetailToForm(detail);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Не удалось загрузить карточку'));
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Управление платформой</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            Синхронизация Kino API, ручной каталог, журнал, справочники и модерация.
          </p>
        </div>

        <div className="flex flex-wrap rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] self-start">
          {[
            { id: 'sync', label: 'Синхронизация Kino API' },
            { id: 'manual', label: 'Каталог и медиа' },
            { id: 'analytics', label: 'Аналитика' },
            { id: 'articles', label: 'Журнал' },
            { id: 'directories', label: 'Справочники' },
            { id: 'moderation', label: 'Модерация' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as AdminTab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                tab === t.id ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {dashQuery.data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
          <div className="surface-card p-4">
            <div className="text-[11px] uppercase text-[var(--ink-muted)]">Всего тайтлов в БД</div>
            <div className="text-2xl font-semibold mt-1">{dashQuery.data.totalTitles}</div>
          </div>
          <div className="surface-card p-4">
            <div className="text-[11px] uppercase text-[var(--ink-muted)]">Kino API / Ручных</div>
            <div className="text-2xl font-semibold mt-1">
              {dashQuery.data.kinoTitles} / {dashQuery.data.manualTitles}
            </div>
          </div>
          <div className="surface-card p-4">
            <div className="text-[11px] uppercase text-[var(--ink-muted)]">Статьи / Комментарии</div>
            <div className="text-2xl font-semibold mt-1">
              {dashQuery.data.articlesCount} / {dashQuery.data.commentsCount}
            </div>
          </div>
          <div className="surface-card p-4">
            <div className="text-[11px] uppercase text-[var(--ink-muted)]">Пользователи</div>
            <div className="text-2xl font-semibold mt-1">{dashQuery.data.usersCount}</div>
          </div>
        </div>
      )}

      {/* TAB 1: SYNC & IMPORT */}
      {tab === 'sync' && (
        <div className="space-y-6">
          {syncQuery.data && (
            <div className="surface-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-editorial text-xl font-semibold">Телеметрия Anti-DDoS и Cursor Sync</h2>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5 tabular-nums">
                    L1 кеш: {syncQuery.data.metrics.cacheHitsL1} · L2 PostgreSQL кеш: {syncQuery.data.metrics.cacheHitsL2} ({syncQuery.data.cacheEntries} записей) · Coalesced: {syncQuery.data.metrics.coalescedHits} · Upstream: {syncQuery.data.metrics.upstreamRequests} · 429: {syncQuery.data.metrics.rateLimit429Count}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={cursorSyncMutation.isPending}
                    onClick={() => cursorSyncMutation.mutate()}
                    className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
                  >
                    <ArrowsClockwise size={15} />
                    {cursorSyncMutation.isPending ? 'Синхронизация…' : 'Синхронизировать изменения'}
                  </button>
                  <button
                    type="button"
                    disabled={bulkSyncMutation.isPending}
                    onClick={() => bulkSyncMutation.mutate('movie')}
                    className="btn-press rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    +150 фильмов (3 запроса)
                  </button>
                  <button
                    type="button"
                    disabled={bulkSyncMutation.isPending}
                    onClick={() => bulkSyncMutation.mutate('series')}
                    className="btn-press rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    +150 сериалов (3 запроса)
                  </button>
                </div>
              </div>
              {syncQuery.data.lastSyncedAt && (
                <div className="text-xs text-[var(--ink-secondary)] tabular-nums">
                  Последняя синхронизация: {new Date(syncQuery.data.lastSyncedAt).toLocaleString('ru-RU')} · Обновлено: {syncQuery.data.lastBatchCount}
                </div>
              )}
            </div>
          )}

          <div className="surface-card p-5 space-y-4">
            <h2 className="font-editorial text-xl font-semibold">Импорт из подборок Kino API</h2>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={batchSlug}
                onChange={(e) => setBatchSlug(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="top250-movies">Топ-250 фильмов</option>
                <option value="top250-tv">Топ-250 сериалов</option>
                <option value="popular-movies">Популярные фильмы</option>
                <option value="popular-tv">Популярные сериалы</option>
              </select>
              <input
                type="number"
                min={1}
                max={20}
                value={batchCount}
                onChange={(e) => setBatchCount(Number(e.target.value))}
                className="w-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm tabular-nums"
              />
              <button
                type="button"
                disabled={batchImportMutation.isPending}
                onClick={() => batchImportMutation.mutate()}
                className="btn-press inline-flex items-center gap-2 rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
              >
                <DownloadSimple size={16} />
                {batchImportMutation.isPending ? 'Импортируем…' : 'Импортировать подборку'}
              </button>
            </div>
          </div>

          <div className="surface-card p-5 space-y-4">
            <h2 className="font-editorial text-xl font-semibold">Точечный поиск и импорт</h2>
            <form onSubmit={searchKino} className="flex gap-3">
              <label className="flex flex-1 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2">
                <MagnifyingGlass size={16} className="text-[var(--ink-muted)]" />
                <input
                  type="text"
                  value={kinoQuery}
                  onChange={(e) => setKinoQuery(e.target.value)}
                  placeholder="Найти фильм или сериал в Kino API…"
                  className="w-full bg-transparent text-sm focus:outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={kinoSearching}
                className="btn-press rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white cursor-pointer"
              >
                {kinoSearching ? 'Поиск…' : 'Найти'}
              </button>
            </form>

            {kinoResults.length > 0 && (
              <div className="divide-y divide-[var(--border-subtle)]">
                {kinoResults.map((item, i) => (
                  <div key={i} className="flex items-center justify-between gap-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-12 w-8 shrink-0 overflow-hidden rounded bg-[var(--bg-subtle)]">
                        <PosterImage src={item.posterUrl} alt={item.titleRu} title={item.titleRu} year={item.releaseYear} kind={item.kind} />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{item.titleRu}</div>
                        <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                          {item.kind === 'series' ? 'Сериал' : 'Фильм'} · {item.releaseYear ?? '—'}
                          {item.localId ? ` · Уже в БД (#${item.localId})` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void importSingleKino(item)}
                      className="btn-press shrink-0 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      {item.localId ? 'Обновить' : 'Импортировать'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MANUAL CATALOG */}
      {tab === 'manual' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <AdminTitleStudio
            key={editingId ?? 'new'}
            editingId={editingId}
            form={form}
            selectedTitleDetail={selectedTitleDetail}
            onFormChange={setForm}
            onSaved={(detail) => {
              setEditingId(detail.id);
              setSelectedTitleDetail(detail);
            }}
            onReset={() => {
              setEditingId(null);
              setSelectedTitleDetail(null);
              setForm(EMPTY_TITLE_FORM);
            }}
          />

          <div className="lg:col-span-5 surface-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-editorial text-xl font-semibold">Каталог в БД</h2>
              <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                Найдено: {adminTitlesQuery.data?.total ?? 0}
              </span>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                <MagnifyingGlass size={15} className="text-[var(--ink-muted)]" />
                <input
                  type="text"
                  value={adminQ}
                  onChange={(e) => {
                    setAdminQ(e.target.value);
                    setAdminPage(1);
                  }}
                  placeholder="Поиск по названию или #ID…"
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <select
                  value={adminKindFilter}
                  onChange={(e) => {
                    setAdminKindFilter(e.target.value);
                    setAdminPage(1);
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5"
                >
                  <option value="">Все типы</option>
                  <option value="movie">Фильмы</option>
                  <option value="series">Сериалы</option>
                </select>
                <select
                  value={adminSourceFilter}
                  onChange={(e) => {
                    setAdminSourceFilter(e.target.value);
                    setAdminPage(1);
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5"
                >
                  <option value="">Все источники</option>
                  <option value="manual">Ручные / правки</option>
                  <option value="kinoapi">Kino API</option>
                </select>
                <select
                  value={adminPublishedFilter}
                  onChange={(e) => {
                    setAdminPublishedFilter(e.target.value);
                    setAdminPage(1);
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5"
                >
                  <option value="">Все статусы</option>
                  <option value="true">Опубликованные</option>
                  <option value="false">Черновики</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] max-h-[620px] overflow-y-auto">
              {(adminTitlesQuery.data?.items ?? []).map((t: AdminTitleRow) => (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-3 py-2.5 px-2 rounded-lg text-xs ${
                    editingId === t.id ? 'bg-[var(--accent-soft)]' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-12 w-8 shrink-0 overflow-hidden rounded bg-[var(--bg-subtle)]">
                      <PosterImage src={t.posterUrl} alt={t.titleRu} title={t.titleRu} kind={t.kind} />
                    </div>
                    <div className="min-w-0">
                      <Link to={`/title/${t.id}`} className="truncate block font-medium text-[var(--ink-primary)] hover:text-[var(--accent)]">
                        {t.titleRu}
                      </Link>
                      <div className="text-[11px] text-[var(--ink-muted)] tabular-nums flex flex-wrap items-center gap-1.5">
                        <span>#{t.id}</span>
                        <span>· {t.kind === 'series' ? 'Сериал' : 'Фильм'}</span>
                        {t.releaseYear && <span>· {t.releaseYear}</span>}
                        {(t.source === 'manual' || t.manualOverride) && (
                          <span className="rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[10px]">Ручной</span>
                        )}
                        {!t.isPublished && (
                          <span className="rounded bg-[var(--accent-soft)] px-1 py-0.5 text-[10px] text-[var(--accent)]">Черновик</span>
                        )}
                        {t.kind === 'series' && t.seasonsCount > 0 && (
                          <span>· {t.seasonsCount}с/{t.episodesCount}э</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void loadIntoEditor(t.id)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      Редактировать
                    </button>
                    {user?.role === 'Admin' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await cinemaApi.adminDeleteTitle(t.id);
                          toast('Тайтл удалён');
                          if (editingId === t.id) {
                            setEditingId(null);
                            setSelectedTitleDetail(null);
                            setForm(EMPTY_TITLE_FORM);
                          }
                          void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
                          void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
                        }}
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                        aria-label="Удалить"
                      >
                        <Trash size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {adminTitlesQuery.data && (
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-xs tabular-nums">
                <button
                  type="button"
                  disabled={adminPage <= 1}
                  onClick={() => setAdminPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 disabled:opacity-40 cursor-pointer"
                >
                  <CaretLeft size={12} /> Назад
                </button>
                <span className="text-[var(--ink-muted)]">Страница {adminPage}</span>
                <button
                  type="button"
                  disabled={!adminTitlesQuery.data.hasMore}
                  onClick={() => setAdminPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 disabled:opacity-40 cursor-pointer"
                >
                  Далее <CaretRight size={12} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2b: ANALYTICS */}
      {tab === 'analytics' && <AdminAnalyticsDashboard />}

      {/* TAB 3: ARTICLES (TIPTAP) */}
      {tab === 'articles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 surface-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-semibold">
                {articleId ? `Редактор статьи #${articleId}` : 'Новая статья журнала'}
              </h2>
              {articleId && (
                <button
                  type="button"
                  onClick={() => {
                    setArticleId(null);
                    setArtTitle('');
                    setArtSummary('');
                    setArtCoverUrl(null);
                    setArtHtml('<p></p>');
                    setArtLinkedIds([]);
                  }}
                  className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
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
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </label>

              <div className="space-y-1">
                <span className="font-medium text-[var(--ink-secondary)] block">Текст материала</span>
                <RichEditor value={artHtml} onChange={setArtHtml} />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[var(--ink-secondary)]">Привязанные фильмы/сериалы</span>
                  <input
                    type="text"
                    value={artTitleSearch}
                    onChange={(e) => setArtTitleSearch(e.target.value)}
                    placeholder="Найти фильм для привязки…"
                    className="w-56 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  {(artLinkSearchQuery.data?.items ?? []).map((t: AdminTitleRow) => {
                    const active = artLinkedIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setArtLinkedIds((prev) =>
                            active ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                          )
                        }
                        className={`rounded-md px-2 py-0.5 text-[11px] border cursor-pointer ${
                          active
                            ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                            : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {t.titleRu}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={artPublished} onChange={(e) => setArtPublished(e.target.checked)} />
                  Опубликована
                </label>

                <button
                  type="submit"
                  disabled={saveArticleMutation.isPending}
                  className="btn-press rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-medium text-white cursor-pointer"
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
            <h2 className="font-editorial text-xl font-semibold">Опубликованные статьи</h2>
            <div className="divide-y divide-[var(--border-subtle)]">
              {(articlesQuery.data?.items ?? []).map((a) => (
                <div key={a.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-11 w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-subtle)]">
                      <PosterImage src={a.coverUrl} alt={a.title} title={a.title} kind="article" />
                    </div>
                    <div className="min-w-0">
                      <Link to={`/news/${a.slug}`} className="font-medium truncate block hover:text-[var(--accent)]">
                        {a.title}
                      </Link>
                      <div className="text-[var(--ink-muted)]">{a.category} · {formatRuDate(a.publishedAt)}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const d = await cinemaApi.getArticle(a.slug);
                        setArticleId(d.id);
                        setArtTitle(d.title);
                        setArtSummary(d.summary);
                        setArtCategory(d.category);
                        setArtCoverUrl(d.coverUrl);
                        setArtHtml(d.contentHtml);
                        setArtPublished(d.isPublished);
                        setArtLinkedIds(d.linkedTitles.map((x) => x.localId!).filter(Boolean));
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] p-1.5 cursor-pointer"
                    >
                      <PencilSimple size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await cinemaApi.adminDeleteArticle(a.id);
                        toast('Статья удалена');
                        void queryClient.invalidateQueries({ queryKey: ['admin-articles'] });
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--accent)] cursor-pointer"
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: DIRECTORIES */}
      {tab === 'directories' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="surface-card p-5 space-y-4">
            <h2 className="font-editorial text-xl font-semibold">Справочник жанров</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newGenre.trim()) return;
                try {
                  await cinemaApi.adminCreateGenre(newGenre);
                  setNewGenre('');
                  toast.success('Жанр добавлен');
                  void queryClient.invalidateQueries({ queryKey: ['admin-genres'] });
                } catch (err) {
                  toast.error(extractErrorMessage(err));
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newGenre}
                onChange={(e) => setNewGenre(e.target.value)}
                placeholder="Новый жанр…"
                className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
              />
              <button type="submit" className="btn-press rounded-xl bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-medium text-white cursor-pointer">
                Добавить
              </button>
            </form>
            <div className="divide-y divide-[var(--border-subtle)] max-h-96 overflow-y-auto">
              {(genresQuery.data ?? []).map((g) => (
                <div key={g.id} className="flex items-center justify-between py-2 text-xs">
                  <span>{g.name} <span className="text-[var(--ink-muted)] tabular-nums">({g.titlesCount})</span></span>
                  <button
                    type="button"
                    onClick={async () => {
                      await cinemaApi.adminDeleteGenre(g.id);
                      void queryClient.invalidateQueries({ queryKey: ['admin-genres'] });
                    }}
                    className="text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                  >
                    <Trash size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-card p-5 space-y-4">
            <h2 className="font-editorial text-xl font-semibold">Справочник персон</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newPersonName.trim()) return;
                await cinemaApi.adminCreatePerson({ nameRu: newPersonName, nameEn: newPersonEn || null });
                setNewPersonName('');
                setNewPersonEn('');
                toast.success('Персона добавлена');
                void queryClient.invalidateQueries({ queryKey: ['admin-people'] });
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
                placeholder="Имя (RU)…"
                className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
              />
              <input
                type="text"
                value={newPersonEn}
                onChange={(e) => setNewPersonEn(e.target.value)}
                placeholder="Имя (EN)"
                className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm"
              />
              <button type="submit" className="btn-press rounded-xl bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-medium text-white cursor-pointer">
                Добавить
              </button>
            </form>
            <div className="divide-y divide-[var(--border-subtle)] max-h-96 overflow-y-auto">
              {(peopleQuery.data ?? []).map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2 text-xs">
                  <Link to={`/person/${p.id}`} className="hover:text-[var(--accent)]">
                    {p.nameRu} {p.nameEn ? <span className="text-[var(--ink-muted)]">({p.nameEn})</span> : null}
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      await cinemaApi.adminDeletePerson(p.id);
                      void queryClient.invalidateQueries({ queryKey: ['admin-people'] });
                    }}
                    className="text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                  >
                    <Trash size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: MODERATION */}
      {tab === 'moderation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 surface-card p-5 space-y-4">
            <h2 className="font-editorial text-xl font-semibold">Модерация комментариев</h2>
            <div className="divide-y divide-[var(--border-subtle)]">
              {(commentsQuery.data ?? []).map((c) => (
                <div key={c.id} className="py-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">
                      {c.displayName} → <Link to={`/title/${c.titleId}`} className="text-[var(--accent)]">{c.titleRu}</Link>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await cinemaApi.adminSetCommentVisibility(c.id, !c.isHidden);
                          void queryClient.invalidateQueries({ queryKey: ['admin-comments'] });
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-2 py-1 cursor-pointer"
                      >
                        {c.isHidden ? <Eye size={13} /> : <EyeSlash size={13} />}
                        {c.isHidden ? 'Показать' : 'Скрыть'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await cinemaApi.adminDeleteComment(c.id);
                          void queryClient.invalidateQueries({ queryKey: ['admin-comments'] });
                        }}
                        className="rounded border border-[var(--border-subtle)] p-1 text-[var(--accent)] cursor-pointer"
                      >
                        <Trash size={13} />
                      </button>
                    </div>
                  </div>
                  <p className="text-[var(--ink-secondary)]">{c.body}</p>
                </div>
              ))}
            </div>
          </div>

          {user?.role === 'Admin' && (
            <div className="lg:col-span-5 surface-card p-5 space-y-4">
              <h2 className="font-editorial text-xl font-semibold">Пользователи и роли</h2>
              <div className="divide-y divide-[var(--border-subtle)]">
                {(usersQuery.data ?? []).map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{u.displayName}</div>
                      <div className="text-[var(--ink-muted)] truncate">{u.email}</div>
                    </div>
                    <select
                      value={u.role}
                      onChange={async (e) => {
                        await cinemaApi.adminUpdateUserRole(u.id, e.target.value);
                        toast.success('Роль обновлена');
                        void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs"
                    >
                      <option value="User">User</option>
                      <option value="Moderator">Moderator</option>
                      <option value="Admin">Admin</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
