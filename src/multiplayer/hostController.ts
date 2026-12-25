import {
  MAX_PLAYERS,
  addPlayerMidGame,
  advanceTurn,
  buyFreeCardWithTokens,
  confirmPlacement,
  createGame,
  drawNextTrack,
  forceSkipTurn,
  formatTokenCount,
  overrideCurrentTrackYearOnReveal,
  removePlayerMidGame,
  replacePlayerMidGame,
  replayTurnWithNewTrack,
  returnToLastReveal,
  revealAndScore,
  skipTrackFree,
  skipTrackWithToken,
  submitPlayerGuess,
  toggleBonusTokenOnReveal,
  toggleStealAttempt,
} from '../game/engine';
import {
  isInvalidPlayerName,
  pickFirstAvailableEmoji,
  pickUniqueRandomName,
} from '../utils/playerIdentity';
import type {
  AppThemeId,
  GameSettings,
  GameState,
  PlayerSetupInput,
  StealTimerSeconds,
  Track,
  TurnTimerSeconds,
} from '../types/game';
import type {
  ClientAction,
  HostBroadcast,
  LobbyState,
  PendingJoinRequest,
  PlaybackCommand,
  PlaybackMirror,
  PublicGameState,
  ReactionEvent,
  RoomMember,
} from './protocol';
import { REACTION_EMOJIS, sanitizeGameStateForClients } from './protocol';
import type { HostRoomSnapshot } from '../services/storage';
import type { RoomTransport, TransportDiagnostics } from './transport';

export interface HostPlaybackHandlers {
  playTrack: (track: Track, offsetMs: number) => Promise<void>;
  togglePlay: (track: Track) => Promise<void>;
  restartTrack: (track: Track) => Promise<void>;
  seekDelta: (deltaMs: number) => Promise<void>;
  pausePlayback: () => Promise<void>;
  onYearOverride?: (trackId: string, year: number) => void;
}

export interface HostControllerOptions {
  roomCode: string;
  hostClientId: string;
  hostProfile: { name: string; emoji: string; color: string };
  settings: GameSettings;
  tracks: Track[];
  transport: RoomTransport;
  playbackHandlers: HostPlaybackHandlers;
  onLobbyChange: (lobby: LobbyState) => void;
  onPublicStateChange: (state: PublicGameState | null) => void;
  onReaction?: (reaction: ReactionEvent) => void;
  onTransportStatus?: (status: TransportDiagnostics) => void;
  onErrorToast?: (msg: string) => void;
  restoredSnapshot?: HostRoomSnapshot;
  onPersistSnapshot?: (snapshot: HostRoomSnapshot) => void;
}

const GUEST_COLORS = [
  '#00E5FF',
  '#FFB800',
  '#22C55E',
  '#A855F7',
  '#FF7A00',
  '#EC4899',
  '#38BDF8',
  '#84CC16',
  '#F43F5E',
  '#14B8A6',
];

export class HostSessionController {
  private readonly roomCode: string;
  private readonly hostClientId: string;
  private transport: RoomTransport;
  private readonly playbackHandlers: HostPlaybackHandlers;
  private readonly onLobbyChange: (lobby: LobbyState) => void;
  private readonly onPublicStateChange: (state: PublicGameState | null) => void;
  private readonly onReaction?: (reaction: ReactionEvent) => void;
  private readonly onTransportStatus?: (status: TransportDiagnostics) => void;
  private readonly onErrorToast?: (msg: string) => void;
  private readonly onPersistSnapshot?: (snapshot: HostRoomSnapshot) => void;

  private members: RoomMember[] = [];
  private peerToClient = new Map<string, string>();
  private settings: GameSettings;
  private tracks: Track[];
  private gameState: GameState | null = null;
  private stealPassPlayerIds = new Set<string>();
  private stealEnteredAt = 0;
  private pendingJoinRequests = new Map<string, PendingJoinRequest>();
  private lastReactionAtByClient = new Map<string, number>();
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private phaseDeadlineAt: number | null = null;
  private phaseTotalMs: number | null = null;
  private playbackSeq = 0;
  private playback: PlaybackMirror = {
    isPlaying: false,
    isLoading: false,
    error: null,
  };
  private unsubs: Array<() => void> = [];
  private closed = false;

  constructor(opts: HostControllerOptions) {
    this.roomCode = opts.roomCode.toUpperCase();
    this.hostClientId = opts.hostClientId;
    this.transport = opts.transport;
    this.playbackHandlers = opts.playbackHandlers;
    this.settings = opts.settings;
    this.tracks = opts.tracks;
    this.onLobbyChange = opts.onLobbyChange;
    this.onPublicStateChange = opts.onPublicStateChange;
    this.onReaction = opts.onReaction;
    this.onTransportStatus = opts.onTransportStatus;
    this.onErrorToast = opts.onErrorToast;
    this.onPersistSnapshot = opts.onPersistSnapshot;

    if (opts.restoredSnapshot) {
      this.members = opts.restoredSnapshot.members.map((m) => ({
        ...m,
        peerId: null,
        connected: m.clientId === opts.hostClientId,
      }));
      this.settings = opts.restoredSnapshot.settings;
      this.tracks = opts.restoredSnapshot.tracks;
      this.gameState = opts.restoredSnapshot.gameState;
      this.stealPassPlayerIds = new Set(
        opts.restoredSnapshot.stealPassPlayerIds || []
      );
    } else {
      this.members = [
        {
          clientId: opts.hostClientId,
          peerId: null,
          name: opts.hostProfile.name.trim() || 'Házigazda',
          emoji: opts.hostProfile.emoji,
          color: opts.hostProfile.color,
          isHost: true,
          isPlaying: true,
          connected: true,
        },
      ];
    }

    this.bindTransport(this.transport);

    this.onLobbyChange(this.getLobbyState());
    if (this.gameState) {
      this.onPublicStateChange(this.getPublicGameState());
    }
    this.persistSnapshot();
  }

