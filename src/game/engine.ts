import type {
  GameSettings,
  GameState,
  GameStateSnapshot,
  Player,
  PlayerGuessEntry,
  PlayerGuessOutcome,
  PlayerSetupInput,
  RevealOutcome,
  RoundHistoryEntry,
  StealAttempt,
  Track,
  TrackGuess,
} from '../types/game';
import { evaluateTrackGuess } from '../utils/guessMatcher';
import { shuffleArray } from '../utils/shuffle';

export const MAX_TOKENS = 5;
export const MAX_PLAYERS = 10;

export function normalizeTokenCount(n: number): number {
  return Math.max(0, Math.round(n * 2) / 2);
}

export function formatTokenCount(n: number): string {
  const safe = normalizeTokenCount(n);
  return Number.isInteger(safe) ? String(safe) : String(safe).replace('.', ',');
}

function captureSnapshot(state: GameState): GameStateSnapshot {
  return {
    players: state.players.map((p) => ({
      ...p,
      timeline: [...p.timeline],
    })),
    currentPlayerIndex: state.currentPlayerIndex,
    deck: [...state.deck],
    discardPile: [...state.discardPile],
    currentTrack: state.currentTrack ? { ...state.currentTrack } : null,
    selectedSlotIndex: state.selectedSlotIndex,
    currentGuess: state.currentGuess ? { ...state.currentGuess } : null,
    playerGuesses: state.playerGuesses ? { ...state.playerGuesses } : {},
    stealAttempts: state.stealAttempts.map((a) => ({ ...a })),
    revealOutcome: state.revealOutcome
      ? {
          ...state.revealOutcome,
          ...(state.revealOutcome.playerGuessOutcomes
            ? {
                playerGuessOutcomes: Object.fromEntries(
                  Object.entries(state.revealOutcome.playerGuessOutcomes).map(
                    ([k, v]) => [k, { ...v, autoResult: { ...v.autoResult }, guess: { ...v.guess } }]
                  )
                ),
              }
            : {}),
        }
      : null,
    turnPhase: state.turnPhase,
    winnerId: state.winnerId,
    roundNumber: state.roundNumber,
    roundHistory: (state.roundHistory ?? []).map((h) => ({
      ...h,
      attemptedStealerIds: [...h.attemptedStealerIds],
      ...(h.bonusWinnerIds ? { bonusWinnerIds: [...h.bonusWinnerIds] } : {}),
      ...(h.bonusPointsByPlayerId
        ? { bonusPointsByPlayerId: { ...h.bonusPointsByPlayerId } }
        : {}),
    })),
  };
}

export function isValidPlacement(
  timeline: readonly Track[],
  slotIndex: number,
  year: number
): boolean {
  if (slotIndex < 0 || slotIndex > timeline.length) return false;
  const leftYear = slotIndex > 0 ? timeline[slotIndex - 1].year : -Infinity;
  const rightYear =
    slotIndex < timeline.length ? timeline[slotIndex].year : Infinity;
  // Official Hitster tie rule: equal years are valid before OR after
  return leftYear <= year && year <= rightYear;
}

export function insertTrackSorted(
  timeline: readonly Track[],
  track: Track
): Track[] {
  const next = [...timeline, track];
  next.sort((a, b) => a.year - b.year);
  return next;
}

