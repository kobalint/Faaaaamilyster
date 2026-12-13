import type { WireEnvelope } from './protocol';
import type { RoomTransport } from './transport';

export function normalizeCloudflareWsUrl(raw?: string | null): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  let normalized = trimmed.replace(/\/+$/, '');
  if (/^https:\/\//i.test(normalized)) {
    normalized = `wss://${normalized.slice(8)}`;
  } else if (/^http:\/\//i.test(normalized)) {
    normalized = `ws://${normalized.slice(7)}`;
  }

  if (!/^wss?:\/\/[a-z0-9.-]+(:\d+)?(\/.*)?$/i.test(normalized)) {
    return null;
  }

  return normalized;
}

export function toHealthCheckHttpUrl(wsUrl: string): string {
  const normalized = normalizeCloudflareWsUrl(wsUrl);
  if (!normalized) return '';
  if (normalized.startsWith('wss://')) {
    return `https://${normalized.slice(6)}/health`;
  }
  if (normalized.startsWith('ws://')) {
    return `http://${normalized.slice(5)}/health`;
  }
  return '';
}

interface CloudflareServerFrame {
  type: 'welcome' | 'peer_join' | 'peer_leave' | 'relay' | 'pong';
  selfPeerId?: string;
  peers?: string[];
  peerId?: string;
  from?: string;
  envelope?: WireEnvelope;
}

export interface CloudflareTransportOptions {
  peerId?: string;
  webSocketFactory?: (url: string) => WebSocket;
  onInternalStatus?: (
    status: 'connecting' | 'connected' | 'error',
    detail: string
  ) => void;
}

const RECONNECT_DELAYS_MS = [1500, 3000, 6000, 10000];
const MAX_QUEUED_FRAMES = 20;

