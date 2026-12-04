import type { TitleDetail } from '../../types/cinema';

export interface TitleFormState {
  kind: 'movie' | 'series';
  titleRu: string;
  titleOriginal: string;
  tagline: string;
  shortDescription: string;
  description: string;
  releaseYear: string;
  runtimeMinutes: string;
  ageRating: string;
  posterUrl: string;
  backdropUrl: string;
  trailerYoutubeId: string;
  externalPlayerUrl: string;
  kinopoiskRating: string;
  imdbRating: string;
  genres: string[];
  countries: string[];
  isPublished: boolean;
  isFeatured: boolean;
}

export const EMPTY_TITLE_FORM: TitleFormState = {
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
  genres: ['драма', 'триллер'],
  countries: ['Россия'],
  isPublished: true,
  isFeatured: false,
};

export function extractYoutubeId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    const vParam = u.searchParams.get('v');
    if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) return vParam;
    const parts = u.pathname.split('/').filter(Boolean);
    const last = parts.at(-1) ?? '';
    if (/^[A-Za-z0-9_-]{11}$/.test(last)) return last;
  } catch {
    // Plain non-URL text, keep trimmed value
  }
  return trimmed;
}

export function parseEpisodeNumberFromFilename(filename: string): number | null {
  const base = filename.replace(/\.[^.]+$/, '');
  const sxe = /(?:s\d+\s*)?(?:e|ep|episode|серия|с)\s*[-_. ]*0*(\d{1,3})\b/i.exec(base);
  if (sxe) return Number(sxe[1]);
  const leading = /^0*(\d{1,3})(?:[-_. ]|$)/.exec(base);
  if (leading) return Number(leading[1]);
  return null;
}

export function detailToFormState(detail: TitleDetail): TitleFormState {
  return {
    kind: detail.kind,
    titleRu: detail.titleRu,
    titleOriginal: detail.titleOriginal ?? '',
    tagline: detail.tagline ?? '',
    shortDescription: detail.shortDescription ?? '',
    description: detail.description ?? '',
    releaseYear: detail.releaseYear?.toString() ?? '',
    runtimeMinutes: detail.runtimeMinutes?.toString() ?? '',
    ageRating: detail.ageRating ?? '16+',
    posterUrl: detail.posterUrl?.startsWith('/api/media/image') ? '' : detail.posterUrl ?? '',
    backdropUrl: detail.backdropUrl?.startsWith('/api/media/image') ? '' : detail.backdropUrl ?? '',
    trailerYoutubeId: detail.trailerYoutubeId ?? '',
    externalPlayerUrl: detail.externalPlayerUrl ?? '',
    kinopoiskRating: detail.kinopoiskRating?.toString() ?? '',
    imdbRating: detail.imdbRating?.toString() ?? '',
    genres: detail.genres,
    countries: detail.countries.length > 0 ? detail.countries : ['Россия'],
    isPublished: detail.isPublished,
    isFeatured: detail.isFeatured,
  };
}
