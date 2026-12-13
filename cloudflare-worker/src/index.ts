import { DurableObject } from 'cloudflare:workers';

export interface Env {
  GAME_ROOMS: DurableObjectNamespace<GameRoom>;
}

interface SocketAttachment {
  peerId: string;
}

const MAX_MESSAGE_BYTES = 131072;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

export class GameRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keepalive frames are handled automatically by Cloudflare while hibernating (0ms compute duration)
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}')
    );
  }

  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return jsonResponse(
        { error: 'WebSocket Upgrade header required.' },
        426
      );
    }

    const url = new URL(request.url);
    const rawPeerId = (url.searchParams.get('peerId') || '').trim();
    const peerId =
      rawPeerId.length >= 2 && rawPeerId.length <= 64
        ? rawPeerId
        : `p-${crypto.randomUUID().slice(0, 12)}`;

    const existingSockets = this.ctx.getWebSockets();
    const existingPeerIds = Array.from(
      new Set(
        existingSockets
          .map((sock) => {
            const att = sock.deserializeAttachment() as SocketAttachment | null;
            return att?.peerId;
          })
          .filter((id): id is string => Boolean(id) && id !== peerId)
      )
    );

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server, [peerId]);
    server.serializeAttachment({ peerId } satisfies SocketAttachment);

    server.send(
      JSON.stringify({
        type: 'welcome',
        selfPeerId: peerId,
        peers: existingPeerIds,
      })
    );

    const joinPayload = JSON.stringify({
      type: 'peer_join',
      peerId,
    });
    for (const sock of existingSockets) {
      const att = sock.deserializeAttachment() as SocketAttachment | null;
      if (att?.peerId === peerId) continue;
      try {
        sock.send(joinPayload);
      } catch {
        // Ignore stale closing socket
      }
    }

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    let raw: string;
    if (typeof message === 'string') {
      if (message.length > MAX_MESSAGE_BYTES) return;
      raw = message;
    } else {
      if (message.byteLength > MAX_MESSAGE_BYTES) return;
      raw = new TextDecoder().decode(message);
    }

    let parsed: { type?: string; to?: string; envelope?: unknown };
    try {
      parsed = JSON.parse(raw) as {
        type?: string;
        to?: string;
        envelope?: unknown;
      };
    } catch {
      return;
    }

    if (parsed.type === 'ping') {
      try {
        ws.send('{"type":"pong"}');
      } catch {
        // Ignore
      }
      return;
    }

    if (parsed.type !== 'relay' || parsed.envelope === undefined) {
      return;
    }

    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    const senderPeerId = attachment?.peerId;
    if (!senderPeerId) return;

    const outbound = JSON.stringify({
      type: 'relay',
      from: senderPeerId,
      envelope: parsed.envelope,
    });

    if (typeof parsed.to === 'string' && parsed.to.length > 0) {
      for (const targetSock of this.ctx.getWebSockets(parsed.to)) {
        try {
          targetSock.send(outbound);
        } catch {
          // Ignore closed socket
        }
      }
      return;
    }

    for (const sock of this.ctx.getWebSockets()) {
      if (sock === ws) continue;
      try {
        sock.send(outbound);
      } catch {
        // Ignore closed socket
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  private handleDisconnect(ws: WebSocket): void {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    const peerId = attachment?.peerId;
    try {
      ws.close(1000, 'Closed');
    } catch {
      // Ignore already-closed socket
    }
    if (!peerId) return;

    const remainingWithSameId = this.ctx
      .getWebSockets(peerId)
      .filter((sock) => sock !== ws);
    if (remainingWithSameId.length > 0) return;

    const leavePayload = JSON.stringify({
      type: 'peer_leave',
      peerId,
    });
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === ws) continue;
      try {
        sock.send(leavePayload);
      } catch {
        // Ignore
      }
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return jsonResponse({
        ok: true,
        service: 'faaaaamilyster-relay',
      });
    }

    const match = url.pathname.match(/^\/room\/([A-Za-z0-9]{4,8})$/);
    if (match) {
      const roomCode = match[1].toUpperCase();
      const id = env.GAME_ROOMS.idFromName(roomCode);
      const stub = env.GAME_ROOMS.get(id);
      return stub.fetch(request);
    }

    return jsonResponse(
      { error: 'Not found. Use GET /health or WebSocket /room/:roomCode' },
      404
    );
  },
};
