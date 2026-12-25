import { Capacitor } from '@capacitor/core';
import type { ConnectionMode } from '../services/storage';
import type {
  GameSettings,
  GameState,
  Player,
  RevealOutcome,
  RoundHistoryEntry,
  StealAttempt,
  Track,
  TrackGuess,
  TurnPhase,
} from '../types/game';

export const REACTION_EMOJIS = ['🔥', '😂', '😱', '💃', '😈', '🎅'] as const;

export interface ReactionEvent {
  id: string;
  senderId: string;
  senderName: string;
  senderEmoji: string;
  emoji: string;
  createdAt: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 4): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code +=
      ROOM_CODE_ALPHABET[
        Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)
      ];
  }
  return code;
}

export function buildRoomInviteUrl(
  roomCode: string,
  mode?: ConnectionMode,
  assignRandomNames?: boolean
): string {
  const cleanCode = roomCode.trim().toUpperCase();
  const modeQuery =
    mode === 'p2p' || mode === 'cloudflare' ? `&mode=${mode}` : '';
  const randomNameQuery = assignRandomNames ? '&rname=1' : '';
  const suffix = `?room=${cleanCode}${modeQuery}${randomNameQuery}`;
  if (
    !Capacitor.isNativePlatform() &&
    typeof window !== 'undefined' &&
    window.location.origin.startsWith('http')
  ) {
    const rawBase = import.meta.env?.BASE_URL || '/';
    const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
    return `${window.location.origin}${normalizedBase}${suffix}`;
  }
  const publicUrl = (
    import.meta.env?.VITE_PUBLIC_APP_URL as string | undefined
  )?.trim();
  if (publicUrl && /^https?:\/\//i.test(publicUrl)) {
    const cleanBase = publicUrl.endsWith('/') ? publicUrl : `${publicUrl}/`;
    return `${cleanBase}${suffix}`;
  }
  return `faaaaamilyster://join${suffix}`;
}

export interface RoomMember {
  clientId: string;
  peerId: string | null;
  name: string;
  emoji: string;
  color: string;
  isHost: boolean;
  isPlaying: boolean;
  connected: boolean;
}

export interface LobbyState {
  roomCode: string;
  hostClientId: string;
  hostName: string;
  members: RoomMember[];
  settings: GameSettings;
  trackCount: number;
  started: boolean;
}

export interface PlaybackMirror {
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
}

export interface PendingJoinRequest {
  clientId: string;
  peerId: string | null;
  name: string;
  emoji: string;
  color: string;
  requestedAt: number;
}

export interface PublicPlayer extends Player {
  connected: boolean;
}

export interface PublicGameState {
  id: string;
  roomCode: string;
  hostClientId: string;
  settings: GameSettings;
  players: PublicPlayer[];
  currentPlayerIndex: number;
  deckCount: number;
  discardCount: number;
  turnPhase: TurnPhase;
  selectedSlotIndex: number | null;
  hasSubmittedGuess: boolean;
  currentGuess: TrackGuess | null;
  submittedGuessPlayerIds: string[];
  playerGuesses: Record<string, TrackGuess>;
  stealAttempts: StealAttempt[];
  stealPassPlayerIds: string[];
  revealedTrack: Track | null;
  revealOutcome: RevealOutcome | null;
  winnerId: string | null;
  roundNumber: number;
  roundHistory: RoundHistoryEntry[];
  timerRemainingMs: number | null;
  timerTotalMs: number | null;
  canReturnToLastReveal: boolean;
  canReplayTurn: boolean;
  playback: PlaybackMirror;
  pendingJoinRequests: PendingJoinRequest[];
}

export type PlaybackCommand =
  | 'toggle'
  | 'restart'
  | 'seek_back'
  | 'seek_forward';

