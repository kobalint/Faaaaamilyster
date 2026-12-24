import { describe, expect, it } from 'vitest';
import {
  addPlayerMidGame,
  advanceTurn,
  buyFreeCardWithTokens,
  confirmPlacement,
  createGame,
  drawNextTrack,
  forceSkipTurn,
  isValidPlacement,
  MAX_PLAYERS,
  MAX_TOKENS,
  overrideCurrentTrackYearOnReveal,
  revealAndScore,
  skipTrackWithToken,
  submitPlayerGuess,
  toggleBonusTokenOnReveal,
  toggleStealAttempt,
} from './engine';
import { computeMatchStatsAndAwards } from './awards';
import type { GameSettings, PlayerSetupInput, Track } from '../types/game';

function makeTrack(id: string, year: number): Track {
  return {
    id,
    uri: `spotify:track:${id}`,
    title: `Song ${id}`,
    artists: `Artist ${id}`,
    albumName: `Album ${id}`,
    releaseDate: String(year),
    year,
    originalYear: year,
    durationMs: 180000,
  };
}

const PLAYERS: PlayerSetupInput[] = [
  { id: 'p1', name: 'Anya', color: '#FF2E93', emoji: '🦊' },
  { id: 'p2', name: 'Apa', color: '#00E5FF', emoji: '🐻' },
  { id: 'p3', name: 'Bence', color: '#FFB800', emoji: '🚀' },
];

const SETTINGS: GameSettings = {
  targetCards: 5,
  enableTokens: true,
  startingTokens: 2,
  startAtMiddle: false,
  playlistIds: ['demo'],
  playlistNames: ['Demo'],
  isDemoMode: true,
};

describe('isValidPlacement', () => {
  const timeline = [makeTrack('a', 1980), makeTrack('b', 1995), makeTrack('c', 2010)];

  it('validates before, between, after, and exact year ties', () => {
    expect(isValidPlacement(timeline, 0, 1975)).toBe(true);
    expect(isValidPlacement(timeline, 0, 1980)).toBe(true); // tie before
    expect(isValidPlacement(timeline, 1, 1980)).toBe(true); // tie after
    expect(isValidPlacement(timeline, 1, 1990)).toBe(true);
    expect(isValidPlacement(timeline, 1, 1995)).toBe(true);
    expect(isValidPlacement(timeline, 2, 1995)).toBe(true);
    expect(isValidPlacement(timeline, 3, 2020)).toBe(true);
    expect(isValidPlacement(timeline, 0, 1981)).toBe(false);
    expect(isValidPlacement(timeline, 1, 1996)).toBe(false);
    expect(isValidPlacement(timeline, 3, 2009)).toBe(false);
  });
});

