export interface Track {
  id: string;
  uri: string;
  title: string;
  artists: string;
  albumName: string;
  albumArtUrl?: string;
  releaseDate: string;
  year: number;
  originalYear: number;
  durationMs: number;
  isDemo?: boolean;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  imageUrl?: string;
  trackCount: number;
  ownerId: string;
  ownerName: string;
  isOwnedOrCollaborative: boolean;
  collaborative?: boolean;
}

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  is_active: boolean;
  is_restricted?: boolean;
  volume_percent: number | null;
}

export interface SpotifyUser {
  id: string;
  display_name: string;
  product?: string;
  imageUrl?: string;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  emoji: string;
  timeline: Track[];
  tokens: number;
}

export interface PlayerSetupInput {
  id: string;
  name: string;
  color: string;
  emoji: string;
}

export interface StealAttempt {
  playerId: string;
  slotIndex: number;
}

export interface TrackGuess {
  artist: string;
  title: string;
}

export interface PlayerGuessEntry extends TrackGuess {
  submittedAt: number;
}

export interface AutoGuessResult {
  artistMatched: boolean;
  titleMatched: boolean;
  bothMatched: boolean;
}

export interface PlayerGuessOutcome {
  guess: TrackGuess;
  autoResult: AutoGuessResult;
  bonusTokenAwarded: boolean;
  speedRank: number | null;
  excludedByLimit: boolean;
}

export interface RevealOutcome {
  activePlayerCorrect: boolean;
  stealerPlayerId: string | null;
  insertedTrack: Track;
  bonusTokenAwarded: boolean;
  autoGuessResult?: AutoGuessResult;
  stealTokenRefunded?: boolean;
  playerGuessOutcomes?: Record<string, PlayerGuessOutcome>;
}

export interface RoundHistoryEntry {
  roundNumber: number;
  activePlayerId: string;
  trackId: string;
  activePlayerCorrect: boolean;
  stealerPlayerId: string | null;
  attemptedStealerIds: string[];
  bonusTokenAwarded: boolean;
  artistTitleMatched: boolean;
  bonusWinnerIds?: string[];
}

export type AppThemeId = 'neon' | 'grinch' | 'santa';

export type TurnTimerSeconds = 0 | 30 | 45 | 60;
export type StealTimerSeconds = 0 | 15 | 25;

export interface GameSettings {
  targetCards: number;
  enableTokens: boolean;
  startingTokens: number;
  startAtMiddle: boolean;
  playlistIds: string[];
  playlistNames: string[];
  isDemoMode: boolean;
  stealBannerText?: string;
  theme?: AppThemeId;
  allowGuestCustomTheme?: boolean;
  refundTokenOnSuccessfulSteal?: boolean;
  keepPlayingOnReveal?: boolean;
  turnTimerSeconds?: TurnTimerSeconds;
  stealTimerSeconds?: StealTimerSeconds;
  allowEveryoneGuess?: boolean;
  everyoneGuessWinnerLimit?: number | null;
  assignRandomNames?: boolean;
}

export type TurnPhase = 'ready' | 'listening' | 'steal' | 'reveal' | 'gameover';

export interface GameState {
  id: string;
  settings: GameSettings;
  players: Player[];
  currentPlayerIndex: number;
  deck: Track[];
  discardPile: Track[];
  currentTrack: Track | null;
  selectedSlotIndex: number | null;
  currentGuess: TrackGuess | null;
  playerGuesses?: Record<string, PlayerGuessEntry>;
  stealAttempts: StealAttempt[];
  revealOutcome: RevealOutcome | null;
  turnPhase: TurnPhase;
  winnerId: string | null;
  roundNumber: number;
  roundHistory?: RoundHistoryEntry[];
}
