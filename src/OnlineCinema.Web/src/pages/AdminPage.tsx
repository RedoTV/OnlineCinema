import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowSquareOut,
  ArrowsClockwise,
  CaretLeft,
  CaretRight,
  DownloadSimple,
  Eye,
  EyeSlash,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
  UploadSimple,
  VideoCamera,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { RichEditor } from '../components/RichEditor';
import { PosterImage } from '../components/PosterImage';
import { formatRuDate } from '../utils/date';
import type { AdminTitleRow, EpisodeItem, TitleDetail, TitleSummary } from '../types/cinema';

type AdminTab = 'sync' | 'manual' | 'articles' | 'directories' | 'moderation';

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

const EMPTY_FORM = {
  kind: 'movie',
  titleRu: '',
  titleOriginal: '',
  tagline: '',
  shortDescription: '',
  description: '',
  releaseYear: '2026',
  runtimeMinutes: '115',
  ageRating: '16+',
  posterUrl: '',
  backdropUrl: '',
  trailerYoutubeId: '',
  externalPlayerUrl: '',
  kinopoiskRating: '',
  imdbRating: '',
  genresText: 'драма, триллер',
  countriesText: 'Россия',
  isPublished: true,
  isFeatured: false,
};

export function AdminPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<AdminTab>('sync');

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
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedTitleDetail, setSelectedTitleDetail] = useState<TitleDetail | null>(null);
  const [seasonNumber, setSeasonNumber] = useState('1');
  const [seasonName, setSeasonName] = useState('Сезон 1');
  const [episodeSeasonId, setEpisodeSeasonId] = useState<number | null>(null);
  const [episodeNum, setEpisodeNum] = useState('1');
  const [episodeName, setEpisodeName] = useState('');
  const [episodeRuntime, setEpisodeRuntime] = useState('');
  const [batchEpCount, setBatchEpCount] = useState('5');
  const [editingEpId, setEditingEpId] = useState<number | null>(null);
  const [editEpName, setEditEpName] = useState('');
  const [editEpNum, setEditEpNum] = useState('1');
  const [editEpRuntime, setEditEpRuntime] = useState('');

  // Articles CRUD
  const [articleId, setArticleId] = useState<number | null>(null);
  const [artTitle, setArtTitle] = useState('');
  const [artSummary, setArtSummary] = useState('');
  const [artCategory, setArtCategory] = useState('editorial');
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

  const saveManualMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        kind: form.kind,
        titleRu: form.titleRu,
        titleOriginal: form.titleOriginal || null,
        tagline: form.tagline || null,
        shortDescription: form.shortDescription || null,
        description: form.description,
        releaseYear: form.releaseYear ? Number(form.releaseYear) : null,
        runtimeMinutes: form.runtimeMinutes ? Number(form.runtimeMinutes) : null,
        ageRating: form.ageRating || null,
        posterUrl: form.posterUrl || null,
        backdropUrl: form.backdropUrl || null,
        trailerYoutubeId: form.trailerYoutubeId || null,
        externalPlayerUrl: form.externalPlayerUrl || null,
        kinopoiskRating: form.kinopoiskRating ? Number(form.kinopoiskRating) : null,
        imdbRating: form.imdbRating ? Number(form.imdbRating) : null,
        genres: form.genresText.split(',').map((s) => s.trim()).filter(Boolean),
        countries: form.countriesText.split(',').map((s) => s.trim()).filter(Boolean),
        isPublished: form.isPublished,
        isFeatured: form.isFeatured,
      };
      return editingId ? cinemaApi.adminUpdateTitle(editingId, payload) : cinemaApi.adminCreateTitle(payload);
    },
    onSuccess: (saved) => {
      toast.success(editingId ? `Карточка «${saved.titleRu}» обновлена` : `Создана карточка «${saved.titleRu}»`);
      setEditingId(saved.id);
      setSelectedTitleDetail(saved);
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
      void queryClient.invalidateQueries({ queryKey: ['admin-articles'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  function applyTitleDetailToForm(detail: TitleDetail) {
    setEditingId(detail.id);
    setSelectedTitleDetail(detail);
    setForm({
      kind: detail.kind,
      titleRu: detail.titleRu,
      titleOriginal: detail.titleOriginal ?? '',
      tagline: detail.tagline ?? '',
      shortDescription: detail.shortDescription ?? '',
      description: detail.description ?? '',
      releaseYear: detail.releaseYear?.toString() ?? '',
      runtimeMinutes: detail.runtimeMinutes?.toString() ?? '',
      ageRating: detail.ageRating ?? '',
      posterUrl: detail.posterUrl?.startsWith('/api/media/image') ? '' : detail.posterUrl ?? '',
      backdropUrl: detail.backdropUrl?.startsWith('/api/media/image') ? '' : detail.backdropUrl ?? '',
      trailerYoutubeId: detail.trailerYoutubeId ?? '',
      externalPlayerUrl: detail.externalPlayerUrl ?? '',
      kinopoiskRating: detail.kinopoiskRating?.toString() ?? '',
      imdbRating: detail.imdbRating?.toString() ?? '',
      genresText: detail.genres.join(', '),
      countriesText: detail.countries.join(', '),
      isPublished: detail.isPublished,
      isFeatured: detail.isFeatured,
    });
    const firstSeason = detail.seasons[0];
    setEpisodeSeasonId(firstSeason?.id ?? null);
    setSeasonNumber(String((detail.seasons.at(-1)?.seasonNumber ?? 0) + 1));
    setSeasonName(`Сезон ${(detail.seasons.at(-1)?.seasonNumber ?? 0) + 1}`);
    setEpisodeNum(String((firstSeason?.episodes.at(-1)?.episodeNumber ?? 0) + 1));
    setTab('manual');
  }

  const editParam = searchParams.get('edit');
  useEffect(() => {
    const id = Number(editParam);
    if (!isStaff || !editParam || !Number.isFinite(id) || id <= 0) return;
    let cancelled = false;
    void cinemaApi.getTitle(id).then((detail) => {
      if (cancelled) return;
      applyTitleDetailToForm(detail);
      setSearchParams({}, { replace: true });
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

  async function refreshEditingDetail() {
    if (!editingId) return;
    const detail = await cinemaApi.getTitle(editingId);
    setSelectedTitleDetail(detail);
    void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
  }

  async function handleEpisodeVideoUpload(episodeId: number, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    toast.info('Загрузка видео эпизода и постановка в очередь HLS…');
    try {
      const res = await cinemaApi.adminUploadEpisodeVideo(episodeId, file);
      toast.success(`Видео эпизода загружено (${res.status})`);
      await refreshEditingDetail();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  }

  async function handlePosterUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !editingId) return;
    try {
      await cinemaApi.adminUploadPoster(editingId, file);
      toast.success('Постер загружен');
      setSelectedTitleDetail(await cinemaApi.getTitle(editingId));
      void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  }

  async function handleVideoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !editingId) return;
    toast.info('Загрузка видео и постановка в очередь HLS…');
    try {
      const res = await cinemaApi.adminUploadTitleVideo(editingId, file);
      toast.success(`Видео загружено (${res.status})`);
      setSelectedTitleDetail(await cinemaApi.getTitle(editingId));
    } catch (err) {
      toast.error(extractErrorMessage(err));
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 surface-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial text-xl font-semibold">
                {editingId ? `Редактирование #${editingId}` : 'Добавить фильм или сериал вручную'}
              </h2>
              <div className="flex items-center gap-3">
                {editingId && (
                  <>
                    <Link
                      to={`/title/${editingId}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      Карточка <ArrowSquareOut size={13} />
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setSelectedTitleDetail(null);
                        setForm(EMPTY_FORM);
                      }}
                      className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Создать новый
                    </button>
                  </>
                )}
              </div>
            </div>

            {editingId && selectedTitleDetail && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-subtle)]">
                  <PosterImage
                    src={selectedTitleDetail.posterUrl}
                    alt={selectedTitleDetail.titleRu}
                    title={selectedTitleDetail.titleRu}
                    kind={selectedTitleDetail.kind}
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                      {selectedTitleDetail.titleRu}
                    </span>
                    <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                      {selectedTitleDetail.source === 'manual' ? 'Ручной' : 'ManualOverride'}
                    </span>
                    <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                      Видео: {selectedTitleDetail.customHlsUrl ? 'HLS ✓' : selectedTitleDetail.customVideoUrl ? 'MP4 ✓' : selectedTitleDetail.videoTranscodeStatus}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs pt-1">
                    <label className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 cursor-pointer hover:bg-[var(--bg-subtle)]">
                      <UploadSimple size={14} />
                      <span>Загрузить постер</span>
                      <input type="file" accept="image/*" onChange={handlePosterUpload} className="hidden" />
                    </label>
                    {selectedTitleDetail.kind === 'movie' && (
                      <label className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 cursor-pointer hover:bg-[var(--bg-subtle)]">
                        <VideoCamera size={14} />
                        <span>Загрузить видеофильм (MP4 → HLS)</span>
                        <input type="file" accept="video/*" onChange={handleVideoUpload} className="hidden" />
                      </label>
                    )}
                  </div>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveManualMutation.mutate();
              }}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Тип</span>
                  <select
                    value={form.kind}
                    onChange={(e) => setForm({ ...form, kind: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  >
                    <option value="movie">Фильм</option>
                    <option value="series">Сериал</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Год выхода</span>
                  <input
                    type="number"
                    value={form.releaseYear}
                    onChange={(e) => setForm({ ...form, releaseYear: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Длительность (мин)</span>
                  <input
                    type="number"
                    value={form.runtimeMinutes}
                    onChange={(e) => setForm({ ...form, runtimeMinutes: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Название (RU) *</span>
                  <input
                    type="text"
                    required
                    value={form.titleRu}
                    onChange={(e) => setForm({ ...form, titleRu: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Оригинальное название</span>
                  <input
                    type="text"
                    value={form.titleOriginal}
                    onChange={(e) => setForm({ ...form, titleOriginal: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-[var(--ink-secondary)]">Краткий лид</span>
                <input
                  type="text"
                  value={form.shortDescription}
                  onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-[var(--ink-secondary)]">Полное описание</span>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Жанры (через запятую)</span>
                  <input
                    type="text"
                    value={form.genresText}
                    onChange={(e) => setForm({ ...form, genresText: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Страны (через запятую)</span>
                  <input
                    type="text"
                    value={form.countriesText}
                    onChange={(e) => setForm({ ...form, countriesText: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">YouTube ID трейлера</span>
                  <input
                    type="text"
                    value={form.trailerYoutubeId}
                    onChange={(e) => setForm({ ...form, trailerYoutubeId: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Рейтинг КП</span>
                  <input
                    type="number"
                    step="0.1"
                    value={form.kinopoiskRating}
                    onChange={(e) => setForm({ ...form, kinopoiskRating: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">Возраст</span>
                  <input
                    type="text"
                    value={form.ageRating}
                    onChange={(e) => setForm({ ...form, ageRating: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">URL постера (необязательно)</span>
                  <input
                    type="text"
                    value={form.posterUrl}
                    onChange={(e) => setForm({ ...form, posterUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[var(--ink-secondary)]">URL фона / внешнего плеера</span>
                  <input
                    type="text"
                    value={form.backdropUrl}
                    onChange={(e) => setForm({ ...form, backdropUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} />
                  Опубликован в каталоге
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })} />
                  Выбор редакции (Spotlight)
                </label>
              </div>

              <button
                type="submit"
                disabled={saveManualMutation.isPending}
                className="btn-press inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white cursor-pointer"
              >
                <Plus size={16} />
                {editingId ? 'Сохранить изменения' : 'Создать карточку'}
              </button>
            </form>

            {editingId && selectedTitleDetail?.kind === 'series' && (
              <div className="border-t border-[var(--border-subtle)] pt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Сезоны и серии</h3>
                  <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                    Сезонов: {selectedTitleDetail.seasons.length} · Всего серий:{' '}
                    {selectedTitleDetail.seasons.reduce((acc, s) => acc + s.episodes.length, 0)}
                  </span>
                </div>

                {/* Add Season */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="number"
                    min={1}
                    value={seasonNumber}
                    onChange={(e) => setSeasonNumber(e.target.value)}
                    placeholder="№"
                    className="w-16 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 tabular-nums"
                  />
                  <input
                    type="text"
                    value={seasonName}
                    onChange={(e) => setSeasonName(e.target.value)}
                    placeholder="Название сезона"
                    className="flex-1 min-w-[140px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const created = await cinemaApi.adminAddSeason(editingId, { seasonNumber: Number(seasonNumber), name: seasonName });
                      const refreshed = await cinemaApi.getTitle(editingId);
                      setSelectedTitleDetail(refreshed);
                      setEpisodeSeasonId(created.id);
                      setSeasonNumber(String(Number(seasonNumber) + 1));
                      setSeasonName(`Сезон ${Number(seasonNumber) + 1}`);
                      void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
                      toast.success('Сезон добавлен');
                    }}
                    className="btn-press rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 font-medium text-white cursor-pointer"
                  >
                    + Сезон
                  </button>
                </div>

                {/* Season Tabs */}
                {selectedTitleDetail.seasons.length > 0 && (() => {
                  const activeSeason =
                    selectedTitleDetail.seasons.find((s) => s.id === episodeSeasonId) ??
                    selectedTitleDetail.seasons[0];
                  return (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedTitleDetail.seasons.map((s) => (
                          <div key={s.id} className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => {
                                setEpisodeSeasonId(s.id);
                                setEpisodeNum(String((s.episodes.at(-1)?.episodeNumber ?? 0) + 1));
                              }}
                              className={`rounded-l-lg border px-2.5 py-1 text-xs font-medium cursor-pointer tabular-nums ${
                                activeSeason?.id === s.id
                                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                                  : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
                              }`}
                            >
                              С{s.seasonNumber} ({s.episodes.length})
                            </button>
                            <button
                              type="button"
                              title={`Удалить сезон ${s.seasonNumber}`}
                              onClick={async () => {
                                await cinemaApi.adminDeleteSeason(s.id);
                                toast('Сезон удалён');
                                await refreshEditingDetail();
                              }}
                              className="rounded-r-lg border border-l-0 border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                            >
                              <Trash size={12} />
                            </button>
                          </div>
                        ))}
                      </div>

                      {activeSeason && (
                        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold">{activeSeason.name}</span>
                            <div className="flex items-center gap-1.5 text-xs">
                              <input
                                type="number"
                                min={1}
                                max={50}
                                value={batchEpCount}
                                onChange={(e) => setBatchEpCount(e.target.value)}
                                className="w-14 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  const cnt = Math.max(1, Math.min(50, Number(batchEpCount) || 5));
                                  await cinemaApi.adminAddEpisodesBatch(activeSeason.id, cnt);
                                  await refreshEditingDetail();
                                  toast.success(`Добавлено серий: ${cnt}`);
                                }}
                                className="btn-press rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                              >
                                + Пакет серий
                              </button>
                            </div>
                          </div>

                          {/* Single episode add */}
                          <div className="flex flex-wrap gap-2 text-xs">
                            <input
                              type="number"
                              min={1}
                              value={episodeNum}
                              onChange={(e) => setEpisodeNum(e.target.value)}
                              placeholder="№"
                              className="w-16 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 tabular-nums"
                            />
                            <input
                              type="text"
                              value={episodeName}
                              onChange={(e) => setEpisodeName(e.target.value)}
                              placeholder="Название серии"
                              className="flex-1 min-w-[140px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                            />
                            <input
                              type="number"
                              min={1}
                              value={episodeRuntime}
                              onChange={(e) => setEpisodeRuntime(e.target.value)}
                              placeholder="Мин"
                              className="w-16 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await cinemaApi.adminAddEpisode(activeSeason.id, {
                                  episodeNumber: Number(episodeNum),
                                  name: episodeName || `Серия ${episodeNum}`,
                                  runtimeMinutes: episodeRuntime ? Number(episodeRuntime) : null,
                                });
                                setEpisodeName('');
                                setEpisodeNum(String(Number(episodeNum) + 1));
                                await refreshEditingDetail();
                                toast.success('Эпизод добавлен');
                              }}
                              className="btn-press rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 font-medium text-white cursor-pointer"
                            >
                              + Серия
                            </button>
                          </div>

                          {/* Episodes List with inline edit + video upload + delete */}
                          <div className="divide-y divide-[var(--border-subtle)] max-h-72 overflow-y-auto pr-1">
                            {activeSeason.episodes.length === 0 ? (
                              <p className="py-3 text-xs text-[var(--ink-muted)]">В этом сезоне пока нет серий.</p>
                            ) : (
                              activeSeason.episodes.map((ep: EpisodeItem) => (
                                <div key={ep.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                  {editingEpId === ep.id ? (
                                    <div className="flex flex-1 flex-wrap items-center gap-1.5">
                                      <input
                                        type="number"
                                        min={1}
                                        value={editEpNum}
                                        onChange={(e) => setEditEpNum(e.target.value)}
                                        className="w-14 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 tabular-nums"
                                      />
                                      <input
                                        type="text"
                                        value={editEpName}
                                        onChange={(e) => setEditEpName(e.target.value)}
                                        className="flex-1 min-w-[120px] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1"
                                      />
                                      <input
                                        type="number"
                                        value={editEpRuntime}
                                        onChange={(e) => setEditEpRuntime(e.target.value)}
                                        placeholder="Мин"
                                        className="w-14 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 tabular-nums"
                                      />
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await cinemaApi.adminUpdateEpisode(ep.id, {
                                            episodeNumber: Number(editEpNum),
                                            name: editEpName,
                                            runtimeMinutes: editEpRuntime ? Number(editEpRuntime) : null,
                                          });
                                          setEditingEpId(null);
                                          await refreshEditingDetail();
                                          toast.success('Эпизод обновлён');
                                        }}
                                        className="rounded bg-[var(--accent)] px-2.5 py-1 text-white cursor-pointer"
                                      >
                                        ОК
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingEpId(null)}
                                        className="rounded border border-[var(--border-subtle)] px-2 py-1 cursor-pointer"
                                      >
                                        Отмена
                                      </button>
                                    </div>
                                  ) : (
                                    <>
                                      <div className="min-w-0 flex-1">
                                        <span className="font-semibold tabular-nums mr-1.5">#{ep.episodeNumber}</span>
                                        <span className="font-medium text-[var(--ink-primary)]">{ep.name}</span>
                                        {ep.runtimeMinutes && (
                                          <span className="ml-1.5 text-[var(--ink-muted)] tabular-nums">{ep.runtimeMinutes}м</span>
                                        )}
                                        {(ep.customHlsUrl || ep.customVideoUrl) && (
                                          <span className="ml-2 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--rating-kp)]">
                                            {ep.customHlsUrl ? 'HLS ✓' : 'MP4 ✓'}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <label
                                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 hover:bg-[var(--bg-subtle)] cursor-pointer inline-flex items-center gap-1"
                                          title="Загрузить видео серии"
                                        >
                                          <UploadSimple size={12} /> Видео
                                          <input
                                            type="file"
                                            accept="video/*"
                                            className="hidden"
                                            onChange={(e) => void handleEpisodeVideoUpload(ep.id, e)}
                                          />
                                        </label>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingEpId(ep.id);
                                            setEditEpNum(String(ep.episodeNumber));
                                            setEditEpName(ep.name);
                                            setEditEpRuntime(ep.runtimeMinutes?.toString() ?? '');
                                          }}
                                          className="rounded border border-[var(--border-subtle)] p-1 hover:bg-[var(--bg-subtle)] cursor-pointer"
                                          aria-label="Редактировать эпизод"
                                        >
                                          <PencilSimple size={12} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await cinemaApi.adminDeleteEpisode(ep.id);
                                            await refreshEditingDetail();
                                            toast('Эпизод удалён');
                                          }}
                                          className="rounded border border-[var(--border-subtle)] p-1 text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer"
                                          aria-label="Удалить эпизод"
                                        >
                                          <Trash size={12} />
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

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
                            setForm(EMPTY_FORM);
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

                <div className="flex items-center gap-2">
                  {articleId && (
                    <label className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 py-2 cursor-pointer">
                      <UploadSimple size={14} /> Обложка
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file || !articleId) return;
                          await cinemaApi.adminUploadArticleCover(articleId, file);
                          toast.success('Обложка загружена');
                          void queryClient.invalidateQueries({ queryKey: ['admin-articles'] });
                        }}
                      />
                    </label>
                  )}
                  <button
                    type="submit"
                    disabled={saveArticleMutation.isPending}
                    className="btn-press rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-medium text-white cursor-pointer"
                  >
                    {articleId ? 'Сохранить статью' : 'Опубликовать'}
                  </button>
                </div>
              </div>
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
