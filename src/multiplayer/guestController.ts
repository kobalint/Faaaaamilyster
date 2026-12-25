import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import type {
  ClientAction,
  LobbyState,
  PublicGameState,
  ReactionEvent,
} from './protocol';
import type { RoomTransport, TransportDiagnostics } from './transport';

export type GuestConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

export interface GuestControllerOptions {
  roomCode: string;
  clientId: string;
  profile: { name: string; emoji: string; color: string };
  transportFactory: (roomCode: string) => RoomTransport;
  onLobbyChange: (lobby: LobbyState) => void;
  onPublicStateChange: (state: PublicGameState) => void;
  onConnectionChange: (status: GuestConnectionStatus) => void;
  onJoinPending?: (message: string) => void;
  onReaction?: (reaction: ReactionEvent) => void;
  onTransportStatus?: (status: TransportDiagnostics) => void;
  onErrorToast?: (message: string) => void;
  onRoomClosed?: (reason: string) => void;
}

export class GuestSessionController {
  private readonly roomCode: string;
  private readonly clientId: string;
  private profile: { name: string; emoji: string; color: string };
  private transportFactory: (roomCode: string) => RoomTransport;
  private readonly onLobbyChange: (lobby: LobbyState) => void;
  private readonly onPublicStateChange: (state: PublicGameState) => void;
  private readonly onConnectionChange: (status: GuestConnectionStatus) => void;
  private readonly onJoinPending?: (message: string) => void;
  private readonly onReaction?: (reaction: ReactionEvent) => void;
  private readonly onTransportStatus?: (status: TransportDiagnostics) => void;
  private readonly onErrorToast?: (message: string) => void;
  private readonly onRoomClosed?: (reason: string) => void;

  private transport: RoomTransport | null = null;
  private hostPeerId: string | null = null;
  private hasJoinedOnce = false;
  private isPendingApproval = false;
  private closed = false;
  private unsubs: Array<() => void> = [];
  private retryTimer: number | null = null;
  private wakeupWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSyncAt = 0;
  private lastReconnectAt = 0;
  private hiddenAt: number | null = null;
  private lifecycleCleanup: Array<() => void> = [];

  constructor(opts: GuestControllerOptions) {
    this.roomCode = opts.roomCode.toUpperCase();
    this.clientId = opts.clientId;
    this.profile = opts.profile;
    this.transportFactory = opts.transportFactory;
    this.onLobbyChange = opts.onLobbyChange;
    this.onPublicStateChange = opts.onPublicStateChange;
    this.onConnectionChange = opts.onConnectionChange;
    this.onJoinPending = opts.onJoinPending;
    this.onReaction = opts.onReaction;
    this.onTransportStatus = opts.onTransportStatus;
    this.onErrorToast = opts.onErrorToast;
    this.onRoomClosed = opts.onRoomClosed;

    this.connectTransport();
    this.attachLifecycleListeners();
  }

  updateProfile(patch: { name?: string; emoji?: string; color?: string }): void {
    this.profile = {
      name: patch.name !== undefined ? patch.name : this.profile.name,
      emoji: patch.emoji !== undefined ? patch.emoji : this.profile.emoji,
      color: patch.color !== undefined ? patch.color : this.profile.color,
    };
    this.sendAction({
      type: 'UPDATE_PROFILE',
      clientId: this.clientId,
      name: this.profile.name,
      emoji: this.profile.emoji,
      color: this.profile.color,
    });
  }

  sendAction(action: ClientAction): void {
    if (!this.transport || this.closed) return;
    if (this.hostPeerId) {
      this.transport.sendToPeer(this.hostPeerId, { kind: 'client', action });
    } else {
      this.transport.broadcast({ kind: 'client', action });
    }
  }

