import { joinRoom, selfId } from 'trystero/nostr';
import type { WireEnvelope } from './protocol';

export interface RoomTransport {
  readonly selfPeerId: string;
  sendToPeer: (peerId: string, envelope: WireEnvelope) => void;
  broadcast: (envelope: WireEnvelope) => void;
  onMessage: (cb: (envelope: WireEnvelope, fromPeerId: string) => void) => () => void;
  onPeerJoin: (cb: (peerId: string) => void) => () => void;
  onPeerLeave: (cb: (peerId: string) => void) => () => void;
  getPeerIds: () => string[];
  leave: () => Promise<void>;
}

const APP_ID = 'hu.family.faaaaamilyster.v1';

export function createTrysteroTransport(roomCode: string): RoomTransport {
  const normalizedCode = roomCode.trim().toUpperCase();
  const room = joinRoom(
    {
      appId: APP_ID,
      rtcConfig: {
        iceServers: [
          {
            urls: [
              'stun:stun.l.google.com:19302',
              'stun:stun1.l.google.com:19302',
            ],
          },
        ],
      },
    },
    `room-${normalizedCode}`
  );

  // Trystero DataPayload expects JsonValue; JSON string keeps discriminated unions clean
  const [sendRaw, receiveRaw] = room.makeAction<string>('fam-sync');

  const messageListeners = new Set<(env: WireEnvelope, fromPeerId: string) => void>();
  const joinListeners = new Set<(peerId: string) => void>();
  const leaveListeners = new Set<(peerId: string) => void>();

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
      messageListeners.clear();
      joinListeners.clear();
      leaveListeners.clear();
      await room.leave();
    },
  };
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