  private bindTransport(transport: RoomTransport): void {
    this.unsubs.push(
      transport.onMessage((env, fromPeerId) => {
        if (this.closed || env.kind !== 'client') return;
        this.handleClientAction(env.action, fromPeerId);
      }),
      transport.onPeerJoin((peerId) => {
        if (this.closed) return;
        // Immediately greet newly joined peer so they discover hostPeerId right away
        if (this.gameState) {
          this.sendToPeer(peerId, {
            type: 'GAME_SYNC',
            state: this.getPublicGameState()!,
          });
        } else {
          this.sendToPeer(peerId, {
            type: 'LOBBY_SYNC',
            lobby: this.getLobbyState(),
          });
        }
      }),
      transport.onPeerLeave((peerId) => {
        if (this.closed) return;
        const clientId = this.peerToClient.get(peerId);
        this.peerToClient.delete(peerId);
        if (!clientId) return;

        // Only mark disconnected if no other active peerId maps to this clientId
        const stillMapped = Array.from(this.peerToClient.values()).includes(
          clientId
        );
        if (!stillMapped) {
          this.members = this.members.map((m) =>
            m.clientId === clientId ? { ...m, peerId: null, connected: false } : m
          );
          const pendingReq = this.pendingJoinRequests.get(clientId);
          if (pendingReq && pendingReq.peerId === peerId) {
            this.pendingJoinRequests.delete(clientId);
          }
          this.syncAll();
        }
      })
    );
    if (transport.onStatusChange && this.onTransportStatus) {
      this.unsubs.push(transport.onStatusChange(this.onTransportStatus));
    }
  }

  async replaceTransport(newTransport: RoomTransport): Promise<void> {
    if (this.closed) {
      await newTransport.leave();
      return;
    }
    const previous = this.transport;
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.peerToClient.clear();
    this.members = this.members.map((m) =>
      m.isHost ? m : { ...m, peerId: null, connected: false }
    );
    this.transport = newTransport;
    this.bindTransport(newTransport);
    await previous.leave();
    this.syncAll();
  }

  exportSnapshot(): HostRoomSnapshot {
    return {
      roomCode: this.roomCode,
      hostClientId: this.hostClientId,
      members: this.members,
      settings: this.settings,
      tracks: this.tracks,
      gameState: this.gameState,
      stealPassPlayerIds: Array.from(this.stealPassPlayerIds),
      savedAt: Date.now(),
    };
  }

  reannounceToPeers(): void {
    if (this.closed) return;
    this.syncAll();
  }

  private persistSnapshot(): void {
    this.onPersistSnapshot?.(this.exportSnapshot());
  }

  getLobbyState(): LobbyState {
    const host = this.members.find((m) => m.isHost);
    return {
      roomCode: this.roomCode,
      hostClientId: this.hostClientId,
      hostName: host?.name || 'Házigazda',
      members: this.members,
      settings: this.settings,
      trackCount: this.tracks.length,
      started: Boolean(this.gameState),
    };
  }

  getPublicGameState(): PublicGameState | null {
    if (!this.gameState) return null;
    const connectedIds = new Set(
      this.members.filter((m) => m.connected).map((m) => m.clientId)
    );
    const timerRemainingMs =
      this.phaseDeadlineAt !== null
        ? Math.max(0, this.phaseDeadlineAt - Date.now())
        : null;
    return sanitizeGameStateForClients(this.gameState, {
      roomCode: this.roomCode,
      hostClientId: this.hostClientId,
      connectedClientIds: connectedIds,
      stealPassPlayerIds: Array.from(this.stealPassPlayerIds),
      playback: this.playback,
      pendingJoinRequests: Array.from(this.pendingJoinRequests.values()),
      timerRemainingMs,
      timerTotalMs: this.phaseTotalMs,
    });
  }

  setHostPlaying(isPlaying: boolean): void {
    this.members = this.members.map((m) =>
      m.isHost ? { ...m, isPlaying } : m
    );
    this.syncAll();
  }

  private getUsedEmojis(excludeClientId?: string): Set<string> {
    const used = new Set<string>();
    for (const m of this.members) {
      if (m.clientId !== excludeClientId && m.emoji) used.add(m.emoji);
    }
    for (const req of this.pendingJoinRequests.values()) {
      if (req.clientId !== excludeClientId && req.emoji) used.add(req.emoji);
    }
    if (this.gameState) {
      for (const p of this.gameState.players) {
        if (p.id !== excludeClientId && p.emoji) used.add(p.emoji);
      }
    }
    return used;
  }

  private getUsedNames(excludeClientId?: string): Set<string> {
    const used = new Set<string>();
    for (const m of this.members) {
      if (m.clientId !== excludeClientId && m.name) used.add(m.name);
    }
    for (const req of this.pendingJoinRequests.values()) {
      if (req.clientId !== excludeClientId && req.name) used.add(req.name);
    }
    if (this.gameState) {
      for (const p of this.gameState.players) {
        if (p.id !== excludeClientId && p.name) used.add(p.name);
      }
    }
    return used;
  }

  assignRandomNamesToExistingGuests(): void {
    const hostMember = this.members.find((m) => m.isHost);
    const used = new Set<string>(hostMember?.name ? [hostMember.name] : []);
    this.members = this.members.map((m) => {
      if (m.isHost) return m;
      const nextName = pickUniqueRandomName(used);
      used.add(nextName);
      return { ...m, name: nextName };
    });
    this.syncAll();
  }

  updateHostProfile(patch: { name?: string; emoji?: string; color?: string }): void {
    if (patch.emoji !== undefined) {
      const usedEmojis = this.getUsedEmojis(this.hostClientId);
      if (usedEmojis.has(patch.emoji)) {
        this.onErrorToast?.('Ezt az ikont már használja valaki más!');
        return;
      }
    }
    this.members = this.members.map((m) =>
      m.isHost
        ? {
            ...m,
            name: patch.name !== undefined ? patch.name : m.name,
            emoji: patch.emoji !== undefined ? patch.emoji : m.emoji,
            color: patch.color !== undefined ? patch.color : m.color,
          }
        : m
    );
    this.syncAll();
  }

