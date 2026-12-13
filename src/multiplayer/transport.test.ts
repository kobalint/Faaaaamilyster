import { describe, expect, it, vi } from 'vitest';
import {
  createCloudflareWsTransport,
  normalizeCloudflareWsUrl,
  toHealthCheckHttpUrl,
} from './cloudflareTransport';
import {
  createHybridRoomTransport,
  type TransportDiagnostics,
} from './hybridTransport';
import {
  buildEnhancedIceServers,
  createInMemoryTransportHub,
  VERIFIED_NOSTR_RELAYS,
} from './transport';

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly url: string;
  readyState = FakeWebSocket.CONNECTING;
  sentFrames: string[] = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
  }

  send(data: string): void {
    this.sentFrames.push(data);
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
  }

  simulateOpen(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  simulateServerFrame(frame: unknown): void {
    this.onmessage?.({
      data: JSON.stringify(frame),
    } as MessageEvent);
  }

  simulateError(): void {
    this.onerror?.(new Event('error'));
  }
}

describe('Cloudflare & Hybrid Multi-path Transport', () => {
  it('normalizes https/http URLs to WebSocket URLs and derives /health URL', () => {
    expect(
      normalizeCloudflareWsUrl('https://faaaaamilyster-relay.demo.workers.dev/')
    ).toBe('wss://faaaaamilyster-relay.demo.workers.dev');
    expect(
      normalizeCloudflareWsUrl('wss://faaaaamilyster-relay.demo.workers.dev///')
    ).toBe('wss://faaaaamilyster-relay.demo.workers.dev');
    expect(normalizeCloudflareWsUrl('')).toBeNull();
    expect(
      toHealthCheckHttpUrl('wss://faaaaamilyster-relay.demo.workers.dev')
    ).toBe('https://faaaaamilyster-relay.demo.workers.dev/health');
  });

  it('queues early Cloudflare messages while connecting, handles welcome/peer/relay frames, and cleans up on leave', async () => {
    let fakeSocket: FakeWebSocket | null = null;
    const statuses: string[] = [];
    const joinedPeers: string[] = [];
    const receivedFrom: string[] = [];

    const transport = createCloudflareWsTransport(
      'k7m4',
      'https://relay.example.workers.dev',
      {
        peerId: 'host-peer',
        webSocketFactory: (url) => {
          fakeSocket = new FakeWebSocket(url);
          return fakeSocket as unknown as WebSocket;
        },
        onInternalStatus: (st) => statuses.push(st),
      }
    );

    expect(fakeSocket!.url).toBe(
      'wss://relay.example.workers.dev/room/K7M4?peerId=host-peer'
    );

    transport.onPeerJoin((pid) => joinedPeers.push(pid));
    transport.onMessage((_env, from) => receivedFrom.push(from));

    // Early message before socket opens gets queued safely
    transport.broadcast({
      kind: 'client',
      action: { type: 'REJOIN', clientId: 'c1' },
    });
    expect(fakeSocket!.sentFrames).toHaveLength(0);

    fakeSocket!.simulateOpen();
    expect(statuses).toContain('connected');
    expect(fakeSocket!.sentFrames).toHaveLength(1);
    expect(JSON.parse(fakeSocket!.sentFrames[0])).toMatchObject({
      type: 'relay',
    });

    fakeSocket!.simulateServerFrame({
      type: 'welcome',
      selfPeerId: 'host-peer',
      peers: ['guest-1'],
    });
    expect(joinedPeers).toEqual(['guest-1']);

    fakeSocket!.simulateServerFrame({
      type: 'relay',
      from: 'guest-1',
      envelope: { kind: 'client', action: { type: 'REJOIN', clientId: 'c1' } },
    });
    expect(receivedFrom).toEqual(['guest-1']);

    await transport.leave();
    expect(fakeSocket!.readyState).toBe(FakeWebSocket.CLOSED);
  });

  it('hosts bridge both Cloudflare and P2P channels simultaneously in auto mode', async () => {
    const cfHub = createInMemoryTransportHub();
    const p2pHub = createInMemoryTransportHub();

    let hostDiag: TransportDiagnostics | null = null;
    const hostMessages: Array<{ clientId: string; from: string }> = [];

    const hostHybrid = createHybridRoomTransport({
      role: 'host',
      mode: 'auto',
      cloudflareConfigured: true,
      createCloudflare: (report) => {
        report('connected', 'CF ready');
        return cfHub.connect('host-cf');
      },
      createP2p: (report) => {
        report('connected', 'P2P ready');
        return p2pHub.connect('host-p2p');
      },
    });

    hostHybrid.onStatusChange?.((s) => {
      hostDiag = s;
    });
    hostHybrid.onMessage((env, from) => {
      if (env.kind === 'client' && env.action.type === 'REJOIN') {
        hostMessages.push({ clientId: env.action.clientId, from });
      }
    });

    expect(hostDiag!.activeChannel).toBe('hybrid');

    // Guest 1 on Cloudflare + Guest 2 on P2P both reach the same Host room
    const cfGuest = cfHub.connect('g-cf');
    const p2pGuest = p2pHub.connect('g-p2p');

    cfGuest.sendToPeer('host-cf', {
      kind: 'client',
      action: { type: 'REJOIN', clientId: 'guest-cf' },
    });
    p2pGuest.sendToPeer('host-p2p', {
      kind: 'client',
      action: { type: 'REJOIN', clientId: 'guest-p2p' },
    });

    expect(hostMessages).toEqual([
      { clientId: 'guest-cf', from: 'cf:g-cf' },
      { clientId: 'guest-p2p', from: 'p2p:g-p2p' },
    ]);

    // Targeted replies route back through the right transport
    const cfGuestReplies: string[] = [];
    const p2pGuestReplies: string[] = [];
    cfGuest.onMessage((env) => {
      if (env.kind === 'host' && env.message.type === 'ERROR_TOAST') {
        cfGuestReplies.push(env.message.message);
      }
    });
    p2pGuest.onMessage((env) => {
      if (env.kind === 'host' && env.message.type === 'ERROR_TOAST') {
        p2pGuestReplies.push(env.message.message);
      }
    });

    hostHybrid.sendToPeer('cf:g-cf', {
      kind: 'host',
      message: { type: 'ERROR_TOAST', message: 'Szia CF!' },
    });
    hostHybrid.sendToPeer('p2p:g-p2p', {
      kind: 'host',
      message: { type: 'ERROR_TOAST', message: 'Szia P2P!' },
    });

    expect(cfGuestReplies).toEqual(['Szia CF!']);
    expect(p2pGuestReplies).toEqual(['Szia P2P!']);

    await cfGuest.leave();
    await p2pGuest.leave();
    await hostHybrid.leave();
  });

  it('auto-fails over a Guest from unresponsive/failed Cloudflare to P2P in auto mode', async () => {
    vi.useFakeTimers();
    try {
      const cfHub = createInMemoryTransportHub();
      const p2pHub = createInMemoryTransportHub();
      let p2pStarted = false;
      let guestDiag: TransportDiagnostics | null = null;
      const guestReceived: string[] = [];

      const p2pHost = p2pHub.connect('host-p2p');

      const guestHybrid = createHybridRoomTransport({
        role: 'guest',
        mode: 'auto',
        cloudflareConfigured: true,
        guestFailoverMs: 3500,
        createCloudflare: (report) => {
          report('connecting', 'CF próbálkozás');
          return cfHub.connect('guest-cf');
        },
        createP2p: (report) => {
          p2pStarted = true;
          report('connected', 'P2P tartalék aktív');
          return p2pHub.connect('guest-p2p');
        },
      });

      guestHybrid.onStatusChange?.((s) => {
        guestDiag = s;
      });
      guestHybrid.onMessage((env) => {
        if (env.kind === 'host' && env.message.type === 'ERROR_TOAST') {
          guestReceived.push(env.message.message);
        }
      });

      // Initially P2P hasn't started while waiting on Cloudflare
      expect(p2pStarted).toBe(false);

      // Advance past 3500ms failover window -> P2P activates automatically
      vi.advanceTimersByTime(3600);
      expect(p2pStarted).toBe(true);
      expect(guestDiag!.activeChannel).toBe('p2p');

      p2pHost.broadcast({
        kind: 'host',
        message: { type: 'ERROR_TOAST', message: 'P2P tartalékon megérkezett!' },
      });
      expect(guestReceived).toEqual(['P2P tartalékon megérkezett!']);

      await guestHybrid.leave();
      await p2pHost.leave();
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses verified live Nostr relays and multi-port STUN servers for P2P fallback', () => {
    expect(VERIFIED_NOSTR_RELAYS.length).toBeGreaterThanOrEqual(6);
    expect(VERIFIED_NOSTR_RELAYS).toContain('wss://nos.lol');
    expect(VERIFIED_NOSTR_RELAYS).toContain('wss://relay.primal.net');

    const iceServers = buildEnhancedIceServers();
    const allUrls = iceServers.flatMap((s) =>
      Array.isArray(s.urls) ? s.urls : [s.urls]
    );
    expect(allUrls.some((u) => u.includes(':3478'))).toBe(true);
    expect(allUrls.some((u) => u.includes(':19302'))).toBe(true);
  });
});
