import { describe, expect, it } from 'vitest';
import { extractErrorMessage } from '../src/api/client';

describe('API error extraction', () => {
  it('returns fallback for unknown errors', () => {
    expect(extractErrorMessage(new Error('boom'), 'Fallback')).toBe('Fallback');
  });
});
