import { describe, expect, it } from 'vitest';
import { extractErrorMessage } from '../src/api/client';
import { extractYoutubeId, parseEpisodeNumberFromFilename } from '../src/components/admin/adminTitleForm';
import { formatTimecode } from '../src/utils/date';
import { formatActiveStreamTitle, formatOnlineLabel } from '../src/utils/playbackLabels';
import { getDisplayRating, resolveExternalRef } from '../src/utils/titleHelpers';
import {
  CINEMA_BLITZ_QUESTIONS,
  evaluateFrameCatch,
  getCoopGoal,
  normalizePlayerNames,
  shuffleQuestions,
} from '../src/utils/tonightMiniGame';
import {
  FLAPPY_PIPE_SPACING,
  createInitialFlappyState,
  flapBird,
  getPipeColumnSpec,
  stepFlappyState,
} from '../src/utils/flappyEngine';

describe('API error extraction', () => {
  it('returns fallback for unknown errors', () => {
    expect(extractErrorMessage(new Error('boom'), 'Fallback')).toBe('Fallback');
  });
});

describe('v3.8 admin & playback helpers', () => {
  it('parses episode numbers from filenames', () => {
    expect(parseEpisodeNumberFromFilename('S01E05.mp4')).toBe(5);
    expect(parseEpisodeNumberFromFilename('03 - Pilot.mkv')).toBe(3);
    expect(parseEpisodeNumberFromFilename('серия 12.mp4')).toBe(12);
    expect(parseEpisodeNumberFromFilename('bonus-clip.mp4')).toBeNull();
  });

  it('extracts YouTube IDs from URLs and raw IDs', () => {
    expect(extractYoutubeId('R1KrYM4Srn0')).toBe('R1KrYM4Srn0');
    expect(extractYoutubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s')).toBe('dQw4w9WgXcQ');
    expect(extractYoutubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('formats playback timecodes reliably', () => {
    expect(formatTimecode(185)).toBe('03:05');
    expect(formatTimecode(3665)).toBe('1:01:05');
  });

  it('strips repeated title prefix into clean episode labels', () => {
    const choice = { name: 'Любовь под прикрытием / 나의 유죄인간 S01E4', cursor: 'c1', playable: true, season: 1, episode: 4, isHls: true };
    expect(formatOnlineLabel(choice, 'episode', 'Любовь под прикрытием', [])).toBe('4 серия');
    expect(formatActiveStreamTitle({ label: choice.name, season: 1, episode: 4 }, 'series', [])).toBe('Сезон 1 · Серия 4');
  });
});

describe('tonight curating mini-games', () => {
  it('provides at least 10 valid cinema blitz riddles', () => {
    expect(CINEMA_BLITZ_QUESTIONS.length).toBeGreaterThanOrEqual(10);
    for (const q of CINEMA_BLITZ_QUESTIONS) {
      expect(q.clue.trim().length).toBeGreaterThan(10);
      expect(q.options.length).toBe(3);
      expect(new Set(q.options).size).toBe(3);
      expect(q.answerIndex).toBeGreaterThanOrEqual(0);
      expect(q.answerIndex).toBeLessThan(3);
    }
    const shuffled = shuffleQuestions(CINEMA_BLITZ_QUESTIONS);
    expect(shuffled.length).toBe(CINEMA_BLITZ_QUESTIONS.length);
  });

  it('evaluates frame catch accuracy zones accurately', () => {
    expect(evaluateFrameCatch(50)).toEqual({ verdict: 'perfect', points: 100, label: 'Идеальный дубль! +100' });
    expect(evaluateFrameCatch(62)).toEqual({ verdict: 'good', points: 50, label: 'Хороший кадр +50' });
    expect(evaluateFrameCatch(15)).toEqual({ verdict: 'miss', points: 0, label: 'Не в фокусе' });
  });

  it('normalizes player names and computes co-op milestone goals', () => {
    expect(normalizePlayerNames([])).toEqual(['Игрок']);
    expect(normalizePlayerNames(['Аня', ' ', 'Аня'])).toEqual(['Аня', 'Игрок 2', 'Аня (3)']);
    expect(getCoopGoal(0)).toEqual({ currentTarget: 300, level: 1, progressPct: 0 });
    expect(getCoopGoal(150)).toEqual({ currentTarget: 300, level: 1, progressPct: 50 });
    expect(getCoopGoal(450)).toEqual({ currentTarget: 600, level: 2, progressPct: 50 });
  });
});

describe('Cinema Flappy engine', () => {
  it('generates identical deterministic columns for equal seeds', () => {
    const a0 = getPipeColumnSpec(0, 77742);
    const b0 = getPipeColumnSpec(0, 77742);
    const a5 = getPipeColumnSpec(5, 77742);
    const c5 = getPipeColumnSpec(5, 99999);

    expect(a0).toEqual(b0);
    expect(a5.pickup).toBe('shield');
    expect(a5.gapY).not.toBe(c5.gapY);
  });

  it('steps physics on flap, keeps shield protection on one hit, and ends run on unshielded crash', () => {
    let state = createInitialFlappyState(12345);
    expect(state.phase).toBe('ready');
    expect(state.pipes.length).toBe(4);
    expect(state.pipes[1].x - state.pipes[0].x).toBe(FLAPPY_PIPE_SPACING);

    state = flapBird(state);
    expect(state.phase).toBe('playing');
    expect(state.velocityY).toBeLessThan(0);

    const moved = stepFlappyState(state, 0.016, 1000);
    expect(moved.distanceX).toBeGreaterThan(0);

    // Shield absorbs floor collision once and grants temporary invulnerability
    const shieldedFloorHit = stepFlappyState({ ...moved, hasShield: true, birdY: 290 }, 0.016, 2000);
    expect(shieldedFloorHit.phase).toBe('playing');
    expect(shieldedFloorHit.hasShield).toBe(false);
    expect(shieldedFloorHit.invulnerableUntilMs).toBeGreaterThan(2000);

    // Unshielded floor hit terminates the run
    const fatalHit = stepFlappyState({ ...moved, hasShield: false, birdY: 290, invulnerableUntilMs: 0 }, 0.016, 4000);
    expect(fatalHit.phase).toBe('dead');
  });
});

describe('shared title helpers', () => {
  it('resolves display ratings and external IDs consistently', () => {
    expect(
      getDisplayRating({ kinopoiskRating: 8.6, imdbRating: 8.5, localRatingAvg: 9, localRatingCount: 3 }),
    ).toBe(8.6);
    expect(
      getDisplayRating({ kinopoiskRating: null, imdbRating: null, localRatingAvg: 8.2, localRatingCount: 2 }),
    ).toBe(8.2);
    expect(
      getDisplayRating({ kinopoiskRating: null, imdbRating: null, localRatingAvg: 0, localRatingCount: 0 }),
    ).toBeNull();
    expect(resolveExternalRef({ tmdbId: 550, kinopoiskId: 361, imdbId: 'tt0137523' })).toEqual({
      source: 'tmdb',
      externalId: '550',
    });
    expect(resolveExternalRef({ tmdbId: null, kinopoiskId: null, imdbId: 'tt0137523' })).toEqual({
      source: 'imdb',
      externalId: 'tt0137523',
    });
    expect(resolveExternalRef({ tmdbId: null, kinopoiskId: null, imdbId: null })).toBeNull();
  });
});
