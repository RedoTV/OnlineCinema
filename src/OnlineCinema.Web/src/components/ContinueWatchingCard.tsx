import { Link } from 'react-router-dom';
import { Clock, Play, X } from '@phosphor-icons/react';
import { PosterImage } from './PosterImage';
import { formatTimecode } from '../utils/date';
import type { ContinueWatchingItem } from '../types/cinema';

export function ContinueWatchingCard({
  item,
  onRemove,
}: {
  item: ContinueWatchingItem;
  onRemove?: (titleId: number) => void;
}) {
  const pct =
    item.durationSeconds > 0
      ? Math.min(100, Math.max(4, Math.round((item.positionSeconds / item.durationSeconds) * 100)))
      : 4;

  const qs = new URLSearchParams();
  if (item.positionSeconds > 0) qs.set('t', String(item.positionSeconds));
  if (item.seasonNumber != null) qs.set('s', String(item.seasonNumber));
  if (item.episodeNumber != null) qs.set('e', String(item.episodeNumber));
  const query = qs.toString();
  const href = query ? `/title/${item.titleId}?${query}` : `/title/${item.titleId}`;

  const timeLabel = formatTimecode(item.positionSeconds);
  const subtitle =
    item.seasonNumber && item.episodeNumber
      ? `S${String(item.seasonNumber).padStart(2, '0')}·E${String(item.episodeNumber).padStart(2, '0')} · ${timeLabel}`
      : item.durationSeconds > 0
        ? `${timeLabel} / ${formatTimecode(item.durationSeconds)}`
        : timeLabel;

  return (
    <div className="surface-card group relative flex items-center gap-3.5 p-3 hover:border-[var(--border-strong)] transition-colors">
      <Link to={href} className="flex min-w-0 flex-1 items-center gap-3.5 focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-lg">
        <div className="relative h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-subtle)]">
          <PosterImage src={item.posterUrl} alt={item.titleRu} title={item.titleRu} kind={item.kind} />
          <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity">
            <Play size={14} weight="fill" className="text-white" />
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-1.5 pr-4">
          <div className="truncate text-sm font-medium text-[var(--ink-primary)] group-hover:text-[var(--accent)] transition-colors">
            {item.titleRu}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)] tabular-nums">
            <Clock size={13} className="shrink-0" />
            <span className="truncate">{subtitle}</span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </Link>

      {onRemove && (
        <button
          type="button"
          onClick={() => onRemove(item.titleId)}
          title="Убрать из продолжения просмотра"
          aria-label={`Убрать «${item.titleRu}» из продолжения просмотра`}
          className="absolute top-2 right-2 rounded-md p-1 text-[var(--ink-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] transition-opacity cursor-pointer"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}