  async reconnect(manual = false): Promise<void> {
    if (this.closed) return;
    const now = Date.now();
    if (!manual && now - this.lastReconnectAt < 8000) {
      return;
    }
    this.lastReconnectAt = now;
    this.onConnectionChange('reconnecting');
    await this.teardownTransport();
    this.hostPeerId = null;
    this.connectTransport();
  }

  async switchTransportFactory(
    factory: (roomCode: string) => RoomTransport
  ): Promise<void> {
    this.transportFactory = factory;
    await this.reconnect(true);
  }

  async leave(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.clearRetryTimer();
    this.clearWakeupWatchdog();
    this.lifecycleCleanup.forEach((fn) => fn());
    this.lifecycleCleanup = [];
    await this.teardownTransport();
  }

  private connectTransport(): void {
    this.isPendingApproval = false;
    this.onConnectionChange(this.hasJoinedOnce ? 'reconnecting' : 'connecting');
    const transport = this.transportFactory(this.roomCode);
    this.transport = transport;

    const sendHandshake = (targetPeerId?: string) => {
      if (this.closed || !this.transport) return;
      const action: ClientAction = this.hasJoinedOnce
        ? { type: 'REJOIN', clientId: this.clientId }
        : {
            type: 'JOIN_LOBBY',
            clientId: this.clientId,
            name: this.profile.name,
            emoji: this.profile.emoji,
            color: this.profile.color,
          };
      if (targetPeerId) {
        this.transport.sendToPeer(targetPeerId, { kind: 'client', action });
      } else {
        this.transport.broadcast({ kind: 'client', action });
      }
    };

    this.unsubs.push(
      transport.onMessage((env, fromPeerId) => {
        if (this.closed || env.kind !== 'host') return;
        this.hostPeerId = fromPeerId;
        this.lastSyncAt = Date.now();
        this.clearWakeupWatchdog();

        const msg = env.message;
        switch (msg.type) {
          case 'REACTION_EVENT': {
            this.onReaction?.(msg.reaction);
            break;
          }
          case 'LOBBY_SYNC': {
            const myMember = msg.lobby.members.find(
              (m) => m.clientId === this.clientId
            );
            if (!myMember) {
              // Host greeted us on peerJoin before receiving our JOIN_LOBBY
              sendHandshake(fromPeerId);
            } else {
              this.profile = {
                name: myMember.name,
                emoji: myMember.emoji,
                color: myMember.color,
              };
              this.hasJoinedOnce = true;
              this.clearRetryTimer();
              this.onConnectionChange('connected');
            }
            this.onLobbyChange(msg.lobby);
            break;
          }
          case 'GAME_SYNC': {
            const myPlayer = msg.state.players.find(
              (p) => p.id === this.clientId
            );
            if (!myPlayer) {
              // Mid-game guest awaiting host approval: send JOIN_LOBBY if not pending yet and keep lobby screen
              this.hostPeerId = fromPeerId;
              this.clearRetryTimer();
              this.onConnectionChange('connected');
              if (!this.isPendingApproval) {
                this.transport?.sendToPeer(fromPeerId, {
                  kind: 'client',
                  action: {
                    type: 'JOIN_LOBBY',
                    clientId: this.clientId,
                    name: this.profile.name,
                    emoji: this.profile.emoji,
                    color: this.profile.color,
                  },
                });
              }
              break;
            }
            if (!myPlayer.connected) {
              // Host greeted us before knowing our new peerId -> register REJOIN so everyone sees us online
              this.transport?.sendToPeer(fromPeerId, {
                kind: 'client',
                action: { type: 'REJOIN', clientId: this.clientId },
              });
            }
            this.profile = {
              name: myPlayer.name,
              emoji: myPlayer.emoji,
              color: myPlayer.color,
            };
            this.isPendingApproval = false;
            this.hasJoinedOnce = true;
            this.clearRetryTimer();
            this.onConnectionChange('connected');
            this.onPublicStateChange(msg.state);
            break;
          }
          case 'JOIN_PENDING': {
            if (!msg.targetClientId || msg.targetClientId === this.clientId) {
              this.hostPeerId = fromPeerId;
              this.isPendingApproval = true;
              this.clearRetryTimer();
              this.onConnectionChange('connected');
              this.onJoinPending?.(msg.message);
            }
            break;
          }
          case 'ERROR_TOAST': {
            if (!msg.targetClientId || msg.targetClientId === this.clientId) {
              this.onErrorToast?.(msg.message);
            }
            break;
          }
          case 'ROOM_CLOSED': {
            this.onRoomClosed?.(msg.reason);
            this.leave().catch(() => undefined);
            break;
          }
        }
      }),
      transport.onPeerJoin((peerId) => {
        if (this.closed) return;
        sendHandshake(peerId);
      }),
      transport.onPeerLeave((peerId) => {
        if (this.closed) return;
        if (peerId === this.hostPeerId) {
          this.hostPeerId = null;
          this.onConnectionChange('reconnecting');
        }
      })
    );

    if (transport.onStatusChange && this.onTransportStatus) {
      this.unsubs.push(transport.onStatusChange(this.onTransportStatus));
    }

    // Retry handshake periodically while channels establish without hammering relays
    if (typeof window !== 'undefined') {
      let attempts = 0;
      this.retryTimer = window.setInterval(() => {
        if (this.closed || attempts >= 12) {
          this.clearRetryTimer();
          return;
        }
        attempts += 1;
        if (!this.hostPeerId) {
          sendHandshake();
        }
      }, 2500);
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private async teardownTransport(): Promise<void> {
    this.clearRetryTimer();
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    if (this.transport) {
      await this.transport.leave();
      this.transport = null;
    }
  }

  private clearWakeupWatchdog(): void {
    if (this.wakeupWatchdogTimer !== null) {
      clearTimeout(this.wakeupWatchdogTimer);
      this.wakeupWatchdogTimer = null;
    }
  }

  private handleAppWakeup(): void {
    if (this.closed || !this.hasJoinedOnce) return;
    if (!this.hostPeerId) {
      this.reconnect(false).catch(() => undefined);
      return;
    }

    const wakeupStartedAt = Date.now();
    this.sendAction({ type: 'REJOIN', clientId: this.clientId });
    this.clearWakeupWatchdog();
    this.wakeupWatchdogTimer = setTimeout(() => {
      if (this.closed) return;
      if (this.lastSyncAt < wakeupStartedAt) {
        this.reconnect(false).catch(() => undefined);
      }
    }, 5000);
  }

  private attachLifecycleListeners(): void {
    if (typeof document !== 'undefined') {
      const onVis = () => {
        if (document.visibilityState === 'hidden') {
          this.hiddenAt = Date.now();
          return;
        }
        if (document.visibilityState === 'visible') {
          const hiddenDuration =
            this.hiddenAt !== null ? Date.now() - this.hiddenAt : 0;
          this.hiddenAt = null;
          if (!this.hostPeerId || hiddenDuration >= 2500) {
            this.handleAppWakeup();
          }
        }
      };
      document.addEventListener('visibilitychange', onVis);
      this.lifecycleCleanup.push(() =>
        document.removeEventListener('visibilitychange', onVis)
      );
    }

    if (typeof window !== 'undefined') {
      const onOnline = () => {
        this.handleAppWakeup();
      };
      window.addEventListener('online', onOnline);
      this.lifecycleCleanup.push(() => {
        window.removeEventListener('online', onOnline);
      });
    }

    if (Capacitor.isNativePlatform()) {
      let removed = false;
      let handle: { remove: () => Promise<void> } | null = null;
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          this.handleAppWakeup();
        }
      }).then((listener) => {
        if (removed) {
          listener.remove().catch(() => undefined);
        } else {
          handle = listener;
        }
      });
      this.lifecycleCleanup.push(() => {
        removed = true;
        handle?.remove().catch(() => undefined);
      });
    }
  }
}
