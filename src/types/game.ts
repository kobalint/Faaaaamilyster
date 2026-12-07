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

export interface RevealOutcome {
  activePlayerCorrect: boolean;
  stealerPlayerId: string | null;
  insertedTrack: Track;
  bonusTokenAwarded: boolean;
}

export type AppThemeId = 'neon' | 'grinch' | 'santa';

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
  stealAttempts: StealAttempt[];
  revealOutcome: RevealOutcome | null;
  turnPhase: TurnPhase;
  winnerId: string | null;
  roundNumber: number;
}
