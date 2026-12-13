import { getRelaySockets, joinRoom, selfId } from 'trystero/nostr';
import type { ConnectionMode } from '../services/storage';
import {
  createCloudflareWsTransport,
  normalizeCloudflareWsUrl,
} from './cloudflareTransport';
import {
  createHybridRoomTransport,
  type InternalChannelReporter,
  type TransportDiagnostics,
} from './hybridTransport';
import type { WireEnvelope } from './protocol';

export type { TransportDiagnostics };

export interface RoomTransport {
  readonly selfPeerId: string;
  sendToPeer: (peerId: string, envelope: WireEnvelope) => void;
  broadcast: (envelope: WireEnvelope) => void;
  onMessage: (
    cb: (envelope: WireEnvelope, fromPeerId: string) => void
  ) => () => void;
  onPeerJoin: (cb: (peerId: string) => void) => () => void;
  onPeerLeave: (cb: (peerId: string) => void) => () => void;
  onStatusChange?: (cb: (status: TransportDiagnostics) => void) => () => void;
  getPeerIds: () => string[];
  leave: () => Promise<void>;
}

const APP_ID = 'hu.family.faaaaamilyster.v1';

/**
 * High-uptime Nostr relays verified to accept ephemeral Trystero WebRTC signaling.
 */
export const VERIFIED_NOSTR_RELAYS = [
  'wss://relay.primal.net',
  'wss://nos.lol',
  'wss://relay.damus.io',
  'wss://relay.snort.social',
  'wss://nostr.mom',
  'wss://nostr.data.haus',
] as const;

export function buildEnhancedIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    {
      urls: [
        'stun:stun.cloudflare.com:3478',
        'stun:global.stun.twilio.com:3478',
      ],
    },
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
      ],
    },
  ];

  const turnUrl = (
    import.meta.env?.VITE_TURN_URL as string | undefined
  )?.trim();
  if (turnUrl) {
    const turnUser = (
      import.meta.env?.VITE_TURN_USERNAME as string | undefined
    )?.trim();
    const turnCred = (
      import.meta.env?.VITE_TURN_CREDENTIAL as string | undefined
    )?.trim();
    servers.push({
      urls: turnUrl,
      ...(turnUser ? { username: turnUser } : {}),
      ...(turnCred ? { credential: turnCred } : {}),
    });
  }

  return servers;
}

export const DEFAULT_CLOUDFLARE_WS_URL =
  'wss://faaaaamilyster-relay.faaaaamilyster-relay.workers.dev';

export function getConfiguredCloudflareUrl(customUrl?: string): string | null {
  const customNormalized = normalizeCloudflareWsUrl(customUrl);
  if (customNormalized) return customNormalized;
  const envUrl = import.meta.env?.VITE_CLOUDFLARE_WS_URL as string | undefined;
  return (
    normalizeCloudflareWsUrl(envUrl) ??
    normalizeCloudflareWsUrl(DEFAULT_CLOUDFLARE_WS_URL)
  );
}

export function createTrysteroTransport(
  roomCode: string,
  onInternalStatus?: InternalChannelReporter
): RoomTransport {
  const normalizedCode = roomCode.trim().toUpperCase();
  const room = joinRoom(
    {
      appId: APP_ID,
      relayUrls: [...VERIFIED_NOSTR_RELAYS],
      relayRedundancy: VERIFIED_NOSTR_RELAYS.length,
      rtcConfig: {
        iceServers: buildEnhancedIceServers(),
        iceCandidatePoolSize: 4,
      },
    },
    `room-${normalizedCode}`
  );

  // Trystero DataPayload expects JsonValue; JSON string keeps discriminated unions clean
  const [sendRaw, receiveRaw] = room.makeAction<string>('fam-sync');

  const messageListeners = new Set<
    (env: WireEnvelope, fromPeerId: string) => void
  >();
  const joinListeners = new Set<(peerId: string) => void>();
  const leaveListeners = new Set<(peerId: string) => void>();

  let closed = false;
  let healthPollCount = 0;
  let healthTimer: ReturnType<typeof setInterval> | null = null;
  let initialPollTimer: ReturnType<typeof setTimeout> | null = null;

  if (onInternalStatus) {
    onInternalStatus('connecting', 'Kapcsolódás a P2P jelzőhálózathoz...');
    const inspectRelays = () => {
      if (closed) return;
      healthPollCount += 1;
      try {
        const sockets = Object.values(getRelaySockets() || {}) as Array<
          WebSocket | undefined
        >;
        const openCount = sockets.filter((s) => s?.readyState === 1).length;
        const total = Math.max(sockets.length, VERIFIED_NOSTR_RELAYS.length);
        if (openCount > 0) {
          onInternalStatus(
            'connected',
            `Feljavított P2P aktív (${openCount}/${total} jelző szerver)`
          );
          if (healthTimer !== null && openCount >= 2) {
            clearInterval(healthTimer);
            healthTimer = null;
          }
        } else if (healthPollCount >= 6) {
          onInternalStatus(
            'error',
            'A P2P jelző szerverek nem válaszolnak ezen a hálózaton.'
          );
        }
      } catch {
        // Ignore in non-browser/test environments
      }
    };
    healthTimer = setInterval(inspectRelays, 1000);
    initialPollTimer = setTimeout(inspectRelays, 350);
  }

  receiveRaw((raw, peerId) => {
    try {
      const parsed = JSON.parse(raw) as WireEnvelope;
      messageListeners.forEach((cb) => cb(parsed, peerId));
    } catch {
      // Ignore malformed payloads
    }
  });

  room.onPeerJoin((peerId) => {
    joinListeners.forEach((cb) => cb(peerId));
  });

  room.onPeerLeave((peerId) => {
    leaveListeners.forEach((cb) => cb(peerId));
  });

  return {
    selfPeerId: selfId,
    sendToPeer: (peerId, envelope) => {
      sendRaw(JSON.stringify(envelope), peerId).catch(() => undefined);
    },
    broadcast: (envelope) => {
      sendRaw(JSON.stringify(envelope)).catch(() => undefined);
    },
    onMessage: (cb) => {
      messageListeners.add(cb);
      return () => messageListeners.delete(cb);
    },
    onPeerJoin: (cb) => {
      joinListeners.add(cb);
      return () => joinListeners.delete(cb);
    },
    onPeerLeave: (cb) => {
      leaveListeners.add(cb);
      return () => leaveListeners.delete(cb);
    },
    getPeerIds: () => Object.keys(room.getPeers()),
    leave: async () => {
      closed = true;
      if (initialPollTimer !== null) {
        clearTimeout(initialPollTimer);
        initialPollTimer = null;
      }
      if (healthTimer !== null) {
        clearInterval(healthTimer);
        healthTimer = null;
      }
      messageListeners.clear();
      joinListeners.clear();
      leaveListeners.clear();
      await room.leave();
    },
  };
}

