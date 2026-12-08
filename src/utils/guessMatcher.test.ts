import { describe, expect, it } from 'vitest';
import { evaluateTrackGuess, normalizeGuessText } from './guessMatcher';

describe('guessMatcher', () => {
  it('normalizes Hungarian accents, casing, and remaster/version noise', () => {
    expect(normalizeGuessText('Ákos - Ilyenek voltunk (2012 Remastered)')).toBe(
      'akos ilyenek voltunk'
    );
    expect(normalizeGuessText('Bohemian Rhapsody - Remastered 2011')).toBe(
      'bohemian rhapsody'
    );
  });

  it('matches exact, accentless, multi-artist, and minor-typo guesses', () => {
    const queenRes = evaluateTrackGuess(
      { artist: 'Quen', title: 'Bohemian Rapsody' },
      { artists: 'Queen', title: 'Bohemian Rhapsody - Remastered 2011' }
    );
    expect(queenRes.artistMatched).toBe(true);
    expect(queenRes.titleMatched).toBe(true);
    expect(queenRes.bothMatched).toBe(true);

    const duetRes = evaluateTrackGuess(
      { artist: 'David Bowie', title: 'Under Pressure' },
      { artists: 'Queen, David Bowie', title: 'Under Pressure (Remastered)' }
    );
    expect(duetRes.bothMatched).toBe(true);

    const hungarianRes = evaluateTrackGuess(
      { artist: 'Akos', title: 'Ilyenek voltunk' },
      { artists: 'Ákos', title: 'Ilyenek voltunk' }
    );
    expect(hungarianRes.bothMatched).toBe(true);
  });

  it('rejects wrong or partial single-field guesses', () => {
    const partial = evaluateTrackGuess(
      { artist: 'Queen', title: 'Wrong Title' },
      { artists: 'Queen', title: 'Bohemian Rhapsody' }
    );
    expect(partial.artistMatched).toBe(true);
    expect(partial.titleMatched).toBe(false);
    expect(partial.bothMatched).toBe(false);
  });
});