  updateSettingsAndTracks(settings: GameSettings, tracks: Track[]): void {
    this.settings = settings;
    this.tracks = tracks;
    this.syncAll();
  }

  updateRoomPreferences(patch: {
    theme?: AppThemeId;
    allowGuestCustomTheme?: boolean;
    allowGuestThemeStealText?: boolean;
    stealBannerText?: string;
    keepPlayingOnReveal?: boolean;
    turnTimerSeconds?: TurnTimerSeconds;
    stealTimerSeconds?: StealTimerSeconds;
    refundTokenOnSuccessfulSteal?: boolean;
    allowEveryoneGuess?: boolean;
    everyoneGuessWinnerLimit?: number | null;
    allowHalfTokensForPartialGuess?: boolean;
    allowBuyCardWithTokens?: boolean;
    assignRandomNames?: boolean;
  }): void {
    this.settings = { ...this.settings, ...patch };
    if (this.gameState) {
      this.gameState = {
        ...this.gameState,
        settings: { ...this.gameState.settings, ...patch },
      };
      if (
        patch.turnTimerSeconds !== undefined ||
        patch.stealTimerSeconds !== undefined
      ) {
        this.schedulePhaseTimerForCurrentState();
      }
    }
    this.syncAll();
  }

  removeMember(clientId: string): void {
    if (clientId === this.hostClientId) return;
    const member = this.members.find((m) => m.clientId === clientId);
    if (member?.peerId) {
      this.sendToPeer(member.peerId, {
        type: 'ROOM_CLOSED',
        reason: 'A Házigazda eltávolított a szobából.',
      });
      this.peerToClient.delete(member.peerId);
    }
    this.members = this.members.filter((m) => m.clientId !== clientId);
    this.syncAll();
  }

  setPlaybackStatus(patch: Partial<PlaybackMirror>): void {
    this.playback = { ...this.playback, ...patch };
    this.syncGameOnly();
  }

  startGame(): void {
    const playingMembers = this.members.filter((m) => m.isPlaying);
    const usedEmojis = new Set<string>();
    const playersInput: PlayerSetupInput[] = playingMembers.map((m) => {
      const emoji = pickFirstAvailableEmoji(usedEmojis, m.emoji);
      usedEmojis.add(emoji);
      return {
        id: m.clientId,
        name: m.name.trim() || 'Játékos',
        color: m.color,
        emoji,
      };
    });
    const emojiByClientId = new Map(
      playersInput.map((p) => [p.id, p.emoji] as const)
    );
    this.members = this.members.map((m) => {
      const nextEmoji = emojiByClientId.get(m.clientId);
      return nextEmoji ? { ...m, emoji: nextEmoji } : m;
    });

    const created = createGame(playersInput, this.tracks, this.settings);
    this.gameState = created;
    this.stealPassPlayerIds.clear();
    this.stealEnteredAt = 0;
    this.pendingJoinRequests.clear();
    this.clearPhaseTimer();
    this.playback = { isPlaying: false, isLoading: false, error: null };
    this.syncAll();
  }

  playAgain(): void {
    this.playbackHandlers.pausePlayback().catch(() => undefined);
    this.startGame();
  }

  dispatchLocalAction(action: ClientAction): void {
    this.handleClientAction(action, null);
  }

  async closeRoom(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.clearPhaseTimer();
    this.playbackHandlers.pausePlayback().catch(() => undefined);
    this.broadcast({
      type: 'ROOM_CLOSED',
      reason: 'A Házigazda bezárta a szobát.',
    });
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    await this.transport.leave();
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    this.phaseDeadlineAt = null;
    this.phaseTotalMs = null;
  }

  private schedulePhaseTimerForCurrentState(): void {
    this.clearPhaseTimer();
    if (this.closed || !this.gameState) return;

    const { turnPhase, roundNumber, settings } = this.gameState;

    if (turnPhase === 'listening' && (settings.turnTimerSeconds ?? 0) > 0) {
      const totalMs = settings.turnTimerSeconds! * 1000;
      this.phaseTotalMs = totalMs;
      this.phaseDeadlineAt = Date.now() + totalMs;

      this.phaseTimer = setTimeout(() => {
        if (this.closed || !this.gameState) return;
        if (
          this.gameState.turnPhase !== 'listening' ||
          this.gameState.roundNumber !== roundNumber
        ) {
          return;
        }
        const active = this.gameState.players[this.gameState.currentPlayerIndex];
        const middleSlot = Math.floor((active?.timeline.length ?? 0) / 2);
        const next = confirmPlacement(
          this.gameState,
          middleSlot,
          this.gameState.currentGuess
        );
        this.gameState = next;
        this.stealPassPlayerIds.clear();
        if (next.turnPhase === 'steal') {
          this.stealEnteredAt = Date.now();
          this.schedulePhaseTimerForCurrentState();
        } else {
          this.clearPhaseTimer();
          if (next.settings.keepPlayingOnReveal === false) {
            this.stopPlaybackQuietly();
          }
        }
        this.broadcast({
          type: 'ERROR_TOAST',
          message: '⏰ Lejárt az idő — automatikus beszúrás középre!',
        });
        this.onErrorToast?.('⏰ Lejárt az idő — automatikus beszúrás középre!');
        this.syncGameOnly();
      }, totalMs + 650);
      return;
    }

    if (turnPhase === 'steal' && (settings.stealTimerSeconds ?? 0) > 0) {
      const totalMs = settings.stealTimerSeconds! * 1000;
      this.phaseTotalMs = totalMs;
      this.phaseDeadlineAt = Date.now() + totalMs;

      this.phaseTimer = setTimeout(() => {
        if (this.closed || !this.gameState) return;
        if (
          this.gameState.turnPhase !== 'steal' ||
          this.gameState.roundNumber !== roundNumber
        ) {
          return;
        }
        this.clearPhaseTimer();
        if (this.gameState.settings.keepPlayingOnReveal === false) {
          this.stopPlaybackQuietly();
        }
        this.gameState = revealAndScore(this.gameState);
        this.syncGameOnly();
      }, totalMs);
    }
  }

