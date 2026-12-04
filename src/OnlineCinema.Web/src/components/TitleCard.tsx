import { useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { BookmarkSimple, Check, FilmSlate } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { LibraryStatus, TitleSummary } from '../types/cinema';

interface TitleCardProps {
  item: TitleSummary;
  onOpened?: () => void;
}

const STATUS_BADGE: Record<LibraryStatus, string> = {
  Watching: 'Смотрю',
  Planned: 'В планах',
  Completed: 'Просмотрено',
  Favorite: 'Избранное',
};

export function TitleCard({ item, onOpened }: TitleCardProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [opening, setOpening] = useState(false);
  const [localStatus, setLocalStatus] = useState<LibraryStatus | null | undefined>(item.myStatus);

  const effectiveStatus = localStatus !== undefined ? localStatus : item.myStatus;
  const rating = item.kinopoiskRating ?? item.imdbRating ?? (item.localRatingCount > 0 ? item.localRatingAvg : null);

  async function ensureLocalId(): Promise<number | null> {
    if (item.localId) return item.localId;
    const source = item.tmdbId ? 'tmdb' : item.kinopoiskId ? 'kinopoisk' : item.imdbId ? 'imdb' : null;
    const extId = item.tmdbId?.toString() ?? item.kinopoiskId?.toString() ?? item.imdbId ?? null;
    if (!source || !extId) return null;
    const detail = await cinemaApi.materializeTitle({ source, externalId: extId, kind: item.kind });
    return detail.id;
  }

  async function handleOpen() {
    if (opening) return;
    if (item.localId) {
      onOpened?.();
      navigate(`/title/${item.localId}`);
      return;
    }

    setOpening(true);
    try {
      const id = await ensureLocalId();
      if (id) {
        onOpened?.();
        navigate(`/title/${id}`);
      }
    } finally {
      setOpening(false);
    }
  }

  async function handleQuickPlan(e: MouseEvent) {
    e.stopPropagation();
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const id = await ensureLocalId();
      if (!id) return;
      if (effectiveStatus === 'Planned') {
        await cinemaApi.removeStatus(id);
        setLocalStatus(null);
        toast('Убрано из планов');
      } else {
        await cinemaApi.setStatus(id, 'Planned');
        setLocalStatus('Planned');
        toast.success(`«${item.titleRu}» добавлено в планы`);
      }
      void queryClient.invalidateQueries({ queryKey: ['user-library'] });
    } catch {
      toast.error('Не удалось обновить библиотеку');
    }
  }

  return (
    <div className="poster-card group text-left w-full relative">
      <button
        type="button"
        onClick={() => void handleOpen()}
        disabled={opening}
        className="w-full text-left focus:outline-none cursor-pointer disabled:opacity-70"
      >
        <div className="poster-frame aspect-[2/3] w-full">
          {item.posterUrl ? (
            <img
              src={item.posterUrl}
              alt={item.titleRu}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--bg-subtle)] text-[var(--ink-muted)] p-4 text-center">
              <FilmSlate size={28} weight="regular" />
              <span className="text-xs font-medium line-clamp-2">{item.titleRu}</span>
            </div>
          )}

          {effectiveStatus && (
            <span className="absolute top-2 left-2 rounded-md bg-[var(--ink-primary)]/90 px-2 py-0.5 text-[10px] font-medium text-white">
              {STATUS_BADGE[effectiveStatus]}
            </span>
          )}

          {opening && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/80 text-xs font-medium text-[var(--ink-primary)]">
              Загружаем…
            </div>
          )}
        </div>

        <div className="mt-2.5 space-y-1 px-0.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-[14px] font-medium leading-snug text-[var(--ink-primary)] group-hover:text-[var(--accent)] transition-colors line-clamp-2">
              {item.titleRu}
            </h3>
            {rating !== null && rating > 0 && (
              <span
                className="tabular-nums shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: rating >= 7.5 ? 'rgba(30, 126, 52, 0.1)' : 'var(--bg-subtle)',
                  color: rating >= 7.5 ? 'var(--rating-kp)' : 'var(--ink-secondary)',
                }}
              >
                {rating.toFixed(1)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[12px] text-[var(--ink-muted)] tabular-nums truncate">
            <span>{item.kind === 'series' ? 'Сериал' : 'Фильм'}</span>
            {item.releaseYear && (
              <>
                <span>·</span>
                <span>{item.releaseYear}</span>
              </>
            )}
            {item.genres[0] && (
              <>
                <span>·</span>
                <span className="truncate">{item.genres[0]}</span>
              </>
            )}
          </div>
        </div>
      </button>

      {user && (
        <button
          type="button"
          onClick={(e) => void handleQuickPlan(e)}
          title={effectiveStatus === 'Planned' ? 'Убрать из планов' : 'В планы'}
          aria-label={effectiveStatus === 'Planned' ? 'Убрать из планов' : 'В планы'}
          className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity rounded-lg bg-white/95 p-1.5 text-[var(--ink-primary)] border border-[var(--border-subtle)] hover:text-[var(--accent)] cursor-pointer"
        >
          {effectiveStatus === 'Planned' ? <Check size={14} weight="bold" className="text-[var(--accent)]" /> : <BookmarkSimple size={14} />}
        </button>
      )}
    </div>
  );
}
