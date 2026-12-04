import { useEffect, useRef, useState } from 'react';
import { FilmSlate } from '@phosphor-icons/react';

export type PosterKind = 'movie' | 'series' | 'article' | 'person' | 'still';

export interface PosterImageProps {
  src?: string | null;
  fallbackSrc?: string | null;
  alt: string;
  title?: string;
  subtitle?: string | null;
  year?: number | null;
  kind?: PosterKind;
  className?: string;
  eager?: boolean;
}

const ARCHIVAL_PALETTES = [
  { bg: '#B84231', fg: '#FFFBF7', muted: 'rgba(255, 251, 247, 0.72)', rule: 'rgba(255, 251, 247, 0.24)' },
  { bg: '#223A52', fg: '#F7F9FC', muted: 'rgba(247, 249, 252, 0.72)', rule: 'rgba(247, 249, 252, 0.24)' },
  { bg: '#394D3E', fg: '#F7FAF7', muted: 'rgba(247, 250, 247, 0.72)', rule: 'rgba(247, 250, 247, 0.24)' },
  { bg: '#8E6A32', fg: '#FFFDF7', muted: 'rgba(255, 253, 247, 0.75)', rule: 'rgba(255, 253, 247, 0.26)' },
  { bg: '#6B2737', fg: '#FFF7F9', muted: 'rgba(255, 247, 249, 0.72)', rule: 'rgba(255, 247, 249, 0.24)' },
  { bg: '#2D2B28', fg: '#F8F7F4', muted: 'rgba(248, 247, 244, 0.70)', rule: 'rgba(248, 247, 244, 0.22)' },
];

const KIND_LABELS: Record<PosterKind, string> = {
  movie: 'КИНО',
  series: 'СЕРИАЛ',
  article: 'ЖУРНАЛ',
  person: 'ПЕРСОНА',
  still: 'КАДР',
};

function pickPalette(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return ARCHIVAL_PALETTES[hash % ARCHIVAL_PALETTES.length];
}

function withRetryParam(url: string, attempt: number): string {
  if (attempt <= 0) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_r=${attempt}`;
}

function getInitials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '•';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function PosterImage(props: PosterImageProps) {
  const resetKey = `${props.src ?? ''}::${props.fallbackSrc ?? ''}`;
  return <PosterImageInner key={resetKey} {...props} />;
}

function PosterImageInner({
  src,
  fallbackSrc,
  alt,
  title,
  subtitle,
  year,
  kind = 'movie',
  className = 'h-full w-full object-cover',
  eager = false,
}: PosterImageProps) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(!src && !fallbackSrc);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const displayTitle = title ?? alt;
  const palette = pickPalette(displayTitle || 'Кинотека');

  const resolvedSrc = (() => {
    if (failed) return null;
    if (!src) return fallbackSrc ?? null;
    if (attempt === 0) return src;
    if (attempt === 1) return withRetryParam(src, 1);
    if (fallbackSrc && fallbackSrc !== src) return fallbackSrc;
    return withRetryParam(src, 2);
  })();

  function handleError() {
    if (attempt >= 2) {
      setFailed(true);
      return;
    }
    const nextAttempt = attempt + 1;
    const delay = nextAttempt === 1 ? 450 : 1200;
    timerRef.current = window.setTimeout(() => {
      setAttempt(nextAttempt);
    }, delay);
  }

  if (!resolvedSrc || failed) {
    if (kind === 'person') {
      return (
        <div
          className={`flex flex-col items-center justify-center select-none p-3 text-center ${className}`}
          style={{ backgroundColor: palette.bg, color: palette.fg }}
          role="img"
          aria-label={alt}
        >
          <span className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight">
            {getInitials(displayTitle)}
          </span>
          <span
            className="mt-1 text-[9px] uppercase tracking-[0.16em]"
            style={{ color: palette.muted }}
          >
            {KIND_LABELS.person}
          </span>
        </div>
      );
    }

    if (kind === 'still') {
      return (
        <div
          className={`flex flex-col items-center justify-center gap-1 select-none p-2 text-center ${className}`}
          style={{ backgroundColor: palette.bg, color: palette.fg }}
          role="img"
          aria-label={alt}
        >
          <FilmSlate size={18} weight="light" style={{ color: palette.muted }} />
          <span className="text-[10px] font-medium line-clamp-1" style={{ color: palette.fg }}>
            {subtitle ?? (displayTitle || KIND_LABELS.still)}
          </span>
        </div>
      );
    }

    return (
      <div
        className={`relative flex flex-col justify-between select-none p-3 sm:p-4 overflow-hidden ${className}`}
        style={{ backgroundColor: palette.bg, color: palette.fg }}
        role="img"
        aria-label={alt}
      >
        <div
          className="pointer-events-none absolute inset-2 rounded-md border"
          style={{ borderColor: palette.rule }}
        />

        <div className="relative z-10 flex items-center justify-between gap-1 text-[9px] font-semibold uppercase tracking-[0.14em] tabular-nums">
          <span style={{ color: palette.muted }}>{KIND_LABELS[kind]}</span>
          {year ? <span style={{ color: palette.muted }}>{year}</span> : <FilmSlate size={12} style={{ color: palette.muted }} />}
        </div>

        <div className="relative z-10 my-auto py-2">
          <div className="font-editorial text-[14px] sm:text-[15px] font-semibold leading-snug line-clamp-3">
            {displayTitle}
          </div>
          {subtitle && (
            <div className="mt-1 text-[10px] line-clamp-1" style={{ color: palette.muted }}>
              {subtitle}
            </div>
          )}
        </div>

        <div
          className="relative z-10 flex items-center justify-between text-[9px] uppercase tracking-[0.16em]"
          style={{ color: palette.muted }}
        >
          <span>Кинотека</span>
          <span>•</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {!loaded && <div className="absolute inset-0 animate-pulse bg-[var(--bg-subtle)]" />}
      <img
        src={resolvedSrc}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        onLoad={() => setLoaded(true)}
        onError={handleError}
        className={`${className} transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}
