import type { ConnectionMode } from '../services/storage';
import type { WireEnvelope } from './protocol';
import type { RoomTransport } from './transport';

export type ActiveTransportChannel =
  | 'cloudflare'
  | 'p2p'
  | 'hybrid'
  | 'connecting'
  | 'offline';

export type ChannelState = 'disabled' | 'connecting' | 'connected' | 'error';

export interface TransportDiagnostics {
  mode: ConnectionMode;
  activeChannel: ActiveTransportChannel;
  cloudflareStatus: ChannelState;
  p2pStatus: ChannelState;
  peerCount: number;
  cloudflareConfigured: boolean;
  detail: string;
}

export type InternalChannelReporter = (
  status: 'connecting' | 'connected' | 'error',
  detail: string
) => void;

export interface HybridTransportOptions {
  role: 'host' | 'guest';
  mode: ConnectionMode;
  cloudflareConfigured: boolean;
  createCloudflare?: (report: InternalChannelReporter) => RoomTransport;
  createP2p: (report: InternalChannelReporter) => RoomTransport;
  guestFailoverMs?: number;
}

const DEFAULT_GUEST_FAILOVER_MS = 3500;
const GUEST_RUNTIME_DROP_FAILOVER_MS = 4000;

export function createHybridRoomTransport(
  options: HybridTransportOptions
): RoomTransport {
  const {
    role,
    mode,
    cloudflareConfigured,
    createCloudflare,
    createP2p,
    guestFailoverMs = DEFAULT_GUEST_FAILOVER_MS,
  } = options;

  const selfPeerId = `hyb-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const messageListeners = new Set<
    (env: WireEnvelope, fromPeerId: string) => void
  >();
  const joinListeners = new Set<(peerId: string) => void>();
  const leaveListeners = new Set<(peerId: string) => void>();
  const statusListeners = new Set<(status: TransportDiagnostics) => void>();

  let cfTransport: RoomTransport | null = null;
  let p2pTransport: RoomTransport | null = null;
  const cfUnsub: Array<() => void> = [];
  const p2pUnsub: Array<() => void> = [];

  const cfPeers = new Set<string>();
  const p2pPeers = new Set<string>();

  let cfState: ChannelState = 'disabled';
  let p2pState: ChannelState = 'disabled';
  let cfDetail = '';
  let p2pDetail = '';
  let receivedOnCf = false;
  let receivedOnP2p = false;
  let closed = false;

  let guestFailoverTimer: ReturnType<typeof setTimeout> | null = null;
  let runtimeDropTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimers = () => {
    if (guestFailoverTimer !== null) {
      clearTimeout(guestFailoverTimer);
      guestFailoverTimer = null;
    }
    if (runtimeDropTimer !== null) {
      clearTimeout(runtimeDropTimer);
      runtimeDropTimer = null;
    }
  };

  const computeDiagnostics = (): TransportDiagnostics => {
    const peerCount = cfPeers.size + p2pPeers.size;
    let activeChannel: ActiveTransportChannel = 'connecting';
    let detail = cfDetail || p2pDetail || 'Kapcsolódás...';

    const cfUp = cfState === 'connected';
    const p2pUp = p2pState === 'connected';

    if (cfUp && p2pUp) {
      activeChannel = 'hybrid';
      detail = 'Cloudflare + P2P aktív';
    } else if (cfUp) {
      activeChannel = 'cloudflare';
      detail = cfDetail || 'Cloudflare szerver aktív';
    } else if (p2pUp) {
      activeChannel = 'p2p';
      detail = p2pDetail || 'Feljavított P2P aktív';
    } else if (
      (cfState === 'error' || cfState === 'disabled') &&
      (p2pState === 'error' || p2pState === 'disabled')
    ) {
      activeChannel = 'offline';
    } else {
      activeChannel = 'connecting';
    }

    return {
      mode,
      activeChannel,
      cloudflareStatus: cfState,
      p2pStatus: p2pState,
      peerCount,
      cloudflareConfigured,
      detail,
    };
  };

  const emitStatus = () => {
    if (closed) return;
    const snapshot = computeDiagnostics();
    statusListeners.forEach((cb) => cb(snapshot));
  };

  const attachCloudflare = () => {
    if (closed || cfTransport || !createCloudflare) return;
    cfState = 'connecting';
    cfDetail = 'Kapcsolódás a Cloudflare szerverhez...';
    emitStatus();

    const transport = createCloudflare((status, detail) => {
      if (closed) return;
      cfState = status;
      cfDetail = detail;

      if (status === 'error' && role === 'guest' && mode === 'auto') {
        if (!receivedOnCf) {
          if (guestFailoverTimer !== null) {
            clearTimeout(guestFailoverTimer);
            guestFailoverTimer = null;
          }
          attachP2p('Cloudflare nem elérhető — P2P tartalék indítása...');
        } else if (!p2pTransport && runtimeDropTimer === null) {
          runtimeDropTimer = setTimeout(() => {
            runtimeDropTimer = null;
            if (!closed && cfState === 'error') {
              attachP2p('Cloudflare megszakadt — P2P tartalék indítása...');
            }
          }, GUEST_RUNTIME_DROP_FAILOVER_MS);
        }
      } else if (status === 'connected' && runtimeDropTimer !== null) {
        clearTimeout(runtimeDropTimer);
        runtimeDropTimer = null;
      }

      emitStatus();
    });

    cfTransport = transport;

    cfUnsub.push(
      transport.onMessage((env, fromPeerId) => {
        if (closed) return;
        const wrappedId = `cf:${fromPeerId}`;
        cfPeers.add(wrappedId);
        cfState = 'connected';
        if (env.kind === 'host') {
          receivedOnCf = true;
          if (guestFailoverTimer !== null) {
            clearTimeout(guestFailoverTimer);
            guestFailoverTimer = null;
          }
          if (runtimeDropTimer !== null) {
            clearTimeout(runtimeDropTimer);
            runtimeDropTimer = null;
          }
        }
        emitStatus();
        messageListeners.forEach((cb) => cb(env, wrappedId));
      }),
      transport.onPeerJoin((peerId) => {
        if (closed) return;
        const wrappedId = `cf:${peerId}`;
        if (!cfPeers.has(wrappedId)) {
          cfPeers.add(wrappedId);
          emitStatus();
          joinListeners.forEach((cb) => cb(wrappedId));
        }
      }),
      transport.onPeerLeave((peerId) => {
        if (closed) return;
        const wrappedId = `cf:${peerId}`;
        if (cfPeers.delete(wrappedId)) {
          emitStatus();
          leaveListeners.forEach((cb) => cb(wrappedId));
        }
      })
    );
  };

  const attachP2p = (initialDetail?: string) => {
    if (closed || p2pTransport) return;
    p2pState = 'connecting';
    p2pDetail = initialDetail || 'Feljavított P2P indítása...';
    emitStatus();

    const transport = createP2p((status, detail) => {
      if (closed) return;
      p2pState = status;
      p2pDetail = detail;
      emitStatus();
    });

    p2pTransport = transport;

    p2pUnsub.push(
      transport.onMessage((env, fromPeerId) => {
        if (closed) return;
        const wrappedId = `p2p:${fromPeerId}`;
        p2pPeers.add(wrappedId);
        p2pState = 'connected';
        if (env.kind === 'host') {
          receivedOnP2p = true;
        }
        // In auto guest mode, ignore late host duplicates if Cloudflare already established and healthy
        if (
          mode === 'auto' &&
          role === 'guest' &&
          receivedOnCf &&
          cfState === 'connected' &&
          env.kind === 'host' &&
          receivedOnP2p
        ) {
          // Still forward LOBBY_SYNC/GAME_SYNC idempotently ONLY if not stale, or keep active cf channel primary:
          return;
        }
        emitStatus();
        messageListeners.forEach((cb) => cb(env, wrappedId));
      }),
      transport.onPeerJoin((peerId) => {
        if (closed) return;
        const wrappedId = `p2p:${peerId}`;
        p2pState = 'connected';
        if (!p2pPeers.has(wrappedId)) {
          p2pPeers.add(wrappedId);
          emitStatus();
          joinListeners.forEach((cb) => cb(wrappedId));
        }
      }),
      transport.onPeerLeave((peerId) => {
        if (closed) return;
        const wrappedId = `p2p:${peerId}`;
        if (p2pPeers.delete(wrappedId)) {
          emitStatus();
          leaveListeners.forEach((cb) => cb(wrappedId));
        }
      })
    );
  };

  // Start transport(s) according to selected ConnectionMode
  if (mode === 'p2p') {
    attachP2p('Csak helyi P2P mód aktív');
  } else if (mode === 'cloudflare') {
    if (!cloudflareConfigured || !createCloudflare) {
      cfState = 'error';
      cfDetail =
        'Nincs beállítva Cloudflare szerver cím — válts Automatikus vagy Helyi P2P módra!';
      emitStatus();
    } else {
      attachCloudflare();
    }
  } else {
    // 'auto' mode
    if (!cloudflareConfigured || !createCloudflare) {
      attachP2p('Feljavított P2P aktív (Cloudflare szerver nincs megadva)');
    } else if (role === 'host') {
      // Host bridges BOTH Cloudflare + P2P simultaneously so every guest reaches the room
      attachCloudflare();
      attachP2p('Cloudflare + P2P párhuzamos híd');
    } else {
      // Guest tries Cloudflare first; fails over automatically to P2P if host doesn't answer quickly
      attachCloudflare();
      guestFailoverTimer = setTimeout(() => {
        guestFailoverTimer = null;
        if (!closed && !receivedOnCf && !p2pTransport) {
          attachP2p('Cloudflare lassú/nem válaszol — P2P tartalék aktív...');
        }
      }, guestFailoverMs);
    }
  }

  return {
    selfPeerId,
    sendToPeer: (peerId, envelope) => {
      if (closed) return;
      if (peerId.startsWith('cf:')) {
        cfTransport?.sendToPeer(peerId.slice(3), envelope);
        return;
      }
      if (peerId.startsWith('p2p:')) {
        p2pTransport?.sendToPeer(peerId.slice(4), envelope);
        return;
      }
      cfTransport?.sendToPeer(peerId, envelope);
      p2pTransport?.sendToPeer(peerId, envelope);
    },
    broadcast: (envelope) => {
      if (closed) return;
      cfTransport?.broadcast(envelope);
      p2pTransport?.broadcast(envelope);
    },
    onMessage: (cb) => {
      messageListeners.add(cb);
      return () => messageListeners.delete(cb);
    },
    onPeerJoin: (cb) => {
      joinListeners.add(cb);
      cfPeers.forEach((pid) => cb(pid));
      p2pPeers.forEach((pid) => cb(pid));
      return () => joinListeners.delete(cb);
    },
    onPeerLeave: (cb) => {
      leaveListeners.add(cb);
      return () => leaveListeners.delete(cb);
    },
    onStatusChange: (cb) => {
      statusListeners.add(cb);
      cb(computeDiagnostics());
      return () => statusListeners.delete(cb);
    },
    getPeerIds: () => [...Array.from(cfPeers), ...Array.from(p2pPeers)],
    leave: async () => {
      if (closed) return;
      closed = true;
      clearTimers();
      cfUnsub.forEach((fn) => fn());
      p2pUnsub.forEach((fn) => fn());
      cfUnsub.length = 0;
      p2pUnsub.length = 0;
      messageListeners.clear();
      joinListeners.clear();
      leaveListeners.clear();
      statusListeners.clear();
      cfPeers.clear();
      p2pPeers.clear();
      await Promise.allSettled([
        cfTransport?.leave() ?? Promise.resolve(),
        p2pTransport?.leave() ?? Promise.resolve(),
      ]);
      cfTransport = null;
      p2pTransport = null;
    },
  };
}