describe('Hitster game engine flow', () => {
  it('deals 1 starter card and starting tokens to each player', () => {
    const tracks = Array.from({ length: 12 }, (_, i) =>
      makeTrack(`t${i}`, 1970 + i * 3)
    );
    const state = createGame(PLAYERS, tracks, SETTINGS);

    expect(state.players).toHaveLength(3);
    state.players.forEach((p) => {
      expect(p.timeline).toHaveLength(1);
      expect(p.tokens).toBe(2);
    });
    expect(state.deck).toHaveLength(9);
    expect(state.turnPhase).toBe('ready');
  });

  it('awards card to active player on correct placement', () => {
    const state = createGame(
      PLAYERS,
      Array.from({ length: 10 }, (_, i) => makeTrack(`t${i}`, 1980 + i)),
      { ...SETTINGS, enableTokens: false }
    );
    const listening = drawNextTrack(state);
    const activeStarterYear = listening.players[0].timeline[0].year;
    const currentYear = listening.currentTrack!.year;
    const slot = currentYear <= activeStarterYear ? 0 : 1;

    const revealed = confirmPlacement(listening, slot);
    expect(revealed.turnPhase).toBe('reveal');
    expect(revealed.revealOutcome?.activePlayerCorrect).toBe(true);
    expect(revealed.players[0].timeline).toHaveLength(2);
  });

  it('handles steal attempts, token deduction, and stealer winning the game', () => {
    const tracks = [
      makeTrack('s1', 1990), // p1 starter
      makeTrack('s2', 1980), // p2 starter
      makeTrack('s3', 2000), // p3 starter
      makeTrack('d1', 1975), // drawn card -> should go at slot 0 (< 1990)
      makeTrack('d2', 2005),
      makeTrack('d3', 2010),
      makeTrack('d4', 2015),
      makeTrack('d5', 2020),
    ];
    let state = createGame(PLAYERS, tracks, { ...SETTINGS, targetCards: 2 });
    // Force deterministic timelines & currentTrack
    state = {
      ...state,
      players: [
        { ...state.players[0], timeline: [makeTrack('s1', 1990)], tokens: 2 },
        { ...state.players[1], timeline: [makeTrack('s2', 1980)], tokens: 2 },
        { ...state.players[2], timeline: [makeTrack('s3', 2000)], tokens: 2 },
      ],
      currentTrack: makeTrack('d1', 1975),
      turnPhase: 'listening',
    };

    // p1 wrongly guesses slot 1 (after 1990)
    state = confirmPlacement(state, 1);
    expect(state.turnPhase).toBe('steal');

    // p2 steals slot 0 (before 1990 -> correct!)
    state = toggleStealAttempt(state, 'p2', 0);
    expect(state.stealAttempts).toHaveLength(1);

    // Cannot steal active player's chosen slot
    const blocked = toggleStealAttempt(state, 'p3', 1);
    expect(blocked.stealAttempts).toHaveLength(1);

    state = revealAndScore(state);
    expect(state.turnPhase).toBe('reveal');
    expect(state.revealOutcome?.activePlayerCorrect).toBe(false);
    expect(state.revealOutcome?.stealerPlayerId).toBe('p2');
    expect(state.players[1].tokens).toBe(1); // spent 1 token
    expect(state.players[1].timeline.map((t) => t.year)).toEqual([1975, 1980]);

    // p2 now has 2 cards === targetCards -> gameover!
    state = advanceTurn(state);
    expect(state.turnPhase).toBe('gameover');
    expect(state.winnerId).toBe('p2');
  });

  it('enforces bonus token cap at 5 and supports undo toggle', () => {
    let state = createGame(
      PLAYERS,
      Array.from({ length: 10 }, (_, i) => makeTrack(`t${i}`, 1980 + i)),
      SETTINGS
    );
    state = {
      ...state,
      players: state.players.map((p, i) =>
        i === 0 ? { ...p, tokens: MAX_TOKENS - 1 } : p
      ),
      currentTrack: makeTrack('x', 2020),
      selectedSlotIndex: 1,
      turnPhase: 'listening',
    };
    state = revealAndScore(state);
    state = toggleBonusTokenOnReveal(state);
    expect(state.players[0].tokens).toBe(MAX_TOKENS);
    expect(state.revealOutcome?.bonusTokenAwarded).toBe(true);

    // Undo toggle
    state = toggleBonusTokenOnReveal(state);
    expect(state.players[0].tokens).toBe(MAX_TOKENS - 1);
    expect(state.revealOutcome?.bonusTokenAwarded).toBe(false);
  });

  it('supports 1-token skip and 3-token free card purchase', () => {
    let state = createGame(
      PLAYERS,
      Array.from({ length: 10 }, (_, i) => makeTrack(`t${i}`, 1970 + i * 2)),
      { ...SETTINGS, startingTokens: 3, targetCards: 3 }
    );
    // Buy free card on ready phase
    state = buyFreeCardWithTokens(state);
    expect(state.players[0].tokens).toBe(0);
    expect(state.players[0].timeline).toHaveLength(2);
    expect(state.turnPhase).toBe('ready');

    // Give p1 1 token and skip track during listening
    state = {
      ...state,
      players: state.players.map((p, i) => (i === 0 ? { ...p, tokens: 1 } : p)),
    };
    state = drawNextTrack(state);
    const firstId = state.currentTrack!.id;
    state = skipTrackWithToken(state);
    expect(state.players[0].tokens).toBe(0);
    expect(state.currentTrack!.id).not.toBe(firstId);
    expect(state.discardPile.map((t) => t.id)).toContain(firstId);
  });

  it('recalculates reveal outcome when year is overridden mid-reveal', () => {
    let state = createGame(
      PLAYERS,
      Array.from({ length: 10 }, (_, i) => makeTrack(`t${i}`, 1970 + i)),
      { ...SETTINGS, enableTokens: false }
    );
    state = {
      ...state,
      players: [
        { ...state.players[0], timeline: [makeTrack('s1', 1990)] },
        state.players[1],
        state.players[2],
      ],
      currentTrack: makeTrack('remaster', 2018), // Spotify says 2018 (remaster)
      turnPhase: 'listening',
    };
    // Player knew the song is from 1985 and placed at slot 0 (< 1990)
    state = confirmPlacement(state, 0);
    expect(state.revealOutcome?.activePlayerCorrect).toBe(false);
    expect(state.discardPile.map((t) => t.id)).toContain('remaster');

    // Player overrides year to 1985
    state = overrideCurrentTrackYearOnReveal(state, 1985);
    expect(state.revealOutcome?.activePlayerCorrect).toBe(true);
    expect(state.players[0].timeline.map((t) => t.year)).toEqual([1985, 1990]);
    expect(state.discardPile.map((t) => t.id)).not.toContain('remaster');
  });

  it('reshuffles discard pile when deck is empty', () => {
    let state = createGame(
      PLAYERS,
      Array.from({ length: 8 }, (_, i) => makeTrack(`t${i}`, 1970 + i)),
      SETTINGS
    );
    state = {
      ...state,
      deck: [],
      discardPile: [makeTrack('recycled', 1999)],
    };
    const next = drawNextTrack(state);
    expect(next.currentTrack?.id).toBe('recycled');
    expect(next.discardPile).toHaveLength(0);
  });

  it('stores trimmed artist/title guess on confirmPlacement and clears on next turn', () => {
    let state = createGame(
      PLAYERS,
      Array.from({ length: 10 }, (_, i) => makeTrack(`t${i}`, 1970 + i)),
      { ...SETTINGS, enableTokens: false }
    );
    state = drawNextTrack(state);

    // Whitespace-only guess normalizes to null
    const noGuess = confirmPlacement(state, 0, { artist: '   ', title: '' });
    expect(noGuess.currentGuess).toBeNull();

    // Non-empty guess is trimmed, preserved on reveal, and cleared on advanceTurn
    const withGuess = confirmPlacement(state, 0, {
      artist: '  Omega  ',
      title: '  Gyöngyhajú lány ',
    });
    expect(withGuess.turnPhase).toBe('reveal');
    expect(withGuess.currentGuess).toEqual({
      artist: 'Omega',
      title: 'Gyöngyhajú lány',
    });

    const nextTurn = advanceTurn(withGuess);
    expect(nextTurn.currentGuess).toBeNull();
  });

  it('supports up to 10 players and rejects 11 players', () => {
    expect(MAX_PLAYERS).toBe(10);
    const tenPlayers: PlayerSetupInput[] = Array.from({ length: 10 }, (_, i) => ({
      id: `p${i + 1}`,
      name: `Játékos ${i + 1}`,
      color: '#FF2E93',
      emoji: '🦊',
    }));
    const tracks = Array.from({ length: 15 }, (_, i) =>
      makeTrack(`m${i}`, 1970 + i * 2)
    );

    const game = createGame(tenPlayers, tracks, SETTINGS);
    expect(game.players).toHaveLength(10);
    expect(game.deck).toHaveLength(5);

    const elevenPlayers: PlayerSetupInput[] = [
      ...tenPlayers,
      { id: 'p11', name: 'Tizenegyedik', color: '#00E5FF', emoji: '🐻' },
    ];
    expect(() =>
      createGame(
        elevenPlayers,
        Array.from({ length: 16 }, (_, i) => makeTrack(`x${i}`, 1970 + i)),
        SETTINGS
      )
    ).toThrow(/10/);
  });

  it('adds late-joining player mid-game with sorted starter cards and preserves current turn', () => {
    const tracks = Array.from({ length: 15 }, (_, i) =>
      makeTrack(`t${i}`, 2010 - i * 3)
    );
    let state = createGame(PLAYERS, tracks, { ...SETTINGS, targetCards: 5 });
    state = drawNextTrack(state);
    const activeIdBefore = state.players[state.currentPlayerIndex].id;

    // 2 starter cards should be dealt and sorted ascending, leaving current turn intact
    const withLate2 = addPlayerMidGame(
      state,
      { id: 'p4', name: 'Későn érkező', color: '#22C55E', emoji: '🐸' },
      2
    );
    expect(withLate2.players).toHaveLength(4);
    expect(withLate2.players[withLate2.currentPlayerIndex].id).toBe(activeIdBefore);
    expect(withLate2.turnPhase).toBe('listening');

    const p4 = withLate2.players[3];
    expect(p4.timeline).toHaveLength(2);
    expect(p4.timeline[0].year).toBeLessThanOrEqual(p4.timeline[1].year);
    expect(p4.tokens).toBe(2);

    // 0 starter cards and >targetCards clamping (< targetCards = 4)
    const withZero = addPlayerMidGame(
      withLate2,
      { id: 'p5', name: 'Nullás', color: '#A855F7', emoji: '🦄' },
      0
    );
    expect(withZero.players[4].timeline).toHaveLength(0);

    const withClamped = addPlayerMidGame(
      withZero,
      { id: 'p6', name: 'Túl sok', color: '#FFB800', emoji: '🚀' },
      99
    );
    expect(withClamped.players[5].timeline).toHaveLength(4);
  });

  it('forceSkipTurn preserves drawn track in discardPile and advances cleanly without changing tokens', () => {
    const tracks = Array.from({ length: 12 }, (_, i) =>
      makeTrack(`f${i}`, 1975 + i * 2)
    );
    const listening = drawNextTrack(createGame(PLAYERS, tracks, SETTINGS));
    const drawnId = listening.currentTrack!.id;
    const p1TimelineBefore = listening.players[0].timeline.length;
    const p1TokensBefore = listening.players[0].tokens;

    const skipped = forceSkipTurn(listening);
    expect(skipped.turnPhase).toBe('ready');
    expect(skipped.roundNumber).toBe(2);
    expect(skipped.currentPlayerIndex).toBe(1);
    expect(skipped.currentTrack).toBeNull();
    expect(skipped.discardPile.map((t) => t.id)).toContain(drawnId);
    expect(skipped.players[0].timeline).toHaveLength(p1TimelineBefore);
    expect(skipped.players[0].tokens).toBe(p1TokensBefore);
  });

  it('auto-awards bonus token on fuzzy artist + title match and keeps manual undo toggle', () => {
    let state = createGame(
      PLAYERS,
      Array.from({ length: 10 }, (_, i) => makeTrack(`g${i}`, 1980 + i)),
      SETTINGS
    );
    state = {
      ...state,
      players: state.players.map((p, i) =>
        i === 0 ? { ...p, timeline: [makeTrack('base', 1990)], tokens: 2 } : p
      ),
      currentTrack: {
        ...makeTrack('q1', 1975),
        artists: 'Queen',
        title: 'Bohemian Rhapsody - Remastered 2011',
      },
      currentGuess: { artist: 'Quen', title: 'Bohemian Rapsody' },
      selectedSlotIndex: 0,
      turnPhase: 'listening',
    };

    const revealed = revealAndScore(state);
    expect(revealed.revealOutcome?.autoGuessResult?.bothMatched).toBe(true);
    expect(revealed.revealOutcome?.bonusTokenAwarded).toBe(true);
    expect(revealed.players[0].tokens).toBe(3);
    expect(revealed.roundHistory).toHaveLength(1);
    expect(revealed.roundHistory?.[0].artistTitleMatched).toBe(true);

    // Manual override can revoke auto-awarded bonus token
    const toggledOff = toggleBonusTokenOnReveal(revealed);
    expect(toggledOff.revealOutcome?.bonusTokenAwarded).toBe(false);
    expect(toggledOff.players[0].tokens).toBe(2);
    expect(toggledOff.roundHistory?.[0].bonusTokenAwarded).toBe(false);
  });

  it('refunds 1 token to successful stealer when refundTokenOnSuccessfulSteal is enabled and reverses cleanly on year override', () => {
    let state = createGame(
      PLAYERS,
      Array.from({ length: 10 }, (_, i) => makeTrack(`r${i}`, 1980 + i)),
      { ...SETTINGS, startingTokens: 3, refundTokenOnSuccessfulSteal: true }
    );
    state = {
      ...state,
      players: [
        { ...state.players[0], timeline: [makeTrack('s1', 1990)], tokens: 3 },
        { ...state.players[1], timeline: [makeTrack('s2', 1985)], tokens: 3 },
        { ...state.players[2], timeline: [makeTrack('s3', 2000)], tokens: 3 },
      ],
      currentTrack: makeTrack('d1', 1975),
      turnPhase: 'listening',
    };

    // p1 wrongly chooses slot 1 (> 1990)
    state = confirmPlacement(state, 1);
    // p2 steals slot 0 (< 1990 -> wins!)
    state = toggleStealAttempt(state, 'p2', 0);

    const revealed = revealAndScore(state);
    expect(revealed.revealOutcome?.stealerPlayerId).toBe('p2');
    expect(revealed.revealOutcome?.stealTokenRefunded).toBe(true);
    // Spent 1 to steal, refunded 1 on win -> stays at 3!
    expect(revealed.players[1].tokens).toBe(3);

    // Year override makes active player right instead (1995 > 1990): p2's refunded token is reverted to 2!
    const corrected = overrideCurrentTrackYearOnReveal(revealed, 1995);
    expect(corrected.revealOutcome?.activePlayerCorrect).toBe(true);
    expect(corrected.revealOutcome?.stealerPlayerId).toBeNull();
    expect(corrected.revealOutcome?.stealTokenRefunded).toBe(false);
    expect(corrected.players[1].tokens).toBe(2);
  });

  it('evaluates allowEveryoneGuess with NO 5-token cap and respects optional fastest-N limit', () => {
    let state = createGame(
      PLAYERS,
      Array.from({ length: 10 }, (_, i) => makeTrack(`eg${i}`, 1980 + i)),
      {
        ...SETTINGS,
        allowEveryoneGuess: true,
        everyoneGuessWinnerLimit: null,
      }
    );
    state = {
      ...state,
      players: state.players.map((p) => ({ ...p, tokens: 6 })), // already above 5!
      currentTrack: {
        ...makeTrack('q-all', 1975),
        artists: 'Queen',
        title: 'Radio Ga Ga',
      },
      selectedSlotIndex: 0,
      turnPhase: 'listening',
    };

    state = submitPlayerGuess(state, 'p3', { artist: 'Queen', title: 'Radio Ga Ga' }, 100);
    state = submitPlayerGuess(state, 'p1', { artist: 'Queen', title: 'Radio Ga Ga' }, 200);
    state = submitPlayerGuess(state, 'p2', { artist: 'Queen', title: 'Radio Ga Ga' }, 300);

    const revealedUnlimited = revealAndScore(state);
    // Unlimited mode: ALL 3 earn +1 token beyond 5!
    expect(revealedUnlimited.players.map((p) => p.tokens)).toEqual([7, 7, 7]);
    expect(revealedUnlimited.roundHistory?.[0].bonusWinnerIds).toEqual(
      expect.arrayContaining(['p1', 'p2', 'p3'])
    );

    // Awards count non-active winners too!
    const { awards, statsByPlayerId } = computeMatchStatsAndAwards(
      revealedUnlimited.players,
      revealedUnlimited.roundHistory
    );
    expect(awards.some((a) => a.title === 'Élő Zenolexikon')).toBe(true);
    expect(statsByPlayerId['p3'].bonusGuesses).toBe(1);
    expect(statsByPlayerId['p2'].bonusGuesses).toBe(1);

    // Now test everyoneGuessWinnerLimit: 2 -> only p3 (#1) and p1 (#2) earn +1
    const limitedState = {
      ...state,
      settings: { ...state.settings, everyoneGuessWinnerLimit: 2 },
    };
    const revealedLimited = revealAndScore(limitedState);
    expect(revealedLimited.players.find((p) => p.id === 'p3')?.tokens).toBe(7);
    expect(revealedLimited.players.find((p) => p.id === 'p1')?.tokens).toBe(7);
    expect(revealedLimited.players.find((p) => p.id === 'p2')?.tokens).toBe(6);

    const p2Outcome = revealedLimited.revealOutcome?.playerGuessOutcomes?.['p2'];
    expect(p2Outcome?.speedRank).toBe(3);
    expect(p2Outcome?.excludedByLimit).toBe(true);

    // Host manual override can still award p2 beyond 5 tokens!
    const overridden = toggleBonusTokenOnReveal(revealedLimited, 'p2');
    expect(overridden.players.find((p) => p.id === 'p2')?.tokens).toBe(7);
    const overriddenUndo = toggleBonusTokenOnReveal(overridden, 'p2');
    expect(overriddenUndo.players.find((p) => p.id === 'p2')?.tokens).toBe(6);
  });
});
