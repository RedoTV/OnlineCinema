import { useCallback, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowSquareOut,
  Check,
  FilmStrip,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Television,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../../api/client';
import { PosterImage } from '../PosterImage';
import { ChipPicker } from './ChipPicker';
import { MediaDropzone } from './MediaDropzone';
import {
  detailToFormState,
  extractYoutubeId,
  parseEpisodeNumberFromFilename,
  type TitleFormState,
} from './adminTitleForm';
import type { EpisodeItem, SuggestItem, TitleDetail } from '../../types/cinema';

const AGE_RATINGS = ['0+', '6+', '12+', '16+', '18+'];
const SUGGESTED_COUNTRIES = [
  'Россия',
  'США',
  'Великобритания',
  'Франция',
  'Япония',
  'Южная Корея',
  'Германия',
  'Италия',
  'СССР',
  'Канада',
  'Испания',
];
const FALLBACK_GENRES = [
  'драма',
  'комедия',
  'боевик',
  'триллер',
  'фантастика',
  'криминал',
  'детектив',
  'приключения',
  'мелодрама',
  'фэнтези',
  'ужасы',
  'мультфильм',
  'документальный',
  'аниме',
];

interface AdminTitleStudioProps {
  editingId: number | null;
  form: TitleFormState;
  selectedTitleDetail: TitleDetail | null;
  onFormChange: (next: TitleFormState) => void;
  onSaved: (detail: TitleDetail) => void;
  onReset: () => void;
}

export function AdminTitleStudio({
  editingId,
  form,
  selectedTitleDetail,
  onFormChange,
  onSaved,
  onReset,
}: AdminTitleStudioProps) {
  const queryClient = useQueryClient();

  // Autofill from Kino API
  const [autofillQ, setAutofillQ] = useState('');
  const [autofillLoading, setAutofillLoading] = useState(false);

  // Staged media files for newly created cards + upload progress
  const [stagedPoster, setStagedPoster] = useState<File | null>(null);
  const [stagedBackdrop, setStagedBackdrop] = useState<File | null>(null);
  const [stagedVideo, setStagedVideo] = useState<File | null>(null);
  const [posterProgress, setPosterProgress] = useState<number | null>(null);
  const [backdropProgress, setBackdropProgress] = useState<number | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);

  // Series season/episode state
  const [episodeSeasonId, setEpisodeSeasonId] = useState<number | null>(
    selectedTitleDetail?.seasons[0]?.id ?? null,
  );
  const [seasonNumber, setSeasonNumber] = useState(
    String((selectedTitleDetail?.seasons.at(-1)?.seasonNumber ?? 0) + 1),
  );
  const [seasonName, setSeasonName] = useState(
    `Сезон ${(selectedTitleDetail?.seasons.at(-1)?.seasonNumber ?? 0) + 1}`,
  );
  const [episodeNum, setEpisodeNum] = useState('1');
  const [episodeName, setEpisodeName] = useState('');
  const [episodeRuntime, setEpisodeRuntime] = useState('');
  const [batchEpCount, setBatchEpCount] = useState('5');
  const [editingEpId, setEditingEpId] = useState<number | null>(null);
  const [editEpName, setEditEpName] = useState('');
  const [editEpNum, setEditEpNum] = useState('1');
  const [editEpRuntime, setEditEpRuntime] = useState('');
  const [bulkQueueStatus, setBulkQueueStatus] = useState<string | null>(null);

  const filtersQuery = useQuery({
    queryKey: ['catalog-filters'],
    queryFn: () => cinemaApi.getFilters(),
  });

  const suggestQuery = useQuery<SuggestItem[]>({
    queryKey: ['admin-autofill-suggest', autofillQ.trim()],
    queryFn: () => cinemaApi.suggest(autofillQ.trim()),
    enabled: autofillQ.trim().length >= 2,
  });

  const genreSuggestions = (() => {
    const merged = new Set<string>(FALLBACK_GENRES);
    for (const g of filtersQuery.data?.localGenres ?? []) merged.add(g.name);
    for (const g of filtersQuery.data?.kinoGenres ?? []) merged.add(g.name);
    return Array.from(merged);
  })();

  const countrySuggestions = (() => {
    const merged = new Set<string>(SUGGESTED_COUNTRIES);
    for (const c of filtersQuery.data?.localCountries ?? []) merged.add(c.name);
    for (const c of filtersQuery.data?.kinoCountries ?? []) merged.add(c.name);
    return Array.from(merged);
  })();

  const refreshEditingDetail = useCallback(async () => {
    if (!editingId) return;
    const detail = await cinemaApi.getTitle(editingId);
    onSaved(detail);
    void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
  }, [editingId, onSaved, queryClient]);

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
        trailerYoutubeId: extractYoutubeId(form.trailerYoutubeId) || null,
        externalPlayerUrl: form.externalPlayerUrl || null,
        kinopoiskRating: form.kinopoiskRating ? Number(form.kinopoiskRating) : null,
        imdbRating: form.imdbRating ? Number(form.imdbRating) : null,
        genres: form.genres,
        countries: form.countries,
        isPublished: form.isPublished,
        isFeatured: form.isFeatured,
      };
      let saved = editingId
        ? await cinemaApi.adminUpdateTitle(editingId, payload)
        : await cinemaApi.adminCreateTitle(payload);

      if (stagedPoster) {
        setPosterProgress(0);
        await cinemaApi.adminUploadPoster(saved.id, stagedPoster, setPosterProgress);
        setPosterProgress(null);
        setStagedPoster(null);
      }
      if (stagedBackdrop) {
        setBackdropProgress(0);
        await cinemaApi.adminUploadBackdrop(saved.id, stagedBackdrop, setBackdropProgress);
        setBackdropProgress(null);
        setStagedBackdrop(null);
      }
      if (stagedVideo && saved.kind === 'movie') {
        setVideoProgress(0);
        await cinemaApi.adminUploadTitleVideo(saved.id, stagedVideo, setVideoProgress);
        setVideoProgress(null);
        setStagedVideo(null);
      }
      if (stagedPoster || stagedBackdrop || stagedVideo) {
        saved = await cinemaApi.getTitle(saved.id);
      }
      return saved;
    },
    onSuccess: (saved) => {
      toast.success(editingId ? `Карточка «${saved.titleRu}» обновлена` : `Создана карточка «${saved.titleRu}»`);
      onSaved(saved);
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
    },
    onError: (e) => {
      setPosterProgress(null);
      setBackdropProgress(null);
      setVideoProgress(null);
      toast.error(extractErrorMessage(e));
    },
  });

  async function applyKinoSuggestion(item: SuggestItem) {
    setAutofillLoading(true);
    try {
      const detail = item.localId
        ? await cinemaApi.getTitle(item.localId)
        : await cinemaApi.materializeTitle({
            source: 'tmdb',
            externalId: String(item.tmdbId),
            kind: item.kind,
          });
      if (editingId) {
        onFormChange({
          ...form,
          kind: detail.kind,
          titleRu: detail.titleRu,
          titleOriginal: detail.titleOriginal ?? '',
          tagline: detail.tagline ?? '',
          shortDescription: detail.shortDescription ?? '',
          description: detail.description ?? '',
          releaseYear: detail.releaseYear?.toString() ?? form.releaseYear,
          runtimeMinutes: detail.runtimeMinutes?.toString() ?? form.runtimeMinutes,
          ageRating: detail.ageRating ?? form.ageRating,
          posterUrl: detail.posterUrl ?? form.posterUrl,
          backdropUrl: detail.backdropUrl ?? form.backdropUrl,
          trailerYoutubeId: detail.trailerYoutubeId ?? form.trailerYoutubeId,
          kinopoiskRating: detail.kinopoiskRating?.toString() ?? form.kinopoiskRating,
          imdbRating: detail.imdbRating?.toString() ?? form.imdbRating,
          genres: detail.genres.length > 0 ? detail.genres : form.genres,
          countries: detail.countries.length > 0 ? detail.countries : form.countries,
        });
        toast.success(`Поля заполнены по данным «${detail.titleRu}»`);
      } else {
        onSaved(detail);
        onFormChange(detailToFormState(detail));
        toast.success(`Карточка «${detail.titleRu}» открыта для редактирования`);
      }
      setAutofillQ('');
      void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
    } catch (e) {
      toast.error(extractErrorMessage(e, 'Не удалось загрузить метаданные из Kino API'));
    } finally {
      setAutofillLoading(false);
    }
  }

  async function uploadPosterImmediate(file: File) {
    if (!editingId) {
      setStagedPoster(file);
      return;
    }
    setPosterProgress(0);
    try {
      await cinemaApi.adminUploadPoster(editingId, file, setPosterProgress);
      toast.success('Постер загружен');
      await refreshEditingDetail();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setPosterProgress(null);
    }
  }

  async function uploadBackdropImmediate(file: File) {
    if (!editingId) {
      setStagedBackdrop(file);
      return;
    }
    setBackdropProgress(0);
    try {
      await cinemaApi.adminUploadBackdrop(editingId, file, setBackdropProgress);
      toast.success('Фоновое изображение загружено');
      await refreshEditingDetail();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBackdropProgress(null);
    }
  }

  async function uploadMovieVideoImmediate(file: File) {
    if (!editingId) {
      setStagedVideo(file);
      return;
    }
    setVideoProgress(0);
    toast.info('Загрузка видео и постановка в очередь HLS…');
    try {
      const res = await cinemaApi.adminUploadTitleVideo(editingId, file, setVideoProgress);
      toast.success(`Видео загружено (${res.status})`);
      await refreshEditingDetail();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setVideoProgress(null);
    }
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

  const activeSeason =
    selectedTitleDetail?.seasons.find((s) => s.id === episodeSeasonId) ??
    selectedTitleDetail?.seasons[0] ??
    null;

  const {
    getRootProps: getBulkProps,
    getInputProps: getBulkInputProps,
    isDragActive: isBulkDragActive,
  } = useDropzone({
    accept: {
      'video/mp4': ['.mp4', '.m4v'],
      'video/quicktime': ['.mov'],
      'video/x-matroska': ['.mkv'],
      'video/webm': ['.webm'],
    },
    multiple: true,
    disabled: !activeSeason,
    onDropAccepted: async (files) => {
      if (!activeSeason || files.length === 0) return;
      const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      let nextFallbackNum = (activeSeason.episodes.at(-1)?.episodeNumber ?? 0) + 1;
      const existingByNum = new Map(activeSeason.episodes.map((ep) => [ep.episodeNumber, ep]));

      for (let idx = 0; idx < sorted.length; idx++) {
        const file = sorted[idx];
        const parsedNum = parseEpisodeNumberFromFilename(file.name);
        const epNum = parsedNum ?? nextFallbackNum++;
        try {
          let targetEp = existingByNum.get(epNum);
          if (!targetEp) {
            targetEp = await cinemaApi.adminAddEpisode(activeSeason.id, {
              episodeNumber: epNum,
              name: `Серия ${epNum}`,
            });
            existingByNum.set(epNum, targetEp);
          }
          setBulkQueueStatus(`Файл ${idx + 1} из ${sorted.length}: ${file.name} → серия #${epNum} (0%)`);
          await cinemaApi.adminUploadEpisodeVideo(targetEp.id, file, (pct) => {
            setBulkQueueStatus(`Файл ${idx + 1} из ${sorted.length}: ${file.name} → серия #${epNum} (${pct}%)`);
          });
        } catch (err) {
          toast.error(`${file.name}: ${extractErrorMessage(err)}`);
        }
      }

      setBulkQueueStatus(null);
      await refreshEditingDetail();
      toast.success(`Пакетная загрузка завершена (${sorted.length} файлов)`);
    },
  });

  const cleanYoutubeId = extractYoutubeId(form.trailerYoutubeId);
  const quickDurations = form.kind === 'series' ? [24, 45, 55] : [90, 115, 140];
  const previewRating = form.kinopoiskRating ? Number(form.kinopoiskRating) : form.imdbRating ? Number(form.imdbRating) : null;
  const previewPoster = selectedTitleDetail?.posterUrl ?? (form.posterUrl || null);

  return (
    <div className="lg:col-span-7 surface-card p-6 space-y-6">
      {/* Studio Header + Live Autofill */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-editorial text-xl font-semibold">
            {editingId ? `Редактор #${editingId}` : 'Новая карточка в каталоге'}
          </h2>
          <div className="flex items-center gap-3">
            {editingId && (
              <>
                <Link
                  to={`/title/${editingId}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  Открыть <ArrowSquareOut size={13} />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setStagedPoster(null);
                    setStagedBackdrop(null);
                    setStagedVideo(null);
                    onReset();
                  }}
                  className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Создать новый
                </button>
              </>
            )}
          </div>
        </div>

        {/* Quick Kino API Autofill */}
        <div className="relative">
          <label className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)]">
            <MagnifyingGlass size={15} className="text-[var(--accent)] shrink-0" />
            <input
              type="text"
              value={autofillQ}
              onChange={(e) => setAutofillQ(e.target.value)}
              placeholder="Автозаполнение из Kino API — начните вводить название…"
              aria-label="Автозаполнение из Kino API"
              className="w-full bg-transparent text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
            {autofillLoading && <span className="text-[11px] text-[var(--ink-muted)] shrink-0">Загрузка…</span>}
          </label>

          {autofillQ.trim().length >= 2 && (suggestQuery.data?.length ?? 0) > 0 && (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-lg divide-y divide-[var(--border-subtle)]">
              {(suggestQuery.data ?? []).map((item, idx) => (
                <button
                  key={`${item.tmdbId}-${idx}`}
                  type="button"
                  disabled={autofillLoading}
                  onClick={() => void applyKinoSuggestion(item)}
                  className="flex w-full items-center gap-3 p-2.5 text-left text-xs hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <div className="h-10 w-7 shrink-0 overflow-hidden rounded bg-[var(--bg-subtle)]">
                    <PosterImage src={item.posterUrl} alt={item.titleRu} title={item.titleRu} kind={item.kind} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-[var(--ink-primary)]">{item.titleRu}</div>
                    <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                      {item.kind === 'series' ? 'Сериал' : 'Фильм'}
                      {item.year ? ` · ${item.year}` : ''}
                      {item.localId ? ` · Уже в БД (#${item.localId})` : ''}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-primary)]">
                    Подставить
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live Card Preview Strip */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex items-center gap-4">
        <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
          <PosterImage
            src={previewPoster}
            alt={form.titleRu || 'Превью'}
            title={form.titleRu || 'Новый тайтл'}
            year={form.releaseYear ? Number(form.releaseYear) : null}
            kind={form.kind}
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
              {form.titleRu || 'Название фильма или сериала'}
            </span>
            {previewRating != null && Number.isFinite(previewRating) && previewRating > 0 && (
              <span className="tabular-nums rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--rating-kp)] border border-[var(--border-subtle)]">
                {previewRating.toFixed(1)}
              </span>
            )}
          </div>
          <div className="text-xs text-[var(--ink-muted)] tabular-nums truncate">
            {form.kind === 'series' ? 'Сериал' : 'Фильм'}
            {form.releaseYear ? ` · ${form.releaseYear}` : ''}
            {form.ageRating ? ` · ${form.ageRating}` : ''}
            {form.genres.length > 0 ? ` · ${form.genres.slice(0, 3).join(', ')}` : ''}
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            {form.isPublished ? 'Виден в каталоге' : 'Черновик (скрыт)'}
            {form.isFeatured ? ' · Выбор редакции (Spotlight)' : ''}
            {selectedTitleDetail?.customHlsUrl
              ? ' · Локальное видео HLS ✓'
              : selectedTitleDetail?.customVideoUrl
                ? ' · Локальное видео MP4 ✓'
                : ''}
          </div>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveManualMutation.mutate();
        }}
        className="space-y-5 text-xs"
      >
        {/* Kind & Age Segmented Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <span className="font-medium text-[var(--ink-secondary)] block">Тип тайтла</span>
            <div className="grid grid-cols-2 rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => onFormChange({ ...form, kind: 'movie' })}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium cursor-pointer ${
                  form.kind === 'movie' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
                }`}
              >
                <FilmStrip size={14} /> Фильм
              </button>
              <button
                type="button"
                onClick={() => onFormChange({ ...form, kind: 'series' })}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium cursor-pointer ${
                  form.kind === 'series' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
                }`}
              >
                <Television size={14} /> Сериал
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="font-medium text-[var(--ink-secondary)] block">Возрастной рейтинг</span>
            <div className="grid grid-cols-5 rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] tabular-nums">
              {AGE_RATINGS.map((age) => (
                <button
                  key={age}
                  type="button"
                  onClick={() => onFormChange({ ...form, ageRating: age })}
                  className={`rounded-lg py-1.5 text-xs font-medium cursor-pointer ${
                    form.ageRating === age ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs' : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  {age}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Titles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="font-medium text-[var(--ink-secondary)]">Название (RU) *</span>
            <input
              type="text"
              required
              value={form.titleRu}
              onChange={(e) => onFormChange({ ...form, titleRu: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-[var(--ink-secondary)]">Оригинальное название</span>
            <input
              type="text"
              value={form.titleOriginal}
              onChange={(e) => onFormChange({ ...form, titleOriginal: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </label>
        </div>

        {/* Numeric Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="font-medium text-[var(--ink-secondary)]">Год выхода</span>
            <input
              type="number"
              value={form.releaseYear}
              onChange={(e) => onFormChange({ ...form, releaseYear: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm tabular-nums"
            />
          </label>

          <div className="space-y-1">
            <label className="block space-y-1">
              <span className="font-medium text-[var(--ink-secondary)]">Длительность (мин)</span>
              <input
                type="number"
                value={form.runtimeMinutes}
                onChange={(e) => onFormChange({ ...form, runtimeMinutes: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm tabular-nums"
              />
            </label>
            <div className="flex gap-1 tabular-nums">
              {quickDurations.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onFormChange({ ...form, runtimeMinutes: String(m) })}
                  className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  {m} м
                </button>
              ))}
            </div>
          </div>

          <label className="space-y-1">
            <span className="font-medium text-[var(--ink-secondary)]">Рейтинг КП</span>
            <input
              type="number"
              step="0.1"
              min="0"
              max="10"
              value={form.kinopoiskRating}
              onChange={(e) => onFormChange({ ...form, kinopoiskRating: e.target.value })}
              placeholder="8.2"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm tabular-nums"
            />
          </label>
        </div>

        {/* Interactive Genre & Country Chip Pickers */}
        <ChipPicker
          label="Жанры"
          selected={form.genres}
          suggestions={genreSuggestions}
          placeholder="Выбрать или ввести жанр…"
          onChange={(genres) => onFormChange({ ...form, genres })}
        />

        <ChipPicker
          label="Страны"
          selected={form.countries}
          suggestions={countrySuggestions}
          placeholder="Выбрать или добавить страну…"
          onChange={(countries) => onFormChange({ ...form, countries })}
        />

        {/* Descriptions */}
        <label className="block space-y-1">
          <span className="font-medium text-[var(--ink-secondary)]">Краткий лид</span>
          <input
            type="text"
            value={form.shortDescription}
            onChange={(e) => onFormChange({ ...form, shortDescription: e.target.value })}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
        </label>

        <label className="block space-y-1">
          <span className="font-medium text-[var(--ink-secondary)]">Полное описание</span>
          <textarea
            rows={3}
            value={form.description}
            onChange={(e) => onFormChange({ ...form, description: e.target.value })}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
        </label>

        {/* Interactive Drag-and-Drop Media Studio */}
        <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs font-semibold text-[var(--ink-primary)]">
            Медиафайлы и постер
            {!editingId && (
              <span className="ml-2 font-normal text-[var(--ink-muted)]">
                (выбранные файлы загрузятся автоматически после создания карточки)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <MediaDropzone
              mode="image"
              aspectClass="aspect-[2/3]"
              label="Постер (2:3)"
              hint="JPG, PNG, WebP или AVIF до 15 МБ"
              previewUrl={selectedTitleDetail?.posterUrl ?? (form.posterUrl || null)}
              progress={posterProgress}
              urlValue={form.posterUrl}
              onUrlChange={(posterUrl) => onFormChange({ ...form, posterUrl })}
              onFileSelected={(f) => void uploadPosterImmediate(f)}
              onClearStaged={!editingId ? () => setStagedPoster(null) : undefined}
            />

            <MediaDropzone
              mode="image"
              aspectClass="aspect-video w-20"
              label="Фон / кадр (16:9)"
              hint="Используется на главной и в плеере"
              previewUrl={selectedTitleDetail?.backdropUrl ?? (form.backdropUrl || null)}
              progress={backdropProgress}
              urlValue={form.backdropUrl}
              onUrlChange={(backdropUrl) => onFormChange({ ...form, backdropUrl })}
              onFileSelected={(f) => void uploadBackdropImmediate(f)}
              onClearStaged={!editingId ? () => setStagedBackdrop(null) : undefined}
            />
          </div>

          {form.kind === 'movie' && (
            <MediaDropzone
              mode="video"
              label="Видеофильм для локального плеера (MP4 / MKV / WebM → HLS)"
              hint="После загрузки видео автоматически перекодируется в HLS для стабильного воспроизведения"
              statusLabel={
                selectedTitleDetail?.customHlsUrl
                  ? 'HLS ✓'
                  : selectedTitleDetail?.customVideoUrl
                    ? 'MP4 ✓'
                    : null
              }
              progress={videoProgress}
              onFileSelected={(f) => void uploadMovieVideoImmediate(f)}
              onClearStaged={!editingId ? () => setStagedVideo(null) : undefined}
            />
          )}

          {/* YouTube Trailer URL / ID with preview */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center pt-1">
            <label className="sm:col-span-8 space-y-1">
              <span className="font-medium text-[var(--ink-secondary)]">Трейлер YouTube (ссылка или ID)</span>
              <input
                type="text"
                value={form.trailerYoutubeId}
                onChange={(e) => onFormChange({ ...form, trailerYoutubeId: extractYoutubeId(e.target.value) })}
                placeholder="Вставьте ссылку youtube.com/watch?v=... или 11-значный ID"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              />
            </label>
            {cleanYoutubeId.length === 11 && (
              <div className="sm:col-span-4 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5">
                <img
                  src={`https://i.ytimg.com/vi/${encodeURIComponent(cleanYoutubeId)}/mqdefault.jpg`}
                  alt="Превью трейлера"
                  className="h-10 w-16 shrink-0 rounded object-cover"
                />
                <span className="text-[11px] font-medium text-[var(--ink-secondary)] truncate tabular-nums">
                  {cleanYoutubeId}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Publishing Toggles + Submit */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onFormChange({ ...form, isPublished: !form.isPublished })}
              className={`btn-press inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                form.isPublished
                  ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                  : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
              }`}
            >
              {form.isPublished && <Check size={12} weight="bold" />}
              Опубликован в каталоге
            </button>

            <button
              type="button"
              onClick={() => onFormChange({ ...form, isFeatured: !form.isFeatured })}
              className={`btn-press inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                form.isFeatured
                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                  : 'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-subtle)]'
              }`}
            >
              {form.isFeatured && <Check size={12} weight="bold" />}
              Выбор редакции (Spotlight)
            </button>
          </div>

          <button
            type="submit"
            disabled={saveManualMutation.isPending}
            className="btn-press inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
          >
            <Plus size={16} />
            {saveManualMutation.isPending
              ? 'Сохраняем…'
              : editingId
                ? 'Сохранить изменения'
                : 'Создать карточку'}
          </button>
        </div>
      </form>

      {/* Series Seasons & Bulk Multi-File Episode Studio */}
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
              aria-label="Номер сезона"
              className="w-16 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 tabular-nums"
            />
            <input
              type="text"
              value={seasonName}
              onChange={(e) => setSeasonName(e.target.value)}
              placeholder="Название сезона"
              aria-label="Название сезона"
              className="flex-1 min-w-[140px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
            />
            <button
              type="button"
              onClick={async () => {
                const created = await cinemaApi.adminAddSeason(editingId, {
                  seasonNumber: Number(seasonNumber),
                  name: seasonName,
                });
                const refreshed = await cinemaApi.getTitle(editingId);
                onSaved(refreshed);
                setEpisodeSeasonId(created.id);
                const nextNum = Number(seasonNumber) + 1;
                setSeasonNumber(String(nextNum));
                setSeasonName(`Сезон ${nextNum}`);
                void queryClient.invalidateQueries({ queryKey: ['admin-local-titles'] });
                toast.success('Сезон добавлен');
              }}
              className="btn-press rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 font-medium text-white cursor-pointer"
            >
              + Сезон
            </button>
          </div>

          {/* Season Tabs + Episode Controls */}
          {selectedTitleDetail.seasons.length > 0 && (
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
                      aria-label={`Удалить сезон ${s.seasonNumber}`}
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
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{activeSeason.name}</span>
                    <div className="flex items-center gap-1.5 text-xs">
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={batchEpCount}
                        onChange={(e) => setBatchEpCount(e.target.value)}
                        aria-label="Количество серий в пакете"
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

                  {/* Bulk Multi-File Video Dropzone */}
                  <div
                    {...getBulkProps()}
                    className={`rounded-xl border border-dashed p-3 text-center transition-colors cursor-pointer ${
                      isBulkDragActive
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--ink-secondary)]'
                    }`}
                  >
                    <input {...getBulkInputProps()} aria-label="Пакетная загрузка серий" />
                    <div className="flex items-center justify-center gap-2 text-xs font-medium text-[var(--ink-primary)]">
                      <UploadSimple size={15} className="text-[var(--accent)]" />
                      <span>
                        {bulkQueueStatus ??
                          (isBulkDragActive
                            ? 'Отпустите видеофайлы серий…'
                            : 'Перетащите сразу несколько серий (S01E01.mp4, S01E02.mp4…)')}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                      Номера эпизодов распознаются автоматически; недостающие серии создаются сами.
                    </p>
                  </div>

                  {/* Single episode add */}
                  <div className="flex flex-wrap gap-2 text-xs">
                    <input
                      type="number"
                      min={1}
                      value={episodeNum}
                      onChange={(e) => setEpisodeNum(e.target.value)}
                      placeholder="№"
                      aria-label="Номер серии"
                      className="w-16 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 tabular-nums"
                    />
                    <input
                      type="text"
                      value={episodeName}
                      onChange={(e) => setEpisodeName(e.target.value)}
                      placeholder="Название серии"
                      aria-label="Название серии"
                      className="flex-1 min-w-[140px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                    />
                    <input
                      type="number"
                      min={1}
                      value={episodeRuntime}
                      onChange={(e) => setEpisodeRuntime(e.target.value)}
                      placeholder="Мин"
                      aria-label="Длительность серии"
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

                  {/* Episodes List */}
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
                                aria-label="Номер редактируемой серии"
                                className="w-14 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 tabular-nums"
                              />
                              <input
                                type="text"
                                value={editEpName}
                                onChange={(e) => setEditEpName(e.target.value)}
                                aria-label="Название редактируемой серии"
                                className="flex-1 min-w-[120px] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1"
                              />
                              <input
                                type="number"
                                value={editEpRuntime}
                                onChange={(e) => setEditEpRuntime(e.target.value)}
                                placeholder="Мин"
                                aria-label="Длительность редактируемой серии"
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
                                {ep.runtimeMinutes != null && ep.runtimeMinutes > 0 && (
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
          )}
        </div>
      )}
    </div>
  );
}
