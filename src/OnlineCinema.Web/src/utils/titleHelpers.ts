import type { TitleSummary } from '../types/cinema';

export function getDisplayRating(
  t: Pick<TitleSummary, 'kinopoiskRating' | 'imdbRating' | 'localRatingAvg' | 'localRatingCount'>,
): number | null {
  return t.kinopoiskRating ?? t.imdbRating ?? (t.localRatingCount > 0 ? t.localRatingAvg : null);
}

export function resolveExternalRef(
  t: Pick<TitleSummary, 'tmdbId' | 'kinopoiskId' | 'imdbId'>,
): { source: 'tmdb' | 'kinopoisk' | 'imdb'; externalId: string } | null {
  if (t.tmdbId) return { source: 'tmdb', externalId: String(t.tmdbId) };
  if (t.kinopoiskId) return { source: 'kinopoisk', externalId: String(t.kinopoiskId) };
  if (t.imdbId) return { source: 'imdb', externalId: t.imdbId };
  return null;
}