export function createRoomTransport(
  roomCode: string,
  options: {
    role: 'host' | 'guest';
    mode: ConnectionMode;
    customCloudflareUrl?: string;
  }
): RoomTransport {
  const cfUrl = getConfiguredCloudflareUrl(options.customCloudflareUrl);
  return createHybridRoomTransport({
    role: options.role,
    mode: options.mode,
    cloudflareConfigured: Boolean(cfUrl),
    createCloudflare: cfUrl
      ? (report) =>
          createCloudflareWsTransport(roomCode, cfUrl, {
            onInternalStatus: report,
          })
      : undefined,
    createP2p: (report) => createTrysteroTransport(roomCode, report),
  });
}

interface HubNode {
  peerId: string;
  messageListeners: Set<(env: WireEnvelope, fromPeerId: string) => void>;
  joinListeners: Set<(peerId: string) => void>;
  leaveListeners: Set<(peerId: string) => void>;
}

/**
 * Deterministic in-memory P2P transport hub for Vitest integration tests.
 */
export function createInMemoryTransportHub() {
  const nodes = new Map<string, HubNode>();

  const disconnect = (peerId: string) => {
    const existing = nodes.get(peerId);
    if (!existing) return;
    nodes.delete(peerId);
    nodes.forEach((other) => {
      other.leaveListeners.forEach((cb) => cb(peerId));
    });
  };

  const connect = (peerId: string): RoomTransport => {
    const node: HubNode = {
      peerId,
      messageListeners: new Set(),
      joinListeners: new Set(),
      leaveListeners: new Set(),
    };
    const existingPeers = Array.from(nodes.keys());
    nodes.set(peerId, node);

    // Notify existing peers about the newcomer
    existingPeers.forEach((otherId) => {
      const other = nodes.get(otherId);
      other?.joinListeners.forEach((cb) => cb(peerId));
    });

    return {
      selfPeerId: peerId,
      sendToPeer: (targetPeerId, envelope) => {
        const target = nodes.get(targetPeerId);
        if (!target) return;
        const cloned = JSON.parse(JSON.stringify(envelope)) as WireEnvelope;
        target.messageListeners.forEach((cb) => cb(cloned, peerId));
      },
      broadcast: (envelope) => {
        const cloned = JSON.parse(JSON.stringify(envelope)) as WireEnvelope;
        nodes.forEach((target, targetId) => {
          if (targetId === peerId) return;
          target.messageListeners.forEach((cb) => cb(cloned, peerId));
        });
      },
      onMessage: (cb) => {
        node.messageListeners.add(cb);
        return () => node.messageListeners.delete(cb);
      },
      onPeerJoin: (cb) => {
        node.joinListeners.add(cb);
        // Trystero replays currently connected peers when registering onPeerJoin
        Array.from(nodes.keys())
          .filter((id) => id !== peerId)
          .forEach((existingId) => cb(existingId));
        return () => node.joinListeners.delete(cb);
      },
      onPeerLeave: (cb) => {
        node.leaveListeners.add(cb);
        return () => node.leaveListeners.delete(cb);
      },
      getPeerIds: () => Array.from(nodes.keys()).filter((id) => id !== peerId),
      leave: async () => {
        node.messageListeners.clear();
        node.joinListeners.clear();
        node.leaveListeners.clear();
        disconnect(peerId);
      },
    };
  };

  return { connect, disconnect };
}