  private sendToPeer(peerId: string, message: HostBroadcast): void {
    this.transport.sendToPeer(peerId, { kind: 'host', message });
  }

  private broadcast(message: HostBroadcast): void {
    this.transport.broadcast({ kind: 'host', message });
  }

  private sendError(clientId: string, peerId: string | null, message: string): void {
    if (peerId) {
      this.sendToPeer(peerId, {
        type: 'ERROR_TOAST',
        targetClientId: clientId,
        message,
      });
    } else {
      this.onErrorToast?.(message);
    }
  }

  private syncAll(): void {
    const lobby = this.getLobbyState();
    this.onLobbyChange(lobby);
    this.broadcast({ type: 'LOBBY_SYNC', lobby });

    const pub = this.getPublicGameState();
    this.onPublicStateChange(pub);
    if (pub) {
      this.broadcast({ type: 'GAME_SYNC', state: pub });
    }
    this.persistSnapshot();
  }

  private syncGameOnly(): void {
    const pub = this.getPublicGameState();
    this.onPublicStateChange(pub);
    if (pub) {
      this.broadcast({ type: 'GAME_SYNC', state: pub });
    }
    this.persistSnapshot();
  }

  private isHostOrActive(clientId: string): boolean {
    if (clientId === this.hostClientId) return true;
    if (!this.gameState) return false;
    const active = this.gameState.players[this.gameState.currentPlayerIndex];
    return active?.id === clientId;
  }

  private allEligibleChallengersDecided(): boolean {
    if (!this.gameState) return true;
    const eligible = this.gameState.players.filter(
      (p, idx) => idx !== this.gameState!.currentPlayerIndex && p.tokens >= 1
    );
    if (eligible.length === 0) return true;
    return eligible.every(
      (p) =>
        this.gameState!.stealAttempts.some((a) => a.playerId === p.id) ||
        this.stealPassPlayerIds.has(p.id)
    );
  }