export function createCloudflareWsTransport(
  roomCode: string,
  baseUrl: string,
  options: CloudflareTransportOptions = {}
): RoomTransport {
  const normalizedBase = normalizeCloudflareWsUrl(baseUrl);
  const normalizedCode = roomCode.trim().toUpperCase();
  const selfPeerId =
    options.peerId ||
    `cf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const messageListeners = new Set<
    (env: WireEnvelope, fromPeerId: string) => void
  >();
  const joinListeners = new Set<(peerId: string) => void>();
  const leaveListeners = new Set<(peerId: string) => void>();
  const peers = new Set<string>();
  const outboundQueue: string[] = [];

  let socket: WebSocket | null = null;
  let closed = false;
  let reconnectAttempts = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;

  const clearTimers = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer !== null) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const enqueueOrSend = (frame: string) => {
    if (closed) return;
    if (socket && socket.readyState === 1) {
      try {
        socket.send(frame);
        return;
      } catch {
        // Fall through to queue
      }
    }
    if (outboundQueue.length >= MAX_QUEUED_FRAMES) {
      outboundQueue.shift();
    }
    outboundQueue.push(frame);
  };

  const flushQueue = () => {
    if (!socket || socket.readyState !== 1) return;
    while (outboundQueue.length > 0 && socket.readyState === 1) {
      const next = outboundQueue.shift();
      if (!next) continue;
      try {
        socket.send(next);
      } catch {
        break;
      }
    }
  };

  const connect = () => {
    if (closed) return;
    if (!normalizedBase) {
      options.onInternalStatus?.(
        'error',
        'Érvénytelen Cloudflare Worker WebSocket cím.'
      );
      return;
    }

    clearTimers();
    options.onInternalStatus?.('connecting', 'Kapcsolódás a Cloudflare szerverhez...');

    const wsUrl = `${normalizedBase}/room/${encodeURIComponent(
      normalizedCode
    )}?peerId=${encodeURIComponent(selfPeerId)}`;

    let ws: WebSocket;
    try {
      ws = options.webSocketFactory
        ? options.webSocketFactory(wsUrl)
        : new WebSocket(wsUrl);
    } catch {
      options.onInternalStatus?.(
        'error',
        'Nem sikerült megnyitni a Cloudflare WebSocket kapcsolatot.'
      );
      return;
    }

    socket = ws;

    ws.onopen = () => {
      if (closed || socket !== ws) return;
      reconnectAttempts = 0;
      options.onInternalStatus?.('connected', 'Cloudflare szerver aktív (HTTPS 443)');
      flushQueue();

      pingTimer = setInterval(() => {
        if (!closed && socket === ws && ws.readyState === 1) {
          try {
            ws.send('{"type":"ping"}');
          } catch {
            // Ignore
          }
        }
      }, 25000);
    };

    ws.onmessage = (event) => {
      if (closed || socket !== ws) return;
      let frame: CloudflareServerFrame;
      try {
        frame = JSON.parse(String(event.data)) as CloudflareServerFrame;
      } catch {
        return;
      }

      switch (frame.type) {
        case 'welcome': {
          options.onInternalStatus?.(
            'connected',
            'Cloudflare szerver aktív (HTTPS 443)'
          );
          const incomingPeers = Array.isArray(frame.peers) ? frame.peers : [];
          for (const pid of incomingPeers) {
            if (pid && pid !== selfPeerId && !peers.has(pid)) {
              peers.add(pid);
              joinListeners.forEach((cb) => cb(pid));
            }
          }
          flushQueue();
          break;
        }
        case 'peer_join': {
          if (
            frame.peerId &&
            frame.peerId !== selfPeerId &&
            !peers.has(frame.peerId)
          ) {
            peers.add(frame.peerId);
            joinListeners.forEach((cb) => cb(frame.peerId!));
          }
          break;
        }
        case 'peer_leave': {
          if (frame.peerId && peers.has(frame.peerId)) {
            peers.delete(frame.peerId);
            leaveListeners.forEach((cb) => cb(frame.peerId!));
          }
          break;
        }
        case 'relay': {
          if (frame.from && frame.envelope) {
            if (!peers.has(frame.from) && frame.from !== selfPeerId) {
              peers.add(frame.from);
            }
            messageListeners.forEach((cb) => cb(frame.envelope!, frame.from!));
          }
          break;
        }
        case 'pong':
        default:
          break;
      }
    };

    ws.onerror = () => {
      if (closed || socket !== ws) return;
      options.onInternalStatus?.(
        'error',
        'Cloudflare WebSocket kapcsolat megszakadt vagy blokkolt.'
      );
    };

    ws.onclose = () => {
      if (socket !== ws) return;
      clearTimers();
      if (closed) return;

      options.onInternalStatus?.(
        'error',
        'Cloudflare kapcsolat bontva — újracsatlakozás...'
      );
      const delay =
        RECONNECT_DELAYS_MS[
          Math.min(reconnectAttempts, RECONNECT_DELAYS_MS.length - 1)
        ];
      reconnectAttempts += 1;
      reconnectTimer = setTimeout(connect, delay);
    };
  };

  connect();

  return {
    selfPeerId,
    sendToPeer: (peerId, envelope) => {
      enqueueOrSend(JSON.stringify({ type: 'relay', to: peerId, envelope }));
    },
    broadcast: (envelope) => {
      enqueueOrSend(JSON.stringify({ type: 'relay', envelope }));
    },
    onMessage: (cb) => {
      messageListeners.add(cb);
      return () => messageListeners.delete(cb);
    },
    onPeerJoin: (cb) => {
      joinListeners.add(cb);
      // Replay already-discovered peers just like Trystero does
      peers.forEach((pid) => cb(pid));
      return () => joinListeners.delete(cb);
    },
    onPeerLeave: (cb) => {
      leaveListeners.add(cb);
      return () => leaveListeners.delete(cb);
    },
    getPeerIds: () => Array.from(peers),
    leave: async () => {
      if (closed) return;
      closed = true;
      clearTimers();
      outboundQueue.length = 0;
      messageListeners.clear();
      joinListeners.clear();
      leaveListeners.clear();
      peers.clear();
      if (socket) {
        try {
          socket.close(1000, 'Left room');
        } catch {
          // Ignore
        }
        socket = null;
      }
    },
  };
}