export function createGame(
  playersInput: PlayerSetupInput[],
  tracks: Track[],
  settings: GameSettings
): GameState {
  if (playersInput.length < 2) {
    throw new Error('Legalább 2 játékos szükséges a játékhoz.');
  }
  if (playersInput.length > MAX_PLAYERS) {
    throw new Error(`Legfeljebb ${MAX_PLAYERS} játékos játszhat egyszerre.`);
  }
  const minTracksNeeded = playersInput.length + 5;
  if (tracks.length < minTracksNeeded) {
    throw new Error(
      `Legalább ${minTracksNeeded} dal szükséges ${playersInput.length} játékoshoz (jelenleg: ${tracks.length}).`
    );
  }

  const shuffled = shuffleArray(tracks);
  let cursor = 0;

  const players: Player[] = playersInput.map((p) => {
    const starter = shuffled[cursor];
    cursor += 1;
    return {
      id: p.id,
      name: p.name.trim() || 'Játékos',
      color: p.color,
      emoji: p.emoji,
      timeline: [starter],
      tokens: settings.enableTokens
        ? normalizeTokenCount(Math.max(0, settings.startingTokens))
        : 0,
    };
  });

  return {
    id: `game-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    settings,
    players,
    currentPlayerIndex: 0,
    deck: shuffled.slice(cursor),
    discardPile: [],
    currentTrack: null,
    selectedSlotIndex: null,
    currentGuess: null,
    playerGuesses: {},
    stealAttempts: [],
    revealOutcome: null,
    turnPhase: 'ready',
    winnerId: null,
    roundNumber: 1,
    roundHistory: [],
    turnStartSnapshot: null,
    lastRevealSnapshot: null,
  };
}

function drawOneFromDeck(state: GameState): {
  track: Track;
  deck: Track[];
  discardPile: Track[];
} {
  let deck = state.deck;
  let discardPile = state.discardPile;

  if (deck.length === 0) {
    if (discardPile.length === 0) {
      throw new Error('Elfogytak a dalok a pakliból!');
    }
    deck = shuffleArray(discardPile);
    discardPile = [];
  }

  const [track, ...restDeck] = deck;
  return { track, deck: restDeck, discardPile };
}

export function drawNextTrack(
  state: GameState,
  preserveTurnStartSnapshot = false
): GameState {
  const turnStartSnapshot = preserveTurnStartSnapshot
    ? state.turnStartSnapshot ?? captureSnapshot({ ...state, currentTrack: null, turnPhase: 'ready' })
    : captureSnapshot({
        ...state,
        currentTrack: null,
        selectedSlotIndex: null,
        currentGuess: null,
        playerGuesses: {},
        stealAttempts: [],
        revealOutcome: null,
        turnPhase: 'ready',
      });
  const { track, deck, discardPile } = drawOneFromDeck(state);
  return {
    ...state,
    deck,
    discardPile,
    currentTrack: track,
    selectedSlotIndex: null,
    currentGuess: null,
    playerGuesses: {},
    stealAttempts: [],
    revealOutcome: null,
    turnPhase: 'listening',
    turnStartSnapshot,
  };
}

export function skipTrackWithToken(state: GameState): GameState {
  if (state.turnPhase !== 'listening' || !state.currentTrack) return state;
  if (!state.settings.enableTokens) return state;

  const activePlayer = state.players[state.currentPlayerIndex];
  if (!activePlayer || activePlayer.tokens < 1) return state;

  const updatedPlayers = state.players.map((p, idx) =>
    idx === state.currentPlayerIndex
      ? { ...p, tokens: normalizeTokenCount(p.tokens - 1) }
      : p
  );

  const stateWithDiscard: GameState = {
    ...state,
    players: updatedPlayers,
    discardPile: [...state.discardPile, state.currentTrack],
    currentTrack: null,
  };

  return drawNextTrack(stateWithDiscard, true);
}

/**
 * Host moderation: skips the current track for FREE (0 tokens) and draws a
 * fresh track for the same active player (e.g. already heard in a prior game).
 */
export function skipTrackFree(state: GameState): GameState {
  if (state.turnPhase !== 'listening' || !state.currentTrack) return state;

  const stateWithDiscard: GameState = {
    ...state,
    discardPile: [...state.discardPile, state.currentTrack],
    currentTrack: null,
  };

  return drawNextTrack(stateWithDiscard, true);
}

export function buyFreeCardWithTokens(state: GameState): GameState {
  if (state.turnPhase !== 'ready') return state;
  if (!state.settings.enableTokens) return state;
  if (state.settings.allowBuyCardWithTokens !== true) return state;

  const activePlayer = state.players[state.currentPlayerIndex];
  if (!activePlayer || activePlayer.tokens < 3) return state;

  const { track, deck, discardPile } = drawOneFromDeck(state);
  const updatedPlayers = state.players.map((p, idx) =>
    idx === state.currentPlayerIndex
      ? {
          ...p,
          tokens: normalizeTokenCount(p.tokens - 3),
          timeline: insertTrackSorted(p.timeline, track),
        }
      : p
  );

  const updatedActive = updatedPlayers[state.currentPlayerIndex];
  const won = updatedActive.timeline.length >= state.settings.targetCards;

  return {
    ...state,
    players: updatedPlayers,
    deck,
    discardPile,
    turnPhase: won ? 'gameover' : 'ready',
    winnerId: won ? updatedActive.id : null,
  };
}

function normalizeGuess(guess?: TrackGuess | null): TrackGuess | null {
  if (!guess) return null;
  const artist = guess.artist.trim();
  const title = guess.title.trim();
  if (!artist && !title) return null;
  return { artist, title };
}

export function submitPlayerGuess(
  state: GameState,
  playerId: string,
  guess: TrackGuess,
  submittedAt = Date.now()
): GameState {
  if (state.turnPhase !== 'listening' && state.turnPhase !== 'steal') {
    return state;
  }
  const activePlayer = state.players[state.currentPlayerIndex];
  if (!activePlayer) return state;
  if (!state.players.some((p) => p.id === playerId)) return state;
  if (!state.settings.allowEveryoneGuess && playerId !== activePlayer.id) {
    return state;
  }

  const normalized = normalizeGuess(guess);
  const existingMap: Record<string, PlayerGuessEntry> = {
    ...(state.playerGuesses ?? {}),
  };

  if (!normalized) {
    delete existingMap[playerId];
    return {
      ...state,
      playerGuesses: existingMap,
      currentGuess: playerId === activePlayer.id ? null : state.currentGuess,
    };
  }

  const prev = existingMap[playerId];
  const isUnchanged =
    prev && prev.artist === normalized.artist && prev.title === normalized.title;
  existingMap[playerId] = {
    artist: normalized.artist,
    title: normalized.title,
    submittedAt: isUnchanged ? prev.submittedAt : submittedAt,
  };

  return {
    ...state,
    playerGuesses: existingMap,
    currentGuess: playerId === activePlayer.id ? normalized : state.currentGuess,
  };
}

export function confirmPlacement(
  state: GameState,
  slotIndex: number,
  guess?: TrackGuess | null
): GameState {
  if (state.turnPhase !== 'listening' || !state.currentTrack) return state;
  const activePlayer = state.players[state.currentPlayerIndex];
  if (slotIndex < 0 || slotIndex > activePlayer.timeline.length) return state;

  const normalizedGuess = guess !== undefined ? normalizeGuess(guess) : undefined;
  const nextPlayerGuesses: Record<string, PlayerGuessEntry> = {
    ...(state.playerGuesses ?? {}),
  };
  let nextCurrentGuess = state.currentGuess;
  if (normalizedGuess !== undefined) {
    if (normalizedGuess) {
      const prev = nextPlayerGuesses[activePlayer.id];
      const isUnchanged =
        prev &&
        prev.artist === normalizedGuess.artist &&
        prev.title === normalizedGuess.title;
      nextPlayerGuesses[activePlayer.id] = {
        artist: normalizedGuess.artist,
        title: normalizedGuess.title,
        submittedAt: isUnchanged ? prev.submittedAt : Date.now(),
      };
      nextCurrentGuess = normalizedGuess;
    } else {
      delete nextPlayerGuesses[activePlayer.id];
      nextCurrentGuess = null;
    }
  }

  const nextState: GameState = {
    ...state,
    selectedSlotIndex: slotIndex,
    currentGuess: nextCurrentGuess,
    playerGuesses: nextPlayerGuesses,
    stealAttempts: [],
  };

  const hasEligibleChallenger =
    state.settings.enableTokens &&
    activePlayer.timeline.length >= 1 &&
    state.players.some(
      (p, idx) => idx !== state.currentPlayerIndex && p.tokens >= 1
    );

  if (hasEligibleChallenger) {
    return {
      ...nextState,
      turnPhase: 'steal',
    };
  }

  return revealAndScore(nextState);
}

export function toggleStealAttempt(
  state: GameState,
  challengerPlayerId: string,
  slotIndex: number
): GameState {
  if (state.turnPhase !== 'steal') return state;
  const activePlayer = state.players[state.currentPlayerIndex];
  if (challengerPlayerId === activePlayer.id) return state;
  if (slotIndex < 0 || slotIndex > activePlayer.timeline.length) return state;
  if (slotIndex === state.selectedSlotIndex) return state;

  const challenger = state.players.find((p) => p.id === challengerPlayerId);
  if (!challenger || challenger.tokens < 1) return state;

  const existingOwn = state.stealAttempts.find(
    (a) => a.playerId === challengerPlayerId
  );

  // Clicking own existing slot removes the steal attempt
  if (existingOwn && existingOwn.slotIndex === slotIndex) {
    return removeStealAttempt(state, challengerPlayerId);
  }

  // Prevent two challengers from claiming the exact same slot
  const takenByOther = state.stealAttempts.some(
    (a) => a.playerId !== challengerPlayerId && a.slotIndex === slotIndex
  );
  if (takenByOther) return state;

  const filtered = state.stealAttempts.filter(
    (a) => a.playerId !== challengerPlayerId
  );
  const nextAttempts: StealAttempt[] = [
    ...filtered,
    { playerId: challengerPlayerId, slotIndex },
  ];

  return {
    ...state,
    stealAttempts: nextAttempts,
  };
}

export function removeStealAttempt(
  state: GameState,
  challengerPlayerId: string
): GameState {
  if (state.turnPhase !== 'steal') return state;
  return {
    ...state,
    stealAttempts: state.stealAttempts.filter(
      (a) => a.playerId !== challengerPlayerId
    ),
  };
}

function evaluateRevealOutcome(
  players: Player[],
  currentPlayerIndex: number,
  selectedSlotIndex: number,
  stealAttempts: StealAttempt[],
  track: Track,
  discardPile: Track[],
  bonusTokenAwarded: boolean
): {
  players: Player[];
  discardPile: Track[];
  outcome: RevealOutcome;
} {
  const activePlayer = players[currentPlayerIndex];
  const activeCorrect = isValidPlacement(
    activePlayer.timeline,
    selectedSlotIndex,
    track.year
  );

  if (activeCorrect) {
    const nextPlayers = players.map((p, idx) =>
      idx === currentPlayerIndex
        ? { ...p, timeline: insertTrackSorted(p.timeline, track) }
        : p
    );
    return {
      players: nextPlayers,
      discardPile,
      outcome: {
        activePlayerCorrect: true,
        stealerPlayerId: null,
        insertedTrack: track,
        bonusTokenAwarded,
      },
    };
  }

  const winningSteal = stealAttempts.find((attempt) =>
    isValidPlacement(activePlayer.timeline, attempt.slotIndex, track.year)
  );

  if (winningSteal) {
    const nextPlayers = players.map((p) =>
      p.id === winningSteal.playerId
        ? { ...p, timeline: insertTrackSorted(p.timeline, track) }
        : p
    );
    return {
      players: nextPlayers,
      discardPile,
      outcome: {
        activePlayerCorrect: false,
        stealerPlayerId: winningSteal.playerId,
        insertedTrack: track,
        bonusTokenAwarded,
      },
    };
  }

  return {
    players,
    discardPile: [...discardPile, track],
    outcome: {
      activePlayerCorrect: false,
      stealerPlayerId: null,
      insertedTrack: track,
      bonusTokenAwarded,
    },
  };
}

function upsertRoundHistory(
  history: RoundHistoryEntry[] | undefined,
  entry: RoundHistoryEntry
): RoundHistoryEntry[] {
  const existing = history ?? [];
  const idx = existing.findIndex((item) => item.roundNumber === entry.roundNumber);
  if (idx === -1) {
    return [...existing, entry];
  }
  return existing.map((item, i) => (i === idx ? entry : item));
}

export function revealAndScore(state: GameState): GameState {
  if (
    !state.currentTrack ||
    state.selectedSlotIndex === null ||
    (state.turnPhase !== 'listening' && state.turnPhase !== 'steal')
  ) {
    return state;
  }

  const stealerIds = new Set(state.stealAttempts.map((a) => a.playerId));
  let updatedPlayers = state.players.map((p) =>
    stealerIds.has(p.id)
      ? { ...p, tokens: normalizeTokenCount(p.tokens - 1) }
      : p
  );

  const allowHalf = Boolean(state.settings.allowHalfTokensForPartialGuess);
  const activePlayerBefore = updatedPlayers[state.currentPlayerIndex];
  let autoGuessResult = state.currentGuess
    ? evaluateTrackGuess(state.currentGuess, state.currentTrack)
    : undefined;
  let autoBonusAwarded = false;
  let autoBonusDelta: 0 | 0.5 | 1 = 0;
  let playerGuessOutcomes: Record<string, PlayerGuessOutcome> | undefined;
  let bonusWinnerIds: string[] = [];
  const bonusPointsByPlayerId: Record<string, number> = {};

  if (state.settings.allowEveryoneGuess) {
    const guessesMap: Record<string, PlayerGuessEntry> = {
      ...(state.playerGuesses ?? {}),
    };
    if (
      state.currentGuess &&
      activePlayerBefore &&
      !guessesMap[activePlayerBefore.id]
    ) {
      guessesMap[activePlayerBefore.id] = {
        ...state.currentGuess,
        submittedAt: Number.MAX_SAFE_INTEGER,
      };
    }

    const playerOrder = new Map(
      updatedPlayers.map((p, idx) => [p.id, idx] as const)
    );
    const evaluatedEntries = Object.entries(guessesMap).map(
      ([playerId, entry]) => {
        const autoResult = evaluateTrackGuess(entry, state.currentTrack!);
        const candidateDelta: 0 | 0.5 | 1 = autoResult.bothMatched
          ? 1
          : allowHalf && (autoResult.artistMatched || autoResult.titleMatched)
            ? 0.5
            : 0;
        return {
          playerId,
          entry,
          autoResult,
          candidateDelta,
        };
      }
    );

    // Prioritize full matches (+1) over partial (+0.5) inside fastest-N ranking
    const qualifyingSorted = evaluatedEntries
      .filter((item) => item.candidateDelta > 0)
      .sort((a, b) => {
        if (b.candidateDelta !== a.candidateDelta) {
          return b.candidateDelta - a.candidateDelta;
        }
        if (a.entry.submittedAt !== b.entry.submittedAt) {
          return a.entry.submittedAt - b.entry.submittedAt;
        }
        if (a.playerId === activePlayerBefore?.id) return -1;
        if (b.playerId === activePlayerBefore?.id) return 1;
        return (
          (playerOrder.get(a.playerId) ?? 999) -
          (playerOrder.get(b.playerId) ?? 999)
        );
      });

    const rawLimit = state.settings.everyoneGuessWinnerLimit;
    const limit =
      typeof rawLimit === 'number' && rawLimit > 0 ? Math.floor(rawLimit) : null;
    const rankByPlayerId = new Map<string, number>();
    qualifyingSorted.forEach((item, idx) => {
      rankByPlayerId.set(item.playerId, idx + 1);
    });

    const outcomes: Record<string, PlayerGuessOutcome> = {};
    const awardedDeltaMap = new Map<string, 0.5 | 1>();

    for (const item of evaluatedEntries) {
      const rank = rankByPlayerId.get(item.playerId) ?? null;
      const excludedByLimit =
        item.candidateDelta > 0 &&
        limit !== null &&
        rank !== null &&
        rank > limit;
      const qualifies =
        item.candidateDelta > 0 && !excludedByLimit && state.settings.enableTokens;
      const awardedDelta: 0 | 0.5 | 1 = qualifies ? item.candidateDelta : 0;
      if (qualifies && awardedDelta > 0) {
        awardedDeltaMap.set(item.playerId, awardedDelta as 0.5 | 1);
        bonusPointsByPlayerId[item.playerId] = awardedDelta;
      }
      outcomes[item.playerId] = {
        guess: { artist: item.entry.artist, title: item.entry.title },
        autoResult: item.autoResult,
        bonusTokenAwarded: qualifies,
        bonusTokenDelta: awardedDelta,
        speedRank: rank,
        excludedByLimit,
      };
    }

    // In everyone-guess mode there is NO 5-token cap so every winner gets +1 / +0.5 token
    if (awardedDeltaMap.size > 0) {
      updatedPlayers = updatedPlayers.map((p) => {
        const delta = awardedDeltaMap.get(p.id);
        return delta
          ? { ...p, tokens: normalizeTokenCount(p.tokens + delta) }
          : p;
      });
    }

    playerGuessOutcomes = outcomes;
    bonusWinnerIds = qualifyingSorted.map((item) => item.playerId);

    if (activePlayerBefore && outcomes[activePlayerBefore.id]) {
      autoGuessResult = outcomes[activePlayerBefore.id].autoResult;
      autoBonusAwarded = outcomes[activePlayerBefore.id].bonusTokenAwarded;
      autoBonusDelta = outcomes[activePlayerBefore.id].bonusTokenDelta ?? 0;
    }
  } else {
    const candidateDelta: 0 | 0.5 | 1 = autoGuessResult?.bothMatched
      ? 1
      : allowHalf &&
          (autoGuessResult?.artistMatched || autoGuessResult?.titleMatched)
        ? 0.5
        : 0;

    if (state.settings.enableTokens && candidateDelta > 0) {
      const activeBeforeBonus = updatedPlayers[state.currentPlayerIndex];
      if (activeBeforeBonus && activeBeforeBonus.tokens < MAX_TOKENS) {
        const nextTokens = Math.min(
          MAX_TOKENS,
          normalizeTokenCount(activeBeforeBonus.tokens + candidateDelta)
        );
        const appliedDelta = normalizeTokenCount(
          nextTokens - activeBeforeBonus.tokens
        );
        updatedPlayers = updatedPlayers.map((p, idx) =>
          idx === state.currentPlayerIndex ? { ...p, tokens: nextTokens } : p
        );
        autoBonusAwarded = appliedDelta > 0;
        autoBonusDelta = appliedDelta >= 1 ? 1 : appliedDelta >= 0.5 ? 0.5 : 0;
        if (autoBonusDelta > 0) {
          bonusPointsByPlayerId[activeBeforeBonus.id] = autoBonusDelta;
        }
      }
    }
    if (activePlayerBefore && (autoBonusAwarded || candidateDelta > 0)) {
      bonusWinnerIds = [activePlayerBefore.id];
    }
  }

  const evaluated = evaluateRevealOutcome(
    updatedPlayers,
    state.currentPlayerIndex,
    state.selectedSlotIndex,
    state.stealAttempts,
    state.currentTrack,
    state.discardPile,
    autoBonusAwarded
  );

  let finalPlayers = evaluated.players;
  let stealTokenRefunded = false;
  if (
    state.settings.enableTokens &&
    state.settings.refundTokenOnSuccessfulSteal &&
    evaluated.outcome.stealerPlayerId
  ) {
    const winningStealerId = evaluated.outcome.stealerPlayerId;
    finalPlayers = finalPlayers.map((p) =>
      p.id === winningStealerId
        ? {
            ...p,
            tokens: state.settings.allowEveryoneGuess
              ? normalizeTokenCount(p.tokens + 1)
              : Math.min(MAX_TOKENS, normalizeTokenCount(p.tokens + 1)),
          }
        : p
    );
    stealTokenRefunded = true;
  }

  const outcome: RevealOutcome = {
    ...evaluated.outcome,
    bonusTokenDelta: autoBonusDelta,
    autoGuessResult,
    stealTokenRefunded,
    ...(playerGuessOutcomes ? { playerGuessOutcomes } : {}),
  };

  const activePlayer = finalPlayers[state.currentPlayerIndex];
  const historyEntry: RoundHistoryEntry = {
    roundNumber: state.roundNumber,
    activePlayerId: activePlayer.id,
    trackId: state.currentTrack.id,
    activePlayerCorrect: outcome.activePlayerCorrect,
    stealerPlayerId: outcome.stealerPlayerId,
    attemptedStealerIds: state.stealAttempts.map((a) => a.playerId),
    bonusTokenAwarded: outcome.bonusTokenAwarded,
    artistTitleMatched: Boolean(autoGuessResult?.bothMatched),
    bonusWinnerIds,
    bonusPointsByPlayerId,
  };

  return {
    ...state,
    players: finalPlayers,
    discardPile: evaluated.discardPile,
    revealOutcome: outcome,
    roundHistory: upsertRoundHistory(state.roundHistory, historyEntry),
    turnPhase: 'reveal',
  };
}

export function toggleBonusTokenOnReveal(
  state: GameState,
  targetPlayerId?: string,
  explicitDelta?: 0 | 0.5 | 1
): GameState {
  if (state.turnPhase !== 'reveal' || !state.revealOutcome) return state;
  if (!state.settings.enableTokens) return state;

  const activePlayer = state.players[state.currentPlayerIndex];
  const pid = targetPlayerId ?? activePlayer.id;
  const targetPlayer = state.players.find((p) => p.id === pid);
  if (!targetPlayer) return state;

  const allowHalf = Boolean(state.settings.allowHalfTokensForPartialGuess);
  const existingOutcome = state.revealOutcome.playerGuessOutcomes?.[pid];
  const prevDelta: 0 | 0.5 | 1 =
    existingOutcome?.bonusTokenDelta !== undefined
      ? existingOutcome.bonusTokenDelta
      : existingOutcome?.bonusTokenAwarded
        ? 1
        : pid === activePlayer.id
          ? state.revealOutcome.bonusTokenDelta !== undefined
            ? state.revealOutcome.bonusTokenDelta
            : state.revealOutcome.bonusTokenAwarded
              ? 1
              : 0
          : 0;

  let nextDelta: 0 | 0.5 | 1;
  if (explicitDelta !== undefined) {
    // Clicking the already-active explicit button toggles it back to 0
    nextDelta = prevDelta === explicitDelta ? 0 : explicitDelta;
  } else if (allowHalf) {
    nextDelta = prevDelta === 0 ? 0.5 : prevDelta === 0.5 ? 1 : 0;
  } else {
    nextDelta = prevDelta > 0 ? 0 : 1;
  }

  // Classic mode keeps MAX_TOKENS = 5; everyone-guess mode is uncapped
  const rawNextTokens = normalizeTokenCount(
    targetPlayer.tokens - prevDelta + nextDelta
  );
  if (
    !state.settings.allowEveryoneGuess &&
    nextDelta > prevDelta &&
    targetPlayer.tokens >= MAX_TOKENS
  ) {
    return state;
  }
  const finalTokens = state.settings.allowEveryoneGuess
    ? rawNextTokens
    : Math.min(MAX_TOKENS, rawNextTokens);
  const appliedDelta = normalizeTokenCount(
    finalTokens - normalizeTokenCount(targetPlayer.tokens - prevDelta)
  );
  const safeNextDelta: 0 | 0.5 | 1 =
    appliedDelta >= 1 ? 1 : appliedDelta >= 0.5 ? 0.5 : 0;
  const nextBonus = safeNextDelta > 0;

  const nextPlayers = state.players.map((p) =>
    p.id === pid ? { ...p, tokens: finalTokens } : p
  );

  let nextPlayerGuessOutcomes = state.revealOutcome.playerGuessOutcomes;
  if (state.settings.allowEveryoneGuess || nextPlayerGuessOutcomes || allowHalf) {
    const prevEntry = nextPlayerGuessOutcomes?.[pid] ?? {
      guess:
        pid === activePlayer.id && state.currentGuess
          ? state.currentGuess
          : { artist: '', title: '' },
      autoResult: {
        artistMatched: false,
        titleMatched: false,
        bothMatched: false,
      },
      bonusTokenAwarded: false,
      bonusTokenDelta: 0 as const,
      speedRank: null,
      excludedByLimit: false,
    };
    nextPlayerGuessOutcomes = {
      ...(nextPlayerGuessOutcomes ?? {}),
      [pid]: {
        ...prevEntry,
        bonusTokenAwarded: nextBonus,
        bonusTokenDelta: safeNextDelta,
      },
    };
  }

  const nextHistory = (state.roundHistory ?? []).map((entry) => {
    if (entry.roundNumber !== state.roundNumber) return entry;
    const prevWinners = new Set(entry.bonusWinnerIds ?? []);
    const nextPoints = { ...(entry.bonusPointsByPlayerId ?? {}) };
    if (safeNextDelta > 0) {
      prevWinners.add(pid);
      nextPoints[pid] = safeNextDelta;
    } else {
      delete nextPoints[pid];
      if (!existingOutcome?.autoResult.bothMatched) {
        prevWinners.delete(pid);
      }
    }
    return {
      ...entry,
      bonusTokenAwarded:
        pid === activePlayer.id ? nextBonus : entry.bonusTokenAwarded,
      bonusWinnerIds: Array.from(prevWinners),
      bonusPointsByPlayerId: nextPoints,
    };
  });

  return {
    ...state,
    players: nextPlayers,
    roundHistory: nextHistory,
    revealOutcome: {
      ...state.revealOutcome,
      bonusTokenAwarded:
        pid === activePlayer.id
          ? nextBonus
          : state.revealOutcome.bonusTokenAwarded,
      bonusTokenDelta:
        pid === activePlayer.id
          ? safeNextDelta
          : state.revealOutcome.bonusTokenDelta,
      ...(nextPlayerGuessOutcomes
        ? { playerGuessOutcomes: nextPlayerGuessOutcomes }
        : {}),
    },
  };
}

export function overrideCurrentTrackYearOnReveal(
  state: GameState,
  correctedYear: number
): GameState {
  if (
    state.turnPhase !== 'reveal' ||
    !state.currentTrack ||
    !state.revealOutcome ||
    state.selectedSlotIndex === null
  ) {
    return state;
  }

  const trackId = state.currentTrack.id;
  const updatedTrack: Track = {
    ...state.currentTrack,
    year: correctedYear,
  };

  const prevOutcome = state.revealOutcome;

  // Revert previous card placement AND any previously refunded steal token
  const revertedPlayers = state.players.map((p) => {
    const revertedTimeline = p.timeline.filter((t) => t.id !== trackId);
    const shouldRevertRefund =
      prevOutcome.stealTokenRefunded && prevOutcome.stealerPlayerId === p.id;
    return {
      ...p,
      timeline: revertedTimeline,
      tokens: shouldRevertRefund ? Math.max(0, p.tokens - 1) : p.tokens,
    };
  });
  const revertedDiscard = state.discardPile.filter((t) => t.id !== trackId);

  const evaluated = evaluateRevealOutcome(
    revertedPlayers,
    state.currentPlayerIndex,
    state.selectedSlotIndex,
    state.stealAttempts,
    updatedTrack,
    revertedDiscard,
    prevOutcome.bonusTokenAwarded
  );

  let finalPlayers = evaluated.players;
  let stealTokenRefunded = false;
  if (
    state.settings.enableTokens &&
    state.settings.refundTokenOnSuccessfulSteal &&
    evaluated.outcome.stealerPlayerId
  ) {
    const newStealerId = evaluated.outcome.stealerPlayerId;
    finalPlayers = finalPlayers.map((p) =>
      p.id === newStealerId
        ? { ...p, tokens: Math.min(MAX_TOKENS, p.tokens + 1) }
        : p
    );
    stealTokenRefunded = true;
  }

  const outcome: RevealOutcome = {
    ...evaluated.outcome,
    bonusTokenDelta: prevOutcome.bonusTokenDelta,
    autoGuessResult: prevOutcome.autoGuessResult,
    stealTokenRefunded,
    ...(prevOutcome.playerGuessOutcomes
      ? { playerGuessOutcomes: prevOutcome.playerGuessOutcomes }
      : {}),
  };

  const activePlayer = finalPlayers[state.currentPlayerIndex];
  const existingRound = (state.roundHistory ?? []).find(
    (entry) => entry.roundNumber === state.roundNumber
  );
  const historyEntry: RoundHistoryEntry = {
    roundNumber: state.roundNumber,
    activePlayerId: activePlayer.id,
    trackId: updatedTrack.id,
    activePlayerCorrect: outcome.activePlayerCorrect,
    stealerPlayerId: outcome.stealerPlayerId,
    attemptedStealerIds: state.stealAttempts.map((a) => a.playerId),
    bonusTokenAwarded: outcome.bonusTokenAwarded,
    artistTitleMatched: Boolean(prevOutcome.autoGuessResult?.bothMatched),
    ...(existingRound?.bonusWinnerIds
      ? { bonusWinnerIds: existingRound.bonusWinnerIds }
      : {}),
    ...(existingRound?.bonusPointsByPlayerId
      ? { bonusPointsByPlayerId: existingRound.bonusPointsByPlayerId }
      : {}),
  };

  return {
    ...state,
    currentTrack: updatedTrack,
    players: finalPlayers,
    discardPile: evaluated.discardPile,
    roundHistory: upsertRoundHistory(state.roundHistory, historyEntry),
    revealOutcome: outcome,
  };
}

export function advanceTurn(state: GameState): GameState {
  if (state.turnPhase !== 'reveal') return state;

  const lastRevealSnapshot: GameStateSnapshot = {
    ...captureSnapshot(state),
    turnStartSnapshot: state.turnStartSnapshot ?? null,
  };

  // Check win condition across ALL players (stealer can win too!)
  const winner = state.players.find(
    (p) => p.timeline.length >= state.settings.targetCards
  );
  if (winner) {
    return {
      ...state,
      turnPhase: 'gameover',
      winnerId: winner.id,
      lastRevealSnapshot,
    };
  }

  return {
    ...state,
    currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
    roundNumber: state.roundNumber + 1,
    currentTrack: null,
    selectedSlotIndex: null,
    currentGuess: null,
    playerGuesses: {},
    stealAttempts: [],
    revealOutcome: null,
    turnPhase: 'ready',
    turnStartSnapshot: null,
    lastRevealSnapshot,
  };
}

/**
 * Restores the previous reveal screen so the Host can still award missed
 * artist/title bonus tokens (or trigger a replay) even if someone clicked Next.
 */
export function returnToLastReveal(state: GameState): GameState {
  if (!state.lastRevealSnapshot) return state;
  const snap = state.lastRevealSnapshot;
  let restoredDeck = [...snap.deck];
  if (
    state.currentTrack &&
    state.turnPhase !== 'reveal' &&
    state.currentTrack.id !== snap.currentTrack?.id &&
    !restoredDeck.some((t) => t.id === state.currentTrack!.id) &&
    !snap.discardPile.some((t) => t.id === state.currentTrack!.id)
  ) {
    restoredDeck = [state.currentTrack, ...restoredDeck];
  }

  return {
    ...state,
    players: snap.players.map((p) => ({ ...p, timeline: [...p.timeline] })),
    currentPlayerIndex: snap.currentPlayerIndex,
    deck: restoredDeck,
    discardPile: [...snap.discardPile],
    currentTrack: snap.currentTrack ? { ...snap.currentTrack } : null,
    selectedSlotIndex: snap.selectedSlotIndex,
    currentGuess: snap.currentGuess ? { ...snap.currentGuess } : null,
    playerGuesses: snap.playerGuesses ? { ...snap.playerGuesses } : {},
    stealAttempts: snap.stealAttempts.map((a) => ({ ...a })),
    revealOutcome: snap.revealOutcome ? { ...snap.revealOutcome } : null,
    turnPhase: 'reveal',
    winnerId: null,
    roundNumber: snap.roundNumber,
    roundHistory: (snap.roundHistory ?? []).map((h) => ({ ...h })),
    turnStartSnapshot: snap.turnStartSnapshot ?? state.turnStartSnapshot ?? null,
    lastRevealSnapshot: null,
  };
}

/**
 * Completely rolls back the current turn (cards, steals, tokens, history),
 * discards the confusing/remix track, and draws a brand-new track for the
 * SAME active player.
 */
export function replayTurnWithNewTrack(state: GameState): GameState {
  const snap = state.turnStartSnapshot;
  if (!snap) return state;

  const badTrack = state.currentTrack;
  const nextDiscard =
    badTrack && !snap.discardPile.some((t) => t.id === badTrack.id)
      ? [...snap.discardPile, badTrack]
      : [...snap.discardPile];
  const nextDeck = badTrack
    ? snap.deck.filter((t) => t.id !== badTrack.id)
    : [...snap.deck];

  const resetBase: GameState = {
    ...state,
    players: snap.players.map((p) => ({ ...p, timeline: [...p.timeline] })),
    currentPlayerIndex: snap.currentPlayerIndex,
    deck: nextDeck,
    discardPile: nextDiscard,
    currentTrack: null,
    selectedSlotIndex: null,
    currentGuess: null,
    playerGuesses: {},
    stealAttempts: [],
    revealOutcome: null,
    turnPhase: 'ready',
    winnerId: null,
    roundNumber: snap.roundNumber,
    roundHistory: (snap.roundHistory ?? []).map((h) => ({ ...h })),
    lastRevealSnapshot: state.lastRevealSnapshot ?? null,
  };

  return drawNextTrack(resetBase, false);
}

/**
 * Removes a player mid-game (Host kick) cleanly, adjusting currentPlayerIndex
 * and resetting the active turn if the kicked player was currently up.
 */
export function removePlayerMidGame(
  state: GameState,
  playerId: string
): GameState {
  const removedIdx = state.players.findIndex((p) => p.id === playerId);
  if (removedIdx === -1 || state.players.length <= 1) return state;

  const remaining = state.players.filter((p) => p.id !== playerId);
  const nextSteals = state.stealAttempts.filter((a) => a.playerId !== playerId);
  const nextGuesses = { ...(state.playerGuesses ?? {}) };
  delete nextGuesses[playerId];

  if (removedIdx < state.currentPlayerIndex) {
    return {
      ...state,
      players: remaining,
      currentPlayerIndex: state.currentPlayerIndex - 1,
      stealAttempts: nextSteals,
      playerGuesses: nextGuesses,
    };
  }

  if (removedIdx === state.currentPlayerIndex) {
    const nextIdx = removedIdx % remaining.length;
    const discardPile = state.currentTrack
      ? [...state.discardPile, state.currentTrack]
      : state.discardPile;
    return {
      ...state,
      players: remaining,
      currentPlayerIndex: nextIdx,
      discardPile,
      currentTrack: null,
      selectedSlotIndex: null,
      currentGuess: null,
      playerGuesses: {},
      stealAttempts: [],
      revealOutcome: null,
      turnPhase: state.turnPhase === 'gameover' ? 'gameover' : 'ready',
      turnStartSnapshot: null,
    };
  }

  return {
    ...state,
    players: remaining,
    stealAttempts: nextSteals,
    playerGuesses: nextGuesses,
  };
}

function remapRecordKey<T>(
  record: Record<string, T> | undefined,
  oldId: string,
  newId: string
): Record<string, T> | undefined {
  if (!record) return record;
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k === oldId ? newId : k] = v;
  }
  return out;
}

function remapPlayerIdInRevealOutcome(
  outcome: RevealOutcome | null,
  oldId: string,
  newId: string
): RevealOutcome | null {
  if (!outcome) return null;
  return {
    ...outcome,
    stealerPlayerId:
      outcome.stealerPlayerId === oldId ? newId : outcome.stealerPlayerId,
    ...(outcome.playerGuessOutcomes
      ? {
          playerGuessOutcomes: remapRecordKey(
            outcome.playerGuessOutcomes,
            oldId,
            newId
          ),
        }
      : {}),
  };
}

function remapPlayerIdInHistory(
  history: RoundHistoryEntry[] | undefined,
  oldId: string,
  newId: string
): RoundHistoryEntry[] {
  return (history ?? []).map((entry) => ({
    ...entry,
    activePlayerId: entry.activePlayerId === oldId ? newId : entry.activePlayerId,
    stealerPlayerId:
      entry.stealerPlayerId === oldId ? newId : entry.stealerPlayerId,
    attemptedStealerIds: entry.attemptedStealerIds.map((id) =>
      id === oldId ? newId : id
    ),
    ...(entry.bonusWinnerIds
      ? {
          bonusWinnerIds: entry.bonusWinnerIds.map((id) =>
            id === oldId ? newId : id
          ),
        }
      : {}),
    ...(entry.bonusPointsByPlayerId
      ? {
          bonusPointsByPlayerId: remapRecordKey(
            entry.bonusPointsByPlayerId,
            oldId,
            newId
          ),
        }
      : {}),
  }));
}

function remapPlayerIdInSnapshot(
  snap: GameStateSnapshot,
  oldId: string,
  newPlayerInput: PlayerSetupInput
): GameStateSnapshot {
  const newId = newPlayerInput.id;
  return {
    ...snap,
    players: snap.players.map((p) =>
      p.id === oldId
        ? {
            ...p,
            id: newId,
            name: newPlayerInput.name.trim() || p.name,
            emoji: newPlayerInput.emoji || p.emoji,
            color: newPlayerInput.color || p.color,
          }
        : p
    ),
    playerGuesses: remapRecordKey(snap.playerGuesses, oldId, newId),
    stealAttempts: snap.stealAttempts.map((a) =>
      a.playerId === oldId ? { ...a, playerId: newId } : a
    ),
    revealOutcome: remapPlayerIdInRevealOutcome(snap.revealOutcome, oldId, newId),
    winnerId: snap.winnerId === oldId ? newId : snap.winnerId,
    roundHistory: remapPlayerIdInHistory(snap.roundHistory, oldId, newId),
    ...(snap.turnStartSnapshot !== undefined
      ? {
          turnStartSnapshot: snap.turnStartSnapshot
            ? remapPlayerIdInSnapshot(
                snap.turnStartSnapshot,
                oldId,
                newPlayerInput
              )
            : null,
        }
      : {}),
  };
}

/**
 * Replaces an existing (e.g. disconnected) player's seat mid-game with a
 * joining player while preserving their exact timeline, tokens, turn order,
 * guesses, steals, history, and undo snapshots.
 */
export function replacePlayerMidGame(
  state: GameState,
  oldPlayerId: string,
  newPlayerInput: PlayerSetupInput
): GameState {
  if (!state.players.some((p) => p.id === oldPlayerId)) {
    return state;
  }
  if (
    newPlayerInput.id !== oldPlayerId &&
    state.players.some((p) => p.id === newPlayerInput.id)
  ) {
    return state;
  }

  const newId = newPlayerInput.id;
  return {
    ...state,
    players: state.players.map((p) =>
      p.id === oldPlayerId
        ? {
            ...p,
            id: newId,
            name: newPlayerInput.name.trim() || p.name,
            emoji: newPlayerInput.emoji || p.emoji,
            color: newPlayerInput.color || p.color,
          }
        : p
    ),
    playerGuesses: remapRecordKey(state.playerGuesses, oldPlayerId, newId),
    stealAttempts: state.stealAttempts.map((a) =>
      a.playerId === oldPlayerId ? { ...a, playerId: newId } : a
    ),
    revealOutcome: remapPlayerIdInRevealOutcome(
      state.revealOutcome,
      oldPlayerId,
      newId
    ),
    winnerId: state.winnerId === oldPlayerId ? newId : state.winnerId,
    roundHistory: remapPlayerIdInHistory(state.roundHistory, oldPlayerId, newId),
    turnStartSnapshot: state.turnStartSnapshot
      ? remapPlayerIdInSnapshot(
          state.turnStartSnapshot,
          oldPlayerId,
          newPlayerInput
        )
      : state.turnStartSnapshot,
    lastRevealSnapshot: state.lastRevealSnapshot
      ? remapPlayerIdInSnapshot(
          state.lastRevealSnapshot,
          oldPlayerId,
          newPlayerInput
        )
      : state.lastRevealSnapshot,
  };
}

/**
 * Adds a late-joining player into an active game with a host-chosen number of
 * starter timeline cards without disturbing the current turn.
 */
export function addPlayerMidGame(
  state: GameState,
  playerInput: PlayerSetupInput,
  starterCardCount: number
): GameState {
  if (state.players.some((p) => p.id === playerInput.id)) {
    return state;
  }
  if (state.players.length >= MAX_PLAYERS) {
    throw new Error(`Legfeljebb ${MAX_PLAYERS} játékos játszhat egyszerre.`);
  }

  const maxAllowed = Math.max(0, state.settings.targetCards - 1);
  const desiredCount = Math.max(
    0,
    Math.min(maxAllowed, Math.floor(starterCardCount))
  );

  let deck = state.deck;
  let discardPile = state.discardPile;
  let timeline: Track[] = [];
  const availableCount = deck.length + discardPile.length;
  const drawCount = Math.min(desiredCount, availableCount);

  for (let i = 0; i < drawCount; i += 1) {
    const drawn = drawOneFromDeck({ ...state, deck, discardPile });
    deck = drawn.deck;
    discardPile = drawn.discardPile;
    timeline = insertTrackSorted(timeline, drawn.track);
  }

  const newPlayer: Player = {
    id: playerInput.id,
    name: playerInput.name.trim() || 'Játékos',
    color: playerInput.color,
    emoji: playerInput.emoji,
    timeline,
    tokens: state.settings.enableTokens
      ? normalizeTokenCount(Math.max(0, state.settings.startingTokens))
      : 0,
  };

  return {
    ...state,
    deck,
    discardPile,
    players: [...state.players, newPlayer],
  };
}

/**
 * Skips or advances the current turn cleanly for host moderation:
 * preserves drawn tracks in discardPile during ready/listening/steal,
 * or delegates to advanceTurn during reveal.
 */
export function forceSkipTurn(state: GameState): GameState {
  if (state.turnPhase === 'gameover') return state;
  if (state.turnPhase === 'reveal') return advanceTurn(state);

  const discardPile = state.currentTrack
    ? [...state.discardPile, state.currentTrack]
    : state.discardPile;

  return {
    ...state,
    discardPile,
    currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
    roundNumber: state.roundNumber + 1,
    currentTrack: null,
    selectedSlotIndex: null,
    currentGuess: null,
    playerGuesses: {},
    stealAttempts: [],
    revealOutcome: null,
    turnPhase: 'ready',
  };
}