  private handleClientAction(action: ClientAction, fromPeerId: string | null): void {
    if (fromPeerId) {
      this.peerToClient.set(fromPeerId, action.clientId);
    }

    switch (action.type) {
      case 'JOIN_LOBBY': {
        const existing = this.members.find((m) => m.clientId === action.clientId);
        if (existing) {
          const usedEmojis = this.getUsedEmojis(action.clientId);
          const candidateEmoji = action.emoji?.trim();
          const nextEmoji =
            candidateEmoji && !usedEmojis.has(candidateEmoji)
              ? candidateEmoji
              : pickFirstAvailableEmoji(usedEmojis, existing.emoji);
          const candidateName = action.name.trim();
          const nextName = !isInvalidPlayerName(candidateName)
            ? candidateName
            : existing.name;
          this.members = this.members.map((m) =>
            m.clientId === action.clientId
              ? {
                  ...m,
                  peerId: fromPeerId ?? m.peerId,
                  name: nextName,
                  emoji: nextEmoji,
                  color: action.color || m.color,
                  connected: true,
                }
              : m
          );
          this.syncAll();
          return;
        }

        if (!this.gameState) {
          const playingCount = this.members.filter((m) => m.isPlaying).length;
          if (playingCount >= MAX_PLAYERS) {
            this.sendError(
              action.clientId,
              fromPeerId,
              `A szoba megtelt (maximum ${MAX_PLAYERS} játékos).`
            );
            return;
          }
        }

        if (this.gameState) {
          if (this.gameState.turnPhase === 'gameover') {
            this.sendError(
              action.clientId,
              fromPeerId,
              'A játék már véget ért ebben a szobában.'
            );
            return;
          }

          const usedNames = this.getUsedNames(action.clientId);
          const usedEmojis = this.getUsedEmojis(action.clientId);

          let resolvedName = action.name.trim();
          if (this.settings.assignRandomNames) {
            resolvedName = pickUniqueRandomName(usedNames);
          } else if (isInvalidPlayerName(resolvedName)) {
            this.sendError(
              action.clientId,
              fromPeerId,
              'Adj meg egy valódi nevet (min. 2 karakter, nem lehet „Játékos”)!'
            );
            return;
          }

          const assignedEmoji = pickFirstAvailableEmoji(usedEmojis, action.emoji);
          if (action.emoji && assignedEmoji !== action.emoji) {
            this.sendError(
              action.clientId,
              fromPeerId,
              `${action.emoji} már foglalt volt, ezért a(z) ${assignedEmoji} ikont kaptad — a váróteremben válthatsz másik szabadra!`
            );
          }

          const fallbackColor =
            GUEST_COLORS[
              (this.gameState.players.length + this.pendingJoinRequests.size) %
                GUEST_COLORS.length
            ];
          this.pendingJoinRequests.set(action.clientId, {
            clientId: action.clientId,
            peerId: fromPeerId,
            name: resolvedName,
            emoji: assignedEmoji,
            color: action.color || fallbackColor,
            requestedAt: Date.now(),
          });

          const pendingMsg =
            'Csatlakozási kérelem elküldve! Várakozás a Házigazda jóváhagyására…';
          if (fromPeerId) {
            this.sendToPeer(fromPeerId, {
              type: 'JOIN_PENDING',
              targetClientId: action.clientId,
              message: pendingMsg,
            });
          }
          this.syncGameOnly();
          return;
        }

        const usedNames = this.getUsedNames(action.clientId);
        const usedEmojis = this.getUsedEmojis(action.clientId);

        let resolvedName = action.name.trim();
        if (this.settings.assignRandomNames) {
          resolvedName = pickUniqueRandomName(usedNames);
        } else if (isInvalidPlayerName(resolvedName)) {
          this.sendError(
            action.clientId,
            fromPeerId,
            'Adj meg egy valódi nevet (min. 2 karakter, nem lehet „Játékos”)!'
          );
          return;
        }

        const assignedEmoji = pickFirstAvailableEmoji(usedEmojis, action.emoji);
        if (action.emoji && assignedEmoji !== action.emoji) {
          this.sendError(
            action.clientId,
            fromPeerId,
            `${action.emoji} már foglalt volt, ezért a(z) ${assignedEmoji} ikont kaptad — a váróteremben válthatsz másik szabadra!`
          );
        }

        const fallbackColor =
          GUEST_COLORS[(this.members.length - 1) % GUEST_COLORS.length];
        this.members = [
          ...this.members,
          {
            clientId: action.clientId,
            peerId: fromPeerId,
            name: resolvedName,
            emoji: assignedEmoji,
            color: action.color || fallbackColor,
            isHost: false,
            isPlaying: true,
            connected: true,
          },
        ];
        this.syncAll();
        return;
      }

      case 'UPDATE_PROFILE': {
        const usedEmojis = this.getUsedEmojis(action.clientId);
        const pending = this.pendingJoinRequests.get(action.clientId);
        const trimmedName = action.name.trim();

        if (isInvalidPlayerName(trimmedName)) {
          this.sendError(
            action.clientId,
            fromPeerId,
            'A név nem lehet üres vagy „Játékos”!'
          );
        }
        const emojiTaken = Boolean(action.emoji && usedEmojis.has(action.emoji));
        if (emojiTaken) {
          this.sendError(
            action.clientId,
            fromPeerId,
            'Ezt az ikont már használja valaki más!'
          );
        }

        if (pending) {
          this.pendingJoinRequests.set(action.clientId, {
            ...pending,
            peerId: fromPeerId ?? pending.peerId,
            name: !isInvalidPlayerName(trimmedName) ? trimmedName : pending.name,
            emoji:
              action.emoji && !emojiTaken ? action.emoji : pending.emoji,
            color: action.color || pending.color,
          });
          this.syncGameOnly();
          return;
        }
        this.members = this.members.map((m) =>
          m.clientId === action.clientId
            ? {
                ...m,
                peerId: fromPeerId ?? m.peerId,
                name: !isInvalidPlayerName(trimmedName) ? trimmedName : m.name,
                emoji: action.emoji && !emojiTaken ? action.emoji : m.emoji,
                color: action.color || m.color,
                connected: true,
              }
            : m
        );
        this.syncAll();
        return;
      }

      case 'REJOIN': {
        const known = this.members.find((m) => m.clientId === action.clientId);
        if (!known) {
          if (fromPeerId) {
            this.sendToPeer(fromPeerId, {
              type: 'LOBBY_SYNC',
              lobby: this.getLobbyState(),
            });
          }
          return;
        }
        this.members = this.members.map((m) =>
          m.clientId === action.clientId
            ? { ...m, peerId: fromPeerId ?? m.peerId, connected: true }
            : m
        );
        this.syncAll();
        return;
      }

      default:
        break;
    }

    if (!this.gameState) return;

    switch (action.type) {
      case 'START_TURN': {
        if (!this.isHostOrActive(action.clientId)) {
          this.sendError(
            action.clientId,
            fromPeerId,
            'Csak a soron következő játékos vagy a Házigazda indíthatja a kört.'
          );
          return;
        }
        if (
          action.expectedRound !== undefined &&
          action.expectedRound !== this.gameState.roundNumber
        ) {
          return;
        }
        if (this.gameState.turnPhase !== 'ready') return;
        const next = drawNextTrack(this.gameState);
        this.gameState = next;
        this.stealPassPlayerIds.clear();
        this.schedulePhaseTimerForCurrentState();
        this.syncGameOnly();
        if (next.currentTrack) {
          const offset = next.settings.startAtMiddle ? 30000 : 0;
          this.triggerPlaybackStart(next.currentTrack, offset);
        }
        return;
      }

      case 'BUY_FREE_CARD': {
        if (!this.isHostOrActive(action.clientId)) return;
        if (this.gameState.turnPhase !== 'ready') return;
        this.gameState = buyFreeCardWithTokens(this.gameState);
        this.syncGameOnly();
        return;
      }

      case 'PLAYBACK_CMD': {
        if (!this.isHostOrActive(action.clientId)) return;
        const canControlInGameover =
          this.gameState.turnPhase === 'gameover' &&
          action.clientId === this.hostClientId;
        if (
          (this.gameState.turnPhase !== 'listening' &&
            this.gameState.turnPhase !== 'reveal' &&
            !canControlInGameover) ||
          !this.gameState.currentTrack
        ) {
          return;
        }
        this.executePlaybackCommand(action.command, this.gameState.currentTrack);
        return;
      }

      case 'SKIP_TRACK': {
        if (!this.isHostOrActive(action.clientId)) return;
        if (this.gameState.turnPhase !== 'listening') return;
        const next = skipTrackWithToken(this.gameState);
        if (next === this.gameState) return;
        this.gameState = next;
        this.schedulePhaseTimerForCurrentState();
        this.syncGameOnly();
        if (next.currentTrack) {
          const offset = next.settings.startAtMiddle ? 30000 : 0;
          this.triggerPlaybackStart(next.currentTrack, offset);
        }
        return;
      }

      case 'CONFIRM_PLACEMENT': {
        if (!this.isHostOrActive(action.clientId)) {
          this.sendError(
            action.clientId,
            fromPeerId,
            'Nem te vagy a soron következő játékos.'
          );
          return;
        }
        if (this.gameState.turnPhase !== 'listening') return;
        const next = confirmPlacement(
          this.gameState,
          action.slotIndex,
          action.guess
        );
        this.gameState = next;
        this.stealPassPlayerIds.clear();
        if (next.turnPhase === 'steal') {
          this.stealEnteredAt = Date.now();
          this.schedulePhaseTimerForCurrentState();
        } else if (next.turnPhase === 'reveal') {
          this.clearPhaseTimer();
          if (next.settings.keepPlayingOnReveal === false) {
            this.stopPlaybackQuietly();
          }
        }
        this.syncGameOnly();
        return;
      }

      case 'TOGGLE_STEAL': {
        if (this.gameState.turnPhase !== 'steal') return;
        const active = this.gameState.players[this.gameState.currentPlayerIndex];
        if (action.clientId === active.id) return;
        const challenger = this.gameState.players.find(
          (p) => p.id === action.clientId
        );
        if (!challenger || challenger.tokens < 1) return;

        // Notify if another player already claimed that slot
        const takenByOther = this.gameState.stealAttempts.some(
          (a) =>
            a.playerId !== action.clientId && a.slotIndex === action.slotIndex
        );
        if (takenByOther) {
          this.sendError(
            action.clientId,
            fromPeerId,
            'Ezt a helyet már lefoglalta valaki más!'
          );
          return;
        }

        this.stealPassPlayerIds.delete(action.clientId);
        this.gameState = toggleStealAttempt(
          this.gameState,
          action.clientId,
          action.slotIndex
        );
        this.syncGameOnly();
        return;
      }

      case 'PASS_STEAL': {
        if (this.gameState.turnPhase !== 'steal') return;
        const active = this.gameState.players[this.gameState.currentPlayerIndex];
        if (action.clientId === active.id) return;
        // Remove any previous steal attempt from this player and mark passed
        this.gameState = {
          ...this.gameState,
          stealAttempts: this.gameState.stealAttempts.filter(
            (a) => a.playerId !== action.clientId
          ),
        };
        this.stealPassPlayerIds.add(action.clientId);
        this.syncGameOnly();
        return;
      }

      case 'REVEAL_NOW': {
        if (!this.isHostOrActive(action.clientId)) return;
        if (
          action.expectedRound !== undefined &&
          action.expectedRound !== this.gameState.roundNumber
        ) {
          return;
        }
        if (this.gameState.turnPhase !== 'steal') return;
        // Prevent accidental double-tap/ghost-click immediately after confirming placement
        // unless every eligible challenger has already voted.
        if (
          !this.allEligibleChallengersDecided() &&
          Date.now() - this.stealEnteredAt < 1800
        ) {
          return;
        }
        this.clearPhaseTimer();
        if (this.gameState.settings.keepPlayingOnReveal === false) {
          this.stopPlaybackQuietly();
        }
        this.gameState = revealAndScore(this.gameState);
        this.syncGameOnly();
        return;
      }

      case 'SUBMIT_PLAYER_GUESS': {
        if (
          this.gameState.turnPhase !== 'listening' &&
          this.gameState.turnPhase !== 'steal'
        ) {
          return;
        }
        const next = submitPlayerGuess(
          this.gameState,
          action.clientId,
          action.guess,
          Date.now()
        );
        if (next === this.gameState) return;
        this.gameState = next;
        this.syncGameOnly();
        return;
      }

      case 'TOGGLE_BONUS_TOKEN': {
        if (this.gameState.turnPhase !== 'reveal') return;
        const active = this.gameState.players[this.gameState.currentPlayerIndex];
        const isHostAction = action.clientId === this.hostClientId;
        const isSelfActiveAction =
          action.clientId === active?.id &&
          (!action.targetPlayerId || action.targetPlayerId === active?.id);
        if (!isHostAction && !isSelfActiveAction) return;
        this.gameState = toggleBonusTokenOnReveal(
          this.gameState,
          action.targetPlayerId,
          action.bonusDelta
        );
        this.syncGameOnly();
        return;
      }

      case 'OVERRIDE_YEAR': {
        if (action.clientId !== this.hostClientId) return;
        if (this.gameState.turnPhase !== 'reveal' || !this.gameState.currentTrack) {
          return;
        }
        if (action.year < 1900 || action.year > 2030) return;
        this.playbackHandlers.onYearOverride?.(
          this.gameState.currentTrack.id,
          action.year
        );
        this.gameState = overrideCurrentTrackYearOnReveal(
          this.gameState,
          action.year
        );
        this.syncGameOnly();
        return;
      }

      case 'NEXT_TURN': {
        if (!this.isHostOrActive(action.clientId)) return;
        if (
          action.expectedRound !== undefined &&
          action.expectedRound !== this.gameState.roundNumber
        ) {
          return;
        }
        if (this.gameState.turnPhase !== 'reveal') return;
        this.clearPhaseTimer();
        this.stealPassPlayerIds.clear();
        const next = advanceTurn(this.gameState);
        this.gameState = next;
        if (next.turnPhase === 'gameover') {
          this.syncGameOnly();
          if (!this.playback.isPlaying && next.currentTrack) {
            this.executePlaybackCommand('toggle', next.currentTrack);
          }
          return;
        }
        this.stopPlaybackQuietly();
        this.playback = { isPlaying: false, isLoading: false, error: null };
        this.syncGameOnly();
        return;
      }

      case 'HOST_FORCE_SKIP_TURN': {
        if (action.clientId !== this.hostClientId) return;
        if (
          action.expectedRound !== undefined &&
          action.expectedRound !== this.gameState.roundNumber
        ) {
          return;
        }
        if (this.gameState.turnPhase === 'gameover') return;
        this.clearPhaseTimer();
        this.stealPassPlayerIds.clear();
        const next = forceSkipTurn(this.gameState);
        this.gameState = next;
        if (next.turnPhase === 'gameover') {
          this.syncGameOnly();
          if (!this.playback.isPlaying && next.currentTrack) {
            this.executePlaybackCommand('toggle', next.currentTrack);
          }
          return;
        }
        this.stopPlaybackQuietly();
        this.playback = { isPlaying: false, isLoading: false, error: null };
        this.syncGameOnly();
        return;
      }

      case 'HOST_FREE_SKIP_TRACK': {
        if (action.clientId !== this.hostClientId) return;
        if (
          action.expectedRound !== undefined &&
          action.expectedRound !== this.gameState.roundNumber
        ) {
          return;
        }
        if (this.gameState.turnPhase !== 'listening') return;
        const next = skipTrackFree(this.gameState);
        if (next === this.gameState) return;
        this.gameState = next;
        this.schedulePhaseTimerForCurrentState();
        this.broadcast({
          type: 'ERROR_TOAST',
          message: '⏭️ A Házigazda ingyen új dalt indított!',
        });
        this.onErrorToast?.('⏭️ A Házigazda ingyen új dalt indított!');
        this.syncGameOnly();
        if (next.currentTrack) {
          const offset = next.settings.startAtMiddle ? 30000 : 0;
          this.triggerPlaybackStart(next.currentTrack, offset);
        }
        return;
      }

      case 'HOST_REPLAY_TURN_NEW_TRACK': {
        if (action.clientId !== this.hostClientId) return;
        if (!this.gameState.turnStartSnapshot) return;
        const next = replayTurnWithNewTrack(this.gameState);
        if (next === this.gameState) return;
        this.gameState = next;
        this.stealPassPlayerIds.clear();
        this.schedulePhaseTimerForCurrentState();
        this.broadcast({
          type: 'ERROR_TOAST',
          message: '🔄 A kör újraindult egy új dallal!',
        });
        this.onErrorToast?.('🔄 A kör újraindult egy új dallal!');
        this.syncGameOnly();
        if (next.currentTrack) {
          const offset = next.settings.startAtMiddle ? 30000 : 0;
          this.triggerPlaybackStart(next.currentTrack, offset);
        }
        return;
      }

      case 'HOST_RETURN_TO_LAST_REVEAL': {
        if (action.clientId !== this.hostClientId) return;
        if (!this.gameState.lastRevealSnapshot) return;
        this.clearPhaseTimer();
        this.stopPlaybackQuietly();
        this.stealPassPlayerIds.clear();
        this.gameState = returnToLastReveal(this.gameState);
        this.broadcast({
          type: 'ERROR_TOAST',
          message: '↩️ Visszalépve az előző felfedéshez!',
        });
        this.onErrorToast?.('↩️ Visszalépve az előző felfedéshez!');
        this.syncGameOnly();
        return;
      }

      case 'KICK_PLAYER': {
        if (action.clientId !== this.hostClientId) return;
        if (action.targetPlayerId === this.hostClientId) return;
        const targetMember = this.members.find(
          (m) => m.clientId === action.targetPlayerId
        );
        const targetPlayer = this.gameState.players.find(
          (p) => p.id === action.targetPlayerId
        );
        if (!targetPlayer) return;
        if (this.gameState.players.length <= 1) return;

        const wasActive =
          this.gameState.players[this.gameState.currentPlayerIndex]?.id ===
          action.targetPlayerId;

        if (targetMember?.peerId) {
          this.sendToPeer(targetMember.peerId, {
            type: 'ROOM_CLOSED',
            reason:
              'A Házigazda eltávolított a játékból. A szobakóddal bármikor újracsatlakozhatsz!',
          });
          this.peerToClient.delete(targetMember.peerId);
        }
        this.members = this.members.filter(
          (m) => m.clientId !== action.targetPlayerId
        );
        this.stealPassPlayerIds.delete(action.targetPlayerId);
        this.pendingJoinRequests.delete(action.targetPlayerId);
        this.gameState = removePlayerMidGame(
          this.gameState,
          action.targetPlayerId
        );

        if (wasActive) {
          this.clearPhaseTimer();
          this.stopPlaybackQuietly();
          this.stealPassPlayerIds.clear();
          this.playback = { isPlaying: false, isLoading: false, error: null };
        }
        const kickedName = targetPlayer.name;
        this.broadcast({
          type: 'ERROR_TOAST',
          message: `👢 ${kickedName} eltávolítva (újracsatlakozhat a kóddal).`,
        });
        this.onErrorToast?.(
          `👢 ${kickedName} eltávolítva (újracsatlakozhat a kóddal).`
        );
        this.syncAll();
        return;
      }

      case 'SEND_REACTION': {
        if (!(REACTION_EMOJIS as readonly string[]).includes(action.emoji)) {
          return;
        }
        const now = Date.now();
        const prevAt = this.lastReactionAtByClient.get(action.clientId) ?? 0;
        if (now - prevAt < 400) return;
        this.lastReactionAtByClient.set(action.clientId, now);

        const member = this.members.find((m) => m.clientId === action.clientId);
        const player = this.gameState?.players.find(
          (p) => p.id === action.clientId
        );
        const senderName = player?.name || member?.name || 'Játékos';
        const senderEmoji = player?.emoji || member?.emoji || '🎧';

        const reaction: ReactionEvent = {
          id: `rx-${now}-${Math.random().toString(36).slice(2, 7)}`,
          senderId: action.clientId,
          senderName,
          senderEmoji,
          emoji: action.emoji,
          createdAt: now,
        };
        this.onReaction?.(reaction);
        this.broadcast({ type: 'REACTION_EVENT', reaction });
        return;
      }

      case 'APPROVE_LATE_JOIN': {
        if (action.clientId !== this.hostClientId) return;
        if (!this.gameState || this.gameState.turnPhase === 'gameover') return;
        const req = this.pendingJoinRequests.get(action.targetClientId);
        if (!req) return;

        if (action.replacePlayerId) {
          const targetSeat = this.gameState.players.find(
            (p) => p.id === action.replacePlayerId
          );
          if (!targetSeat || action.replacePlayerId === this.hostClientId) {
            return;
          }

          this.pendingJoinRequests.delete(action.targetClientId);

          const oldMember = this.members.find(
            (m) => m.clientId === action.replacePlayerId
          );
          if (oldMember?.peerId && oldMember.peerId !== req.peerId) {
            this.sendToPeer(oldMember.peerId, {
              type: 'ROOM_CLOSED',
              reason: `A Házigazda átadta a helyedet ${req.name} játékosnak.`,
            });
            this.peerToClient.delete(oldMember.peerId);
          }

          const usedEmojis = this.getUsedEmojis(req.clientId);
          usedEmojis.delete(targetSeat.emoji);
          const finalEmoji = pickFirstAvailableEmoji(usedEmojis, req.emoji);

          const nextMember: RoomMember = {
            clientId: req.clientId,
            peerId: req.peerId,
            name: req.name,
            emoji: finalEmoji,
            color: req.color,
            isHost: false,
            isPlaying: true,
            connected: true,
          };

          const hadOldMember = this.members.some(
            (m) => m.clientId === action.replacePlayerId
          );
          this.members = hadOldMember
            ? this.members.map((m) =>
                m.clientId === action.replacePlayerId ? nextMember : m
              )
            : [
                ...this.members.filter((m) => m.clientId !== req.clientId),
                nextMember,
              ];

          if (this.stealPassPlayerIds.has(action.replacePlayerId)) {
            this.stealPassPlayerIds.delete(action.replacePlayerId);
            this.stealPassPlayerIds.add(req.clientId);
          }

          this.gameState = replacePlayerMidGame(
            this.gameState,
            action.replacePlayerId,
            {
              id: req.clientId,
              name: req.name,
              emoji: finalEmoji,
              color: req.color,
            }
          );

          const takeoverMsg = `🔄 ${finalEmoji} ${req.name} átvette ${targetSeat.name} helyét (${targetSeat.timeline.length} kártya, ${formatTokenCount(targetSeat.tokens)} 🪙)!`;
          this.broadcast({ type: 'ERROR_TOAST', message: takeoverMsg });
          this.onErrorToast?.(takeoverMsg);
          this.syncAll();
          return;
        }

        if (this.gameState.players.length >= MAX_PLAYERS) {
          this.pendingJoinRequests.delete(action.targetClientId);
          if (req.peerId) {
            this.sendError(
              req.clientId,
              req.peerId,
              `A szoba megtelt (maximum ${MAX_PLAYERS} játékos).`
            );
          }
          this.syncGameOnly();
          return;
        }

        this.pendingJoinRequests.delete(action.targetClientId);
        const usedEmojis = this.getUsedEmojis(req.clientId);
        const finalEmoji = pickFirstAvailableEmoji(usedEmojis, req.emoji);
        if (!this.members.some((m) => m.clientId === req.clientId)) {
          this.members = [
            ...this.members,
            {
              clientId: req.clientId,
              peerId: req.peerId,
              name: req.name,
              emoji: finalEmoji,
              color: req.color,
              isHost: false,
              isPlaying: true,
              connected: true,
            },
          ];
        }

        this.gameState = addPlayerMidGame(
          this.gameState,
          {
            id: req.clientId,
            name: req.name,
            color: req.color,
            emoji: finalEmoji,
          },
          action.starterCardCount
        );
        this.syncAll();
        return;
      }

      case 'REJECT_LATE_JOIN': {
        if (action.clientId !== this.hostClientId) return;
        const req = this.pendingJoinRequests.get(action.targetClientId);
        if (!req) return;
        this.pendingJoinRequests.delete(action.targetClientId);
        if (req.peerId) {
          this.sendToPeer(req.peerId, {
            type: 'ROOM_CLOSED',
            reason: 'A Házigazda elutasította a csatlakozást.',
          });
          this.peerToClient.delete(req.peerId);
        }
        this.syncGameOnly();
        return;
      }
    }
  }

