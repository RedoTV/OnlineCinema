import type { OnlineChoice, SeasonItem } from '../types/cinema';

const GENERIC_EPISODE_RE = /^(?:эпизод|серия|episode)\s*\d+$/i;

export function isNonGenericEpisodeName(name?: string | null): boolean {
  if (!name) return false;
  const trimmed = name.trim();
  return Boolean(trimmed) && !GENERIC_EPISODE_RE.test(trimmed);
}

export function formatOnlineLabel(
  choice: OnlineChoice,
  levelKind: string,
  titleRu: string,
  seasons: SeasonItem[],
): string {
  if (levelKind === 'season' && choice.season != null) {
    return `Сезон ${choice.season}`;
  }

  if (choice.playable && choice.episode != null) {
    const seasonObj =
      choice.season != null
        ? seasons.find((s) => s.seasonNumber === choice.season)
        : seasons[0];
    const matchedEp = seasonObj?.episodes.find((ep) => ep.episodeNumber === choice.episode);
    if (matchedEp && isNonGenericEpisodeName(matchedEp.name)) {
      return `${choice.episode}. ${matchedEp.name.trim()}`;
    }
    return `${choice.episode} серия`;
  }

  const escapedTitle = titleRu.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = choice.name
    .replace(new RegExp(`^${escapedTitle}(?:\\s*\\/\\s*[^\\s/][^S]*)?\\s*`, 'i'), '')
    .trim();
  return stripped || choice.name;
}

export function formatActiveStreamTitle(
  stream: { label: string; season?: number | null; episode?: number | null },
  kind: 'movie' | 'series',
  seasons: SeasonItem[],
): string {
  if (kind === 'series' && stream.season != null && stream.episode != null) {
    const matchedEp = seasons
      .find((s) => s.seasonNumber === stream.season)
      ?.episodes.find((ep) => ep.episodeNumber === stream.episode);
    if (matchedEp && isNonGenericEpisodeName(matchedEp.name)) {
      return `Сезон ${stream.season} · Серия ${stream.episode} — ${matchedEp.name.trim()}`;
    }
    return `Сезон ${stream.season} · Серия ${stream.episode}`;
  }
  return stream.label;
}