export type ClientAction =
  | {
      type: 'JOIN_LOBBY';
      clientId: string;
      name: string;
      emoji: string;
      color: string;
    }
  | {
      type: 'UPDATE_PROFILE';
      clientId: string;
      name: string;
      emoji: string;
      color: string;
    }
  | { type: 'REJOIN'; clientId: string }
  | { type: 'START_TURN'; clientId: string; expectedRound?: number }
  | { type: 'BUY_FREE_CARD'; clientId: string }
  | { type: 'PLAYBACK_CMD'; clientId: string; command: PlaybackCommand }
  | { type: 'SKIP_TRACK'; clientId: string }
  | {
      type: 'CONFIRM_PLACEMENT';
      clientId: string;
      slotIndex: number;
      guess?: TrackGuess | null;
    }
  | { type: 'TOGGLE_STEAL'; clientId: string; slotIndex: number }
  | { type: 'PASS_STEAL'; clientId: string }
  | { type: 'REVEAL_NOW'; clientId: string; expectedRound?: number }
  | {
      type: 'SUBMIT_PLAYER_GUESS';
      clientId: string;
      guess: TrackGuess;
    }
  | {
      type: 'TOGGLE_BONUS_TOKEN';
      clientId: string;
      targetPlayerId?: string;
      bonusDelta?: 0 | 0.5 | 1;
    }
  | { type: 'OVERRIDE_YEAR'; clientId: string; year: number }
  | { type: 'NEXT_TURN'; clientId: string; expectedRound?: number }
  | { type: 'HOST_FORCE_SKIP_TURN'; clientId: string; expectedRound?: number }
  | { type: 'HOST_FREE_SKIP_TRACK'; clientId: string; expectedRound?: number }
  | { type: 'HOST_REPLAY_TURN_NEW_TRACK'; clientId: string }
  | { type: 'HOST_RETURN_TO_LAST_REVEAL'; clientId: string }
  | { type: 'KICK_PLAYER'; clientId: string; targetPlayerId: string }
  | {
      type: 'APPROVE_LATE_JOIN';
      clientId: string;
      targetClientId: string;
      starterCardCount: number;
      replacePlayerId?: string;
    }
  | {
      type: 'REJECT_LATE_JOIN';
      clientId: string;
      targetClientId: string;
    }
  | { type: 'SEND_REACTION'; clientId: string; emoji: string };

export type HostBroadcast =
  | { type: 'LOBBY_SYNC'; lobby: LobbyState }
  | { type: 'GAME_SYNC'; state: PublicGameState }
  | { type: 'JOIN_PENDING'; targetClientId: string; message: string }
  | { type: 'REACTION_EVENT'; reaction: ReactionEvent }
  | { type: 'ERROR_TOAST'; targetClientId?: string; message: string }
  | { type: 'ROOM_CLOSED'; reason: string };

export type WireEnvelope =
  | { kind: 'client'; action: ClientAction }
  | { kind: 'host'; message: HostBroadcast };

export function sanitizeGameStateForClients(
  state: GameState,
  meta: {
    roomCode: string;
    hostClientId: string;
    connectedClientIds: Set<string>;
    stealPassPlayerIds: string[];
    playback: PlaybackMirror;
    pendingJoinRequests?: PendingJoinRequest[];
    timerRemainingMs?: number | null;
    timerTotalMs?: number | null;
  }
): PublicGameState {
  const canRevealTrack =
    state.turnPhase === 'reveal' || state.turnPhase === 'gameover';
  const canShowSelectedSlot =
    state.turnPhase === 'steal' || state.turnPhase === 'reveal';

  const activePlayer = state.players[state.currentPlayerIndex];
  const submittedSet = new Set(Object.keys(state.playerGuesses ?? {}));
  if (state.currentGuess && activePlayer) {
    submittedSet.add(activePlayer.id);
  }
  const revealedPlayerGuesses: Record<string, TrackGuess> = {};
  if (canRevealTrack) {
    for (const [pid, entry] of Object.entries(state.playerGuesses ?? {})) {
      revealedPlayerGuesses[pid] = {
        artist: entry.artist,
        title: entry.title,
      };
    }
    if (state.currentGuess && activePlayer && !revealedPlayerGuesses[activePlayer.id]) {
      revealedPlayerGuesses[activePlayer.id] = state.currentGuess;
    }
  }

  return {
    id: state.id,
    roomCode: meta.roomCode,
    hostClientId: meta.hostClientId,
    settings: state.settings,
    players: state.players.map((p) => ({
      ...p,
      connected: meta.connectedClientIds.has(p.id),
    })),
    currentPlayerIndex: state.currentPlayerIndex,
    deckCount: state.deck.length,
    discardCount: state.discardPile.length,
    turnPhase: state.turnPhase,
    selectedSlotIndex: canShowSelectedSlot ? state.selectedSlotIndex : null,
    hasSubmittedGuess:
      (canShowSelectedSlot || canRevealTrack) && state.currentGuess !== null,
    currentGuess: canRevealTrack ? state.currentGuess ?? null : null,
    submittedGuessPlayerIds: Array.from(submittedSet),
    playerGuesses: revealedPlayerGuesses,
    stealAttempts: state.stealAttempts,
    stealPassPlayerIds: meta.stealPassPlayerIds,
    revealedTrack: canRevealTrack ? state.currentTrack : null,
    revealOutcome: canRevealTrack ? state.revealOutcome : null,
    winnerId: state.winnerId,
    roundNumber: state.roundNumber,
    roundHistory: state.roundHistory ?? [],
    timerRemainingMs: meta.timerRemainingMs ?? null,
    timerTotalMs: meta.timerTotalMs ?? null,
    canReturnToLastReveal: Boolean(state.lastRevealSnapshot),
    canReplayTurn: Boolean(state.turnStartSnapshot),
    playback: meta.playback,
    pendingJoinRequests: meta.pendingJoinRequests ?? [],
  };
}