  private triggerPlaybackStart(track: Track, offsetMs: number): void {
    const seq = ++this.playbackSeq;
    this.setPlaybackStatus({ isLoading: true, error: null });
    this.playbackHandlers
      .playTrack(track, offsetMs)
      .then(() => {
        if (seq !== this.playbackSeq) return;
        this.setPlaybackStatus({ isPlaying: true, isLoading: false, error: null });
      })
      .catch((err) => {
        if (seq !== this.playbackSeq) return;
        this.setPlaybackStatus({
          isPlaying: false,
          isLoading: false,
          error:
            err instanceof Error
              ? err.message
              : 'Nem sikerült elindítani a Spotify lejátszást.',
        });
      });
  }

  private executePlaybackCommand(command: PlaybackCommand, track: Track): void {
    const seq = ++this.playbackSeq;
    this.setPlaybackStatus({ isLoading: true, error: null });
    const promise =
      command === 'toggle'
        ? this.playbackHandlers.togglePlay(track)
        : command === 'restart'
          ? this.playbackHandlers.restartTrack(track)
          : command === 'seek_back'
            ? this.playbackHandlers.seekDelta(-10000)
            : this.playbackHandlers.seekDelta(15000);

    promise
      .then(() => {
        if (seq !== this.playbackSeq) return;
        const nextPlaying =
          command === 'toggle' ? !this.playback.isPlaying : true;
        this.setPlaybackStatus({
          isPlaying: nextPlaying,
          isLoading: false,
          error: null,
        });
      })
      .catch((err) => {
        if (seq !== this.playbackSeq) return;
        this.setPlaybackStatus({
          isLoading: false,
          error:
            err instanceof Error ? err.message : 'Lejátszási hiba történt.',
        });
      });
  }

  private stopPlaybackQuietly(): void {
    this.playbackSeq += 1;
    this.playback = { ...this.playback, isPlaying: false, isLoading: false };
    this.playbackHandlers.pausePlayback().catch(() => undefined);
  }
}
