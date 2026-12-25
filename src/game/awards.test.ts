import { describe, expect, it } from 'vitest';
import type { Player, RoundHistoryEntry } from '../types/game';
import { computeMatchStatsAndAwards } from './awards';

const PLAYERS: Player[] = [
  { id: 'p1', name: 'Anya', color: '#FF2E93', emoji: '🦊', timeline: [], tokens: 2 },
  { id: 'p2', name: 'Apa', color: '#00E5FF', emoji: '🐻', timeline: [], tokens: 2 },
  { id: 'p3', name: 'Bence', color: '#FFB800', emoji: '🚀', timeline: [], tokens: 2 },
];

describe('computeMatchStatsAndAwards', () => {
  it('computes player stats, streaks, and awards Mestertolvaj, Zenolexikon, Áldozat, and Széria', () => {
    const history: RoundHistoryEntry[] = [
      {
        roundNumber: 1,
        activePlayerId: 'p1',
        trackId: 't1',
        activePlayerCorrect: true,
        stealerPlayerId: null,
        attemptedStealerIds: [],
        bonusTokenAwarded: true,
        artistTitleMatched: true,
      },
      {
        roundNumber: 2,
        activePlayerId: 'p1',
        trackId: 't2',
        activePlayerCorrect: true,
        stealerPlayerId: null,
        attemptedStealerIds: [],
        bonusTokenAwarded: true,
        artistTitleMatched: true,
      },
      {
        roundNumber: 3,
        activePlayerId: 'p2',
        trackId: 't3',
        activePlayerCorrect: false,
        stealerPlayerId: 'p3',
        attemptedStealerIds: ['p3'],
        bonusTokenAwarded: false,
        artistTitleMatched: false,
      },
      {
        roundNumber: 4,
        activePlayerId: 'p2',
        trackId: 't4',
        activePlayerCorrect: false,
        stealerPlayerId: 'p3',
        attemptedStealerIds: ['p1', 'p3'],
        bonusTokenAwarded: false,
        artistTitleMatched: false,
      },
    ];

    const { statsByPlayerId, awards } = computeMatchStatsAndAwards(
      PLAYERS,
      history
    );

    expect(statsByPlayerId.p1.bestStreak).toBe(2);
    expect(statsByPlayerId.p1.bonusGuesses).toBe(2);
    expect(statsByPlayerId.p3.stealsWon).toBe(2);
    expect(statsByPlayerId.p2.timesStolenFrom).toBe(2);

    const titles = awards.map((a) => a.title);
    expect(titles).toContain('Mestertolvaj');
    expect(titles).toContain('Élő Zenelexikon');
    expect(titles).toContain('Elsőszámú Áldozat');
    expect(titles).toContain('Hibátlan Széria');
  });

  it('accumulates half-point partial guesses in Élő Zenelexikon', () => {
    const history: RoundHistoryEntry[] = [
      {
        roundNumber: 1,
        activePlayerId: 'p1',
        trackId: 't1',
        activePlayerCorrect: true,
        stealerPlayerId: null,
        attemptedStealerIds: [],
        bonusTokenAwarded: true,
        artistTitleMatched: false,
        bonusPointsByPlayerId: { p2: 0.5 },
      },
      {
        roundNumber: 2,
        activePlayerId: 'p1',
        trackId: 't2',
        activePlayerCorrect: true,
        stealerPlayerId: null,
        attemptedStealerIds: [],
        bonusTokenAwarded: true,
        artistTitleMatched: false,
        bonusPointsByPlayerId: { p2: 1 },
      },
    ];

    const { statsByPlayerId, awards } = computeMatchStatsAndAwards(
      PLAYERS,
      history
    );
    expect(statsByPlayerId.p2.bonusGuesses).toBe(1.5);
    const lexicon = awards.find((a) => a.id === 'music-lexicon');
    expect(lexicon?.title).toBe('Élő Zenelexikon');
    expect(lexicon?.subtitle).toContain('1,5');
  });
});
