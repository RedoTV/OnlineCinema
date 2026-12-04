import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilmSlate } from '@phosphor-icons/react';
import { cinemaApi } from '../api/client';
import type { TitleSummary } from '../types/cinema';

interface TitleCardProps {
  item: TitleSummary;
  onOpened?: () => void;
}

export function TitleCard({ item, onOpened }: TitleCardProps) {
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);

  const rating = item.kinopoiskRating ?? item.imdbRating ?? (item.localRatingCount > 0 ? item.localRatingAvg : null);

  async function handleOpen() {
    if (opening) return;
    if (item.localId) {
      onOpened?.();
      navigate(`/title/${item.localId}`);
      return;
    }

    const source = item.tmdbId ? 'tmdb' : item.kinopoiskId ? 'kinopoisk' : item.imdbId ? 'imdb' : null;
    const extId = item.tmdbId?.toString() ?? item.kinopoiskId?.toString() ?? item.imdbId ?? null;
    if (!source || !extId) return;

    setOpening(true);
    try {
      const detail = await cinemaApi.materializeTitle({ source, externalId: extId, kind: item.kind });
      onOpened?.();
      navigate(`/title/${detail.id}`);
    } finally {
      setOpening(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleOpen}
      disabled={opening}
      className="poster-card group text-left w-full focus:outline-none cursor-pointer disabled:opacity-70"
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
              <span className="truncate capitalize">{item.genres[0]}</span>
            </>
          )}
        </div>
      </div>
    </button>
  );
}
