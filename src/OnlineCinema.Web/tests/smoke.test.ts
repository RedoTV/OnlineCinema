import { describe, expect, it } from 'vitest';
import { extractErrorMessage } from '../src/api/client';
import { extractYoutubeId, parseEpisodeNumberFromFilename } from '../src/components/admin/adminTitleForm';
import { formatTimecode } from '../src/utils/date';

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
});
