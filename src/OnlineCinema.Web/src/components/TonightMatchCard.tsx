import { Link } from 'react-router-dom';
import { PosterImage } from './PosterImage';
import type { TonightCandidate } from '../types/cinema';

export function TonightMatchCard({ pick }: { pick: TonightCandidate }) {
  const t = pick.title;
  const rating = t.kinopoiskRating ?? t.imdbRating ?? (t.localRatingCount > 0 ? t.localRatingAvg : null);
  const matched = pick.matchedGenres ?? [];
  const missing = pick.missingGenres ?? [];
  const isStrictFullMatch = pick.isExactMatch !== false && missing.length === 0;

  const posterBox = (
    <div className="poster-frame w-24 sm:w-28 aspect-[2/3] shrink-0">
      <PosterImage
        src={t.posterUrl}
        fallbackSrc={t.backdropUrl}
        alt={t.titleRu}
        title={t.titleRu}
        subtitle={t.titleOriginal}
        year={t.releaseYear}
        kind={t.kind}
      />
    </div>
  );

  return (
    <div className="surface-card p-4 sm:p-5 flex gap-4 sm:gap-5 items-start">
      {t.localId ? <Link to={`/title/${t.localId}`}>{posterBox}</Link> : posterBox}

      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className="inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums"
            style={{
              backgroundColor: isStrictFullMatch && matched.length > 0 ? 'rgba(30, 126, 52, 0.11)' : 'var(--accent-soft)',
              color: isStrictFullMatch && matched.length > 0 ? 'var(--rating-kp)' : 'var(--accent)',
            }}
          >
            {isStrictFullMatch && matched.length > 0
              ? `Точное совпадение · ${pick.matchScore}%`
              : `Сходство ${pick.matchScore}%`}
          </span>
          {rating !== null && rating > 0 && (
            <span
              className="tabular-nums rounded px-2 py-0.5 text-xs font-semibold"
              style={{
                backgroundColor: rating >= 7.5 ? 'rgba(30, 126, 52, 0.1)' : 'var(--bg-subtle)',
                color: rating >= 7.5 ? 'var(--rating-kp)' : 'var(--ink-secondary)',
              }}
            >
              {rating.toFixed(1)}
            </span>
          )}
        </div>

        <div>
          {t.localId ? (
            <Link
              to={`/title/${t.localId}`}
              className="font-editorial text-lg sm:text-xl font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)] transition-colors line-clamp-2"
            >
              {t.titleRu}
            </Link>
          ) : (
            <h3 className="font-editorial text-lg sm:text-xl font-semibold text-[var(--ink-primary)] line-clamp-2">
              {t.titleRu}
            </h3>
          )}
          <div className="mt-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
            {t.kind === 'series' ? 'Сериал' : 'Фильм'}
            {t.releaseYear ? ` · ${t.releaseYear}` : ''}
            {t.runtimeMinutes ? ` · ${t.runtimeMinutes} мин` : ''}
            {t.genres.length > 0 ? ` · ${t.genres.slice(0, 3).join(', ')}` : ''}
          </div>
        </div>

        {(matched.length > 0 || missing.length > 0) && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {matched.map((g) => (
              <span
                key={`m-${g}`}
                className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--ink-primary)]"
              >
                ✓ {g}
              </span>
            ))}
            {missing.map((g) => (
              <span
                key={`x-${g}`}
                className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--ink-muted)] line-through"
              >
                {g}
              </span>
            ))}
          </div>
        )}

        <ul className="space-y-1 text-xs text-[var(--ink-secondary)]">
          {pick.reasons.map((r, i) => (
            <li key={i}>• {r}</li>
          ))}
        </ul>

        {pick.aiPitch && (
          <div className="rounded-r-lg border-l-2 border-[var(--accent)] bg-[var(--accent-soft)]/70 px-3 py-2 text-xs text-[var(--ink-primary)] leading-relaxed">
            <span className="font-semibold text-[var(--accent-hover)]">Совет AI-куратора: </span>
            {pick.aiPitch}
          </div>
        )}

        {t.shortDescription && (
          <p className="text-xs leading-relaxed text-[var(--ink-muted)] line-clamp-2">{t.shortDescription}</p>
        )}
      </div>
    </div>
  );
}
