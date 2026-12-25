import { describe, expect, it } from 'vitest';
import { DEMO_TRACKS } from '../data/demoTracks';
import type { GameSettings } from '../types/game';
import { GuestSessionController } from './guestController';
import { HostSessionController } from './hostController';
import type { LobbyState, PublicGameState } from './protocol';
import { createInMemoryTransportHub } from './transport';

const BASE_SETTINGS: GameSettings = {
  targetCards: 5,
  enableTokens: true,
  startingTokens: 2,
  startAtMiddle: false,
  playlistIds: ['demo'],
  playlistNames: ['Próbacsomag'],
  isDemoMode: true,
};

function makeNoopPlayback() {
  return {
    playTrack: async () => undefined,
    togglePlay: async () => undefined,
    restartTrack: async () => undefined,
    seekDelta: async () => undefined,
    pausePlayback: async () => undefined,
  };
}

describe('Multi-phone Wi-Fi multiplayer controllers', () => {
  it('handles lobby join, host playing toggle, zero-spoiler sync, steal/pass, reveal, and mid-game rejoin', async () => {
    const hub = createInMemoryTransportHub();

    let hostLobby = null as LobbyState | null;
    let hostPublic = null as PublicGameState | null;
    let guest1Public = null as PublicGameState | null;
    let guest2Public = null as PublicGameState | null;
    let guest2Error = null as string | null;

    const host = new HostSessionController({
      roomCode: 'K7M4',
      hostClientId: 'host-1',
      hostProfile: { name: 'Anya', emoji: '🦊', color: '#FF2E93' },
      settings: BASE_SETTINGS,
      tracks: DEMO_TRACKS.slice(0, 15),
      transport: hub.connect('peer-host'),
      playbackHandlers: makeNoopPlayback(),
      onLobbyChange: (l) => {
        hostLobby = l;
      },
      onPublicStateChange: (s) => {
        hostPublic = s;
      },
    });

    const guest1 = new GuestSessionController({
      roomCode: 'K7M4',
      clientId: 'guest-1',
      profile: { name: 'Apa', emoji: '🐻', color: '#00E5FF' },
      transportFactory: () => hub.connect('peer-g1'),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        guest1Public = s;
      },
      onConnectionChange: () => undefined,
    });

    const guest2 = new GuestSessionController({
      roomCode: 'K7M4',
      clientId: 'guest-2',
      profile: { name: 'Bence', emoji: '🚀', color: '#FFB800' },
      transportFactory: () => hub.connect('peer-g2'),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        guest2Public = s;
      },
      onConnectionChange: () => undefined,
      onErrorToast: (msg) => {
        guest2Error = msg;
      },
    });

    // All 3 members should be present in host lobby
    expect(hostLobby?.members).toHaveLength(3);
    expect(hostLobby?.members.every((m) => m.connected)).toBe(true);

    // Host can toggle playing/DJ-only, then re-enable
    host.setHostPlaying(false);
    expect(hostLobby?.members.filter((m) => m.isPlaying)).toHaveLength(2);
    host.setHostPlaying(true);
    expect(hostLobby?.members.filter((m) => m.isPlaying)).toHaveLength(3);

    // Start game
    host.startGame();
    expect(hostPublic?.turnPhase).toBe('ready');
    expect(guest1Public?.players).toHaveLength(3);
    expect(guest2Public?.players).toHaveLength(3);
    // Zero-spoiler check in ready phase
    expect((guest1Public as unknown as Record<string, unknown>).deck).toBeUndefined();
    expect(guest1Public?.revealedTrack).toBeNull();

    // Unauthorized guest cannot start host/active player's turn
    guest2.sendAction({ type: 'START_TURN', clientId: 'guest-2' });
    expect(hostPublic?.turnPhase).toBe('ready');
    expect(guest2Error).toContain('Csak a soron következő');

    // Host (active player #1) starts turn
    host.dispatchLocalAction({ type: 'START_TURN', clientId: 'host-1' });
    // Flush microtask from playTrack promise
    await Promise.resolve();

    expect(hostPublic?.turnPhase).toBe('listening');
    expect(guest1Public?.turnPhase).toBe('listening');
    // Zero-spoiler check during listening: track & selectedSlotIndex must both be null!
    expect(guest1Public?.revealedTrack).toBeNull();
    expect(guest2Public?.revealedTrack).toBeNull();
    expect(guest1Public?.selectedSlotIndex).toBeNull();

    // Non-active guest cannot confirm placement
    guest1.sendAction({
      type: 'CONFIRM_PLACEMENT',
      clientId: 'guest-1',
      slotIndex: 0,
    });
    expect(hostPublic?.turnPhase).toBe('listening');

    // Active player confirms placement with artist/title guess -> enters steal phase
    host.dispatchLocalAction({
      type: 'CONFIRM_PLACEMENT',
      clientId: 'host-1',
      slotIndex: 0,
      guess: { artist: 'Queen', title: 'Bohemian Rhapsody' },
    });
    expect(hostPublic?.turnPhase).toBe('steal');
    expect(guest1Public?.selectedSlotIndex).toBe(0);
    // Still spoiler-free during steal: track AND guess text must remain hidden!
    expect(guest1Public?.revealedTrack).toBeNull();
    expect(guest1Public?.hasSubmittedGuess).toBe(true);
    expect(guest1Public?.currentGuess).toBeNull();

    // Guest 1 steals slot 1; Guest 2 tries same slot 1 (rejected), then passes
    guest1.sendAction({
      type: 'TOGGLE_STEAL',
      clientId: 'guest-1',
      slotIndex: 1,
    });
    expect(hostPublic?.stealAttempts).toEqual([
      { playerId: 'guest-1', slotIndex: 1 },
    ]);

    guest2Error = null;
    guest2.sendAction({
      type: 'TOGGLE_STEAL',
      clientId: 'guest-2',
      slotIndex: 1,
    });
    expect(guest2Error).toContain('már lefoglalta');
    expect(hostPublic?.stealAttempts).toHaveLength(1);

    guest2.sendAction({ type: 'PASS_STEAL', clientId: 'guest-2' });
    expect(hostPublic?.stealPassPlayerIds).toContain('guest-2');

    // Reveal now -> all phones receive revealed track and outcome
    host.dispatchLocalAction({ type: 'REVEAL_NOW', clientId: 'host-1' });
    expect(hostPublic?.turnPhase).toBe('reveal');
    expect(guest1Public?.turnPhase).toBe('reveal');
    expect(guest2Public?.turnPhase).toBe('reveal');
    expect(guest1Public?.revealedTrack?.year).toBeGreaterThan(1900);
    expect(guest2Public?.revealOutcome).not.toBeNull();
    // On reveal, all phones receive the active player's submitted guess!
    expect(guest1Public?.currentGuess).toEqual({
      artist: 'Queen',
      title: 'Bohemian Rhapsody',
    });
    expect(guest2Public?.currentGuess).toEqual({
      artist: 'Queen',
      title: 'Bohemian Rhapsody',
    });

    // Simulate Guest 1 disconnecting and reconnecting with a new peerId
    const savedTimelineIds = guest1Public!.players
      .find((p) => p.id === 'guest-1')!
      .timeline.map((t) => t.id);

    hub.disconnect('peer-g1');
    expect(
      hostPublic?.players.find((p) => p.id === 'guest-1')?.connected
    ).toBe(false);

    let rejoinedState = null as PublicGameState | null;
    const guest1Rejoined = new GuestSessionController({
      roomCode: 'K7M4',
      clientId: 'guest-1',
      profile: { name: 'Apa', emoji: '🐻', color: '#00E5FF' },
      transportFactory: () => hub.connect('peer-g1-new'),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        rejoinedState = s;
      },
      onConnectionChange: () => undefined,
    });
    // Explicitly send REJOIN (as GuestSessionController does on rejoin)
    guest1Rejoined.sendAction({ type: 'REJOIN', clientId: 'guest-1' });

    expect(
      rejoinedState!.players.find((p) => p.id === 'guest-1')?.connected
    ).toBe(true);
    expect(
      rejoinedState!.players
        .find((p) => p.id === 'guest-1')
        ?.timeline.map((t) => t.id)
    ).toEqual(savedTimelineIds);

    await guest1.leave();
    await guest1Rejoined.leave();
    await guest2.leave();

    // Test full Host restart from persisted snapshot + Guest automatic REJOIN
    const snapshot = host.exportSnapshot();
    await host.closeRoom();

    let restoredHostState = null as PublicGameState | null;
    const restoredHost = new HostSessionController({
      roomCode: snapshot.roomCode,
      hostClientId: snapshot.hostClientId,
      hostProfile: { name: 'Anya', emoji: '🦊', color: '#FF2E93' },
      settings: snapshot.settings,
      tracks: snapshot.tracks,
      transport: hub.connect('peer-host-restarted'),
      restoredSnapshot: snapshot,
      playbackHandlers: makeNoopPlayback(),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        restoredHostState = s;
      },
    });

    let autoRejoinedGuestState = null as PublicGameState | null;
    const guest2AutoRejoined = new GuestSessionController({
      roomCode: snapshot.roomCode,
      clientId: 'guest-2',
      profile: { name: 'Bence', emoji: '🚀', color: '#FFB800' },
      transportFactory: () => hub.connect('peer-g2-restarted'),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        autoRejoinedGuestState = s;
      },
      onConnectionChange: () => undefined,
    });

    expect(restoredHostState?.turnPhase).toBe('reveal');
    expect(
      restoredHostState?.players.find((p) => p.id === 'guest-2')?.connected
    ).toBe(true);
    expect(autoRejoinedGuestState?.currentGuess).toEqual({
      artist: 'Queen',
      title: 'Bohemian Rhapsody',
    });

    await guest2AutoRejoined.leave();
    await restoredHost.closeRoom();
  });

  it('allows up to 10 players in lobby and rejects an 11th player', async () => {
    const hub = createInMemoryTransportHub();
    let hostLobby = null as LobbyState | null;
    let eleventhError = null as string | null;

    const host = new HostSessionController({
      roomCode: 'TEN1',
      hostClientId: 'host-1',
      hostProfile: { name: 'H1', emoji: '🦊', color: '#FF2E93' },
      settings: BASE_SETTINGS,
      tracks: DEMO_TRACKS.slice(0, 20),
      transport: hub.connect('peer-host'),
      playbackHandlers: makeNoopPlayback(),
      onLobbyChange: (l) => {
        hostLobby = l;
      },
      onPublicStateChange: () => undefined,
    });

    const guests: GuestSessionController[] = [];
    for (let i = 2; i <= 10; i += 1) {
      const g = new GuestSessionController({
        roomCode: 'TEN1',
        clientId: `guest-${i}`,
        profile: { name: `P${i}`, emoji: '🎧', color: '#00E5FF' },
        transportFactory: () => hub.connect(`peer-g${i}`),
        onLobbyChange: () => undefined,
        onPublicStateChange: () => undefined,
        onConnectionChange: () => undefined,
      });
      guests.push(g);
    }

    expect(hostLobby?.members.filter((m) => m.isPlaying)).toHaveLength(10);

    const eleventh = new GuestSessionController({
      roomCode: 'TEN1',
      clientId: 'guest-11',
      profile: { name: 'P11', emoji: '🔥', color: '#FFB800' },
      transportFactory: () => hub.connect('peer-g11'),
      onLobbyChange: () => undefined,
      onPublicStateChange: () => undefined,
      onConnectionChange: () => undefined,
      onErrorToast: (msg) => {
        eleventhError = msg;
      },
    });

    expect(eleventhError).toContain('10');

    await eleventh.leave();
    for (const g of guests) await g.leave();
    await host.closeRoom();
  });

  it('supports mid-game late join with host starter-card approval and rejection', async () => {
    const hub = createInMemoryTransportHub();
    let hostPublic = null as PublicGameState | null;
    let latePendingMsg = null as string | null;
    let latePublic = null as PublicGameState | null;
    let rejectedReason = null as string | null;

    const host = new HostSessionController({
      roomCode: 'LATE',
      hostClientId: 'host-1',
      hostProfile: { name: 'Anya', emoji: '🦊', color: '#FF2E93' },
      settings: { ...BASE_SETTINGS, targetCards: 6 },
      tracks: DEMO_TRACKS.slice(0, 20),
      transport: hub.connect('peer-host'),
      playbackHandlers: makeNoopPlayback(),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        hostPublic = s;
      },
    });

    const guest1 = new GuestSessionController({
      roomCode: 'LATE',
      clientId: 'guest-1',
      profile: { name: 'Apa', emoji: '🐻', color: '#00E5FF' },
      transportFactory: () => hub.connect('peer-g1'),
      onLobbyChange: () => undefined,
      onPublicStateChange: () => undefined,
      onConnectionChange: () => undefined,
    });

    host.startGame();
    expect(hostPublic?.players).toHaveLength(2);

    // Late joiner connects mid-game -> must receive JOIN_PENDING and NOT enter game before approval
    const lateGuest = new GuestSessionController({
      roomCode: 'LATE',
      clientId: 'late-1',
      profile: { name: 'Bence', emoji: '🚀', color: '#FFB800' },
      transportFactory: () => hub.connect('peer-late'),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        latePublic = s;
      },
      onConnectionChange: () => undefined,
      onJoinPending: (msg) => {
        latePendingMsg = msg;
      },
    });

    expect(latePendingMsg).toBeTruthy();
    expect(latePublic).toBeNull();
    expect(hostPublic?.pendingJoinRequests.map((r) => r.clientId)).toEqual(['late-1']);

    // Host approves late joiner with 3 starter cards
    host.dispatchLocalAction({
      type: 'APPROVE_LATE_JOIN',
      clientId: 'host-1',
      targetClientId: 'late-1',
      starterCardCount: 3,
    });

    expect(hostPublic?.pendingJoinRequests).toHaveLength(0);
    expect(hostPublic?.players).toHaveLength(3);
    expect(latePublic?.players.find((p) => p.id === 'late-1')?.timeline).toHaveLength(3);
    expect(latePublic?.players.find((p) => p.id === 'late-1')?.tokens).toBe(2);

    // Host rejects another late joiner
    const rejectedGuest = new GuestSessionController({
      roomCode: 'LATE',
      clientId: 'late-2',
      profile: { name: 'Nem', emoji: '👻', color: '#22C55E' },
      transportFactory: () => hub.connect('peer-late-2'),
      onLobbyChange: () => undefined,
      onPublicStateChange: () => undefined,
      onConnectionChange: () => undefined,
      onRoomClosed: (reason) => {
        rejectedReason = reason;
      },
    });

    expect(hostPublic?.pendingJoinRequests.map((r) => r.clientId)).toEqual(['late-2']);
    host.dispatchLocalAction({
      type: 'REJECT_LATE_JOIN',
      clientId: 'host-1',
      targetClientId: 'late-2',
    });

    expect(hostPublic?.pendingJoinRequests).toHaveLength(0);
    expect(rejectedReason).toContain('elutasította');

    await lateGuest.leave();
    await rejectedGuest.leave();
    await guest1.leave();
    await host.closeRoom();
  });

  it('prevents accidental premature reveal immediately after CONFIRM_PLACEMENT and syncs room theme/steal preferences', async () => {
    const hub = createInMemoryTransportHub();
    let hostPublic = null as PublicGameState | null;
    let guestPublic = null as PublicGameState | null;
    let guestLobby = null as LobbyState | null;

    const host = new HostSessionController({
      roomCode: 'STEL',
      hostClientId: 'host-1',
      hostProfile: { name: 'Anya', emoji: '🦊', color: '#FF2E93' },
      settings: {
        ...BASE_SETTINGS,
        theme: 'grinch',
        allowGuestCustomTheme: false,
        stealBannerText: 'CSÓRÁS TIME!',
      },
      tracks: DEMO_TRACKS.slice(0, 15),
      transport: hub.connect('peer-host'),
      playbackHandlers: makeNoopPlayback(),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        hostPublic = s;
      },
    });

    const guest1 = new GuestSessionController({
      roomCode: 'STEL',
      clientId: 'guest-1',
      profile: { name: 'Apa', emoji: '🐻', color: '#00E5FF' },
      transportFactory: () => hub.connect('peer-g1'),
      onLobbyChange: (l) => {
        guestLobby = l;
      },
      onPublicStateChange: (s) => {
        guestPublic = s;
      },
      onConnectionChange: () => undefined,
    });

    expect(guestLobby?.settings.theme).toBe('grinch');
    expect(guestLobby?.settings.stealBannerText).toBe('CSÓRÁS TIME!');

    host.startGame();
    host.dispatchLocalAction({ type: 'START_TURN', clientId: 'host-1' });
    await Promise.resolve();
    host.dispatchLocalAction({
      type: 'CONFIRM_PLACEMENT',
      clientId: 'host-1',
      slotIndex: 0,
    });
    expect(hostPublic?.turnPhase).toBe('steal');

    // Immediate premature REVEAL_NOW (<1.8s) while guest-1 hasn't decided MUST be ignored
    host.dispatchLocalAction({ type: 'REVEAL_NOW', clientId: 'host-1' });
    expect(hostPublic?.turnPhase).toBe('steal');
    expect(guestPublic?.turnPhase).toBe('steal');

    // Live preference update propagates to active game & guests
    host.updateRoomPreferences({
      theme: 'santa',
      allowGuestCustomTheme: true,
      stealBannerText: 'MIKULÁS LOPÁS!',
    });
    expect(guestPublic?.settings.theme).toBe('santa');
    expect(guestPublic?.settings.allowGuestCustomTheme).toBe(true);
    expect(guestPublic?.settings.stealBannerText).toBe('MIKULÁS LOPÁS!');

    // Once all challengers decide (guest-1 steals or passes), immediate REVEAL_NOW works right away
    guest1.sendAction({ type: 'TOGGLE_STEAL', clientId: 'guest-1', slotIndex: 1 });
    host.dispatchLocalAction({ type: 'REVEAL_NOW', clientId: 'host-1' });
    expect(hostPublic?.turnPhase).toBe('reveal');

    // Simultaneous NEXT_TURN from active host/guest: second one with stale expectedRound is ignored
    const round1 = hostPublic!.roundNumber;
    host.dispatchLocalAction({
      type: 'NEXT_TURN',
      clientId: 'host-1',
      expectedRound: round1,
    });
    expect(hostPublic?.roundNumber).toBe(round1 + 1);
    expect(hostPublic?.turnPhase).toBe('ready');

    // Stale expectedRound from simultaneous guest tap does NOT advance/alter round 2
    guest1.sendAction({
      type: 'START_TURN',
      clientId: 'guest-1',
      expectedRound: round1,
    });
    expect(hostPublic?.roundNumber).toBe(round1 + 1);
    expect(hostPublic?.turnPhase).toBe('ready');

    // Host top-bar HOST_FORCE_SKIP_TURN advances stuck guest listening turn cleanly (guest cannot call it)
    guest1.sendAction({
      type: 'START_TURN',
      clientId: 'guest-1',
      expectedRound: round1 + 1,
    });
    await Promise.resolve();
    expect(hostPublic?.turnPhase).toBe('listening');

    // Non-host guest cannot invoke HOST_FORCE_SKIP_TURN
    guest1.sendAction({
      type: 'HOST_FORCE_SKIP_TURN',
      clientId: 'guest-1',
      expectedRound: round1 + 1,
    });
    expect(hostPublic?.turnPhase).toBe('listening');

    host.dispatchLocalAction({
      type: 'HOST_FORCE_SKIP_TURN',
      clientId: 'host-1',
      expectedRound: round1 + 1,
    });
    expect(hostPublic?.roundNumber).toBe(round1 + 2);
    expect(hostPublic?.turnPhase).toBe('ready');

    await guest1.leave();
    await host.closeRoom();
  });

  it('broadcasts live reactions, keeps music playing on reveal when configured, and runs steal timer auto-reveal cleanly', async () => {
    const hub = createInMemoryTransportHub();
    let hostPublic = null as PublicGameState | null;
    let guestReactionCount = 0;
    let pauseCalls = 0;

    const host = new HostSessionController({
      roomCode: 'LIVE',
      hostClientId: 'host-1',
      hostProfile: { name: 'Anya', emoji: '🦊', color: '#FF2E93' },
      settings: {
        ...BASE_SETTINGS,
        keepPlayingOnReveal: true,
        stealTimerSeconds: 15,
      },
      tracks: DEMO_TRACKS.slice(0, 15),
      transport: hub.connect('peer-host'),
      playbackHandlers: {
        ...makeNoopPlayback(),
        pausePlayback: async () => {
          pauseCalls += 1;
        },
      },
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        hostPublic = s;
      },
    });

    const guest1 = new GuestSessionController({
      roomCode: 'LIVE',
      clientId: 'guest-1',
      profile: { name: 'Apa', emoji: '🐻', color: '#00E5FF' },
      transportFactory: () => hub.connect('peer-g1'),
      onLobbyChange: () => undefined,
      onPublicStateChange: () => undefined,
      onConnectionChange: () => undefined,
      onReaction: () => {
        guestReactionCount += 1;
      },
    });

    host.startGame();
    host.dispatchLocalAction({ type: 'START_TURN', clientId: 'host-1' });
    await Promise.resolve();

    // Reaction broadcast + rate limit check (2nd instant send ignored, invalid emoji ignored)
    host.dispatchLocalAction({
      type: 'SEND_REACTION',
      clientId: 'host-1',
      emoji: '🔥',
    });
    host.dispatchLocalAction({
      type: 'SEND_REACTION',
      clientId: 'host-1',
      emoji: '😂',
    });
    host.dispatchLocalAction({
      type: 'SEND_REACTION',
      clientId: 'host-1',
      emoji: 'NOT_ALLOWED',
    });
    expect(guestReactionCount).toBe(1);

    // Enter steal phase -> timerRemainingMs must be populated (~15000ms)
    host.dispatchLocalAction({
      type: 'CONFIRM_PLACEMENT',
      clientId: 'host-1',
      slotIndex: 0,
    });
    expect(hostPublic?.turnPhase).toBe('steal');
    expect(hostPublic?.timerTotalMs).toBe(15000);
    expect(hostPublic?.timerRemainingMs).toBeGreaterThan(0);

    // Force reveal after challengers decide -> keepPlayingOnReveal:true should NOT pause playback yet!
    guest1.sendAction({ type: 'PASS_STEAL', clientId: 'guest-1' });
    const pauseBeforeReveal = pauseCalls;
    host.dispatchLocalAction({ type: 'REVEAL_NOW', clientId: 'host-1' });
    expect(hostPublic?.turnPhase).toBe('reveal');
    expect(pauseCalls).toBe(pauseBeforeReveal);

    // Playback toggle command works during reveal too
    host.dispatchLocalAction({
      type: 'PLAYBACK_CMD',
      clientId: 'host-1',
      command: 'toggle',
    });
    await Promise.resolve();

    // Advancing turn pauses playback
    host.dispatchLocalAction({ type: 'NEXT_TURN', clientId: 'host-1' });
    expect(hostPublic?.turnPhase).toBe('ready');
    expect(pauseCalls).toBeGreaterThan(pauseBeforeReveal);

    await guest1.leave();
    await host.closeRoom();
  });

  it('enforces everyone-guess spoiler safety, random names toggle, no Játékos default, and unique emojis', async () => {
    const hub = createInMemoryTransportHub();
    let hostLobby = null as LobbyState | null;
    let hostPublic = null as PublicGameState | null;
    let guest1Public = null as PublicGameState | null;
    let guest1Error = null as string | null;
    let guest2Error = null as string | null;

    const host = new HostSessionController({
      roomCode: 'EGRN',
      hostClientId: 'host-1',
      hostProfile: { name: 'Anya', emoji: '🦊', color: '#FF2E93' },
      settings: {
        ...BASE_SETTINGS,
        allowEveryoneGuess: true,
        everyoneGuessWinnerLimit: null,
        assignRandomNames: false,
      },
      tracks: DEMO_TRACKS.slice(0, 15),
      transport: hub.connect('peer-host'),
      playbackHandlers: makeNoopPlayback(),
      onLobbyChange: (l) => {
        hostLobby = l;
      },
      onPublicStateChange: (s) => {
        hostPublic = s;
      },
    });

    // Rejects "Játékos" when assignRandomNames is false
    const badGuest = new GuestSessionController({
      roomCode: 'EGRN',
      clientId: 'bad-1',
      profile: { name: 'Játékos', emoji: '🦊', color: '#00E5FF' },
      transportFactory: () => hub.connect('peer-bad'),
      onLobbyChange: () => undefined,
      onPublicStateChange: () => undefined,
      onConnectionChange: () => undefined,
      onErrorToast: (msg) => {
        guest1Error = msg;
      },
    });
    expect(guest1Error).toContain('Játékos');
    expect(hostLobby?.members).toHaveLength(1);
    await badGuest.leave();

    // Enable assignRandomNames: every newly joining guest automatically receives a unique random name
    host.updateRoomPreferences({ assignRandomNames: true });

    const guest1 = new GuestSessionController({
      roomCode: 'EGRN',
      clientId: 'guest-1',
      profile: { name: '', emoji: '🦊', color: '#00E5FF' }, // collides with host emoji 🦊!
      transportFactory: () => hub.connect('peer-g1'),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        guest1Public = s;
      },
      onConnectionChange: () => undefined,
      onErrorToast: (msg) => {
        guest1Error = msg;
      },
    });

    const g1Member = hostLobby?.members.find((m) => m.clientId === 'guest-1');
    expect(g1Member?.name).toBeTruthy();
    expect(g1Member?.name).not.toBe('Játékos');
    expect(g1Member?.emoji).not.toBe('🦊'); // auto-reassigned to unique free icon!

    // Guest 1 cannot switch to host's taken emoji 🦊
    guest2Error = null;
    guest1.updateProfile({ name: 'Apa', emoji: '🦊', color: '#00E5FF' });
    const g1AfterRename = hostLobby?.members.find((m) => m.clientId === 'guest-1');
    expect(g1AfterRename?.name).toBe('Apa');
    expect(g1AfterRename?.emoji).not.toBe('🦊');

    // Guest 2 joins with random name as well
    const guest2 = new GuestSessionController({
      roomCode: 'EGRN',
      clientId: 'guest-2',
      profile: { name: 'CustomIgnoralt', emoji: g1AfterRename!.emoji, color: '#FFB800' },
      transportFactory: () => hub.connect('peer-g2'),
      onLobbyChange: () => undefined,
      onPublicStateChange: () => undefined,
      onConnectionChange: () => undefined,
      onErrorToast: (msg) => {
        guest2Error = msg;
      },
    });
    const g2Member = hostLobby?.members.find((m) => m.clientId === 'guest-2');
    expect(g2Member?.name).not.toBe('CustomIgnoralt');
    expect(g2Member?.emoji).not.toBe(g1AfterRename!.emoji);
    expect(guest2Error).toBeTruthy();

    // Start game & test spoiler-free simultaneous guesses
    host.startGame();
    host.dispatchLocalAction({ type: 'START_TURN', clientId: 'host-1' });
    await Promise.resolve();

    guest1.sendAction({
      type: 'SUBMIT_PLAYER_GUESS',
      clientId: 'guest-1',
      guess: { artist: 'Titkos Előadó', title: 'Titkos Cím' },
    });

    // During listening: ID is recorded in submittedGuessPlayerIds, but guess text is HIDDEN!
    expect(hostPublic?.submittedGuessPlayerIds).toContain('guest-1');
    expect(guest1Public?.playerGuesses).toEqual({});

    host.dispatchLocalAction({
      type: 'CONFIRM_PLACEMENT',
      clientId: 'host-1',
      slotIndex: 0,
    });
    expect(hostPublic?.turnPhase).toBe('steal');
    expect(guest1Public?.playerGuesses).toEqual({});

    guest1.sendAction({ type: 'PASS_STEAL', clientId: 'guest-1' });
    guest2.sendAction({ type: 'PASS_STEAL', clientId: 'guest-2' });
    host.dispatchLocalAction({ type: 'REVEAL_NOW', clientId: 'host-1' });

    expect(hostPublic?.turnPhase).toBe('reveal');
    expect(guest1Public?.playerGuesses['guest-1']).toEqual({
      artist: 'Titkos Előadó',
      title: 'Titkos Cím',
    });

    await guest1.leave();
    await guest2.leave();
    await host.closeRoom();
  });

  it('supports KICK_PLAYER, HOST_FREE_SKIP_TRACK, HOST_RETURN_TO_LAST_REVEAL, and HOST_REPLAY_TURN_NEW_TRACK', async () => {
    const hub = createInMemoryTransportHub();
    let hostPublic = null as PublicGameState | null;
    let kickedReason = null as string | null;

    const host = new HostSessionController({
      roomCode: 'MODR',
      hostClientId: 'host-1',
      hostProfile: { name: 'Anya', emoji: '🦊', color: '#FF2E93' },
      settings: {
        ...BASE_SETTINGS,
        allowHalfTokensForPartialGuess: true,
        allowBuyCardWithTokens: false,
      },
      tracks: DEMO_TRACKS.slice(0, 20),
      transport: hub.connect('peer-host'),
      playbackHandlers: makeNoopPlayback(),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        hostPublic = s;
      },
    });

    const guest1 = new GuestSessionController({
      roomCode: 'MODR',
      clientId: 'guest-1',
      profile: { name: 'Apa', emoji: '🐻', color: '#00E5FF' },
      transportFactory: () => hub.connect('peer-g1'),
      onLobbyChange: () => undefined,
      onPublicStateChange: () => undefined,
      onConnectionChange: () => undefined,
      onRoomClosed: (reason) => {
        kickedReason = reason;
      },
    });

    const guest2 = new GuestSessionController({
      roomCode: 'MODR',
      clientId: 'guest-2',
      profile: { name: 'Bence', emoji: '🚀', color: '#FFB800' },
      transportFactory: () => hub.connect('peer-g2'),
      onLobbyChange: () => undefined,
      onPublicStateChange: () => undefined,
      onConnectionChange: () => undefined,
    });

    host.startGame();
    host.dispatchLocalAction({ type: 'START_TURN', clientId: 'host-1' });
    await Promise.resolve();

    // Free skip costs 0 tokens
    const tokensBeforeSkip = hostPublic!.players[0].tokens;
    host.dispatchLocalAction({
      type: 'HOST_FREE_SKIP_TRACK',
      clientId: 'host-1',
      expectedRound: hostPublic!.roundNumber,
    });
    await Promise.resolve();
    expect(hostPublic!.players[0].tokens).toBe(tokensBeforeSkip);

    // Finish round 1 & move to round 2
    host.dispatchLocalAction({
      type: 'CONFIRM_PLACEMENT',
      clientId: 'host-1',
      slotIndex: 0,
    });
    guest1.sendAction({ type: 'PASS_STEAL', clientId: 'guest-1' });
    guest2.sendAction({ type: 'PASS_STEAL', clientId: 'guest-2' });
    host.dispatchLocalAction({ type: 'REVEAL_NOW', clientId: 'host-1' });
    host.dispatchLocalAction({ type: 'NEXT_TURN', clientId: 'host-1' });
    expect(hostPublic?.turnPhase).toBe('ready');
    expect(hostPublic?.canReturnToLastReveal).toBe(true);

    // Return to previous reveal screen and award +0.5 token
    host.dispatchLocalAction({
      type: 'HOST_RETURN_TO_LAST_REVEAL',
      clientId: 'host-1',
    });
    expect(hostPublic?.turnPhase).toBe('reveal');
    host.dispatchLocalAction({
      type: 'TOGGLE_BONUS_TOKEN',
      clientId: 'host-1',
      targetPlayerId: 'host-1',
      bonusDelta: 0.5,
    });
    expect(hostPublic?.players[0].tokens).toBe(tokensBeforeSkip + 0.5);

    // Replay turn with brand-new track
    host.dispatchLocalAction({
      type: 'HOST_REPLAY_TURN_NEW_TRACK',
      clientId: 'host-1',
    });
    await Promise.resolve();
    expect(hostPublic?.turnPhase).toBe('listening');
    expect(hostPublic?.players[0].tokens).toBe(tokensBeforeSkip);

    // Kick guest-1 mid-game
    host.dispatchLocalAction({
      type: 'KICK_PLAYER',
      clientId: 'host-1',
      targetPlayerId: 'guest-1',
    });
    expect(hostPublic?.players.map((p) => p.id)).toEqual(['host-1', 'guest-2']);
    expect(kickedReason).toContain('eltávolított');

    await guest1.leave();
    await guest2.leave();
    await host.closeRoom();
  });

  it('supports seat takeover, keeps winning track playing on gameover, locks duplicate lobby emojis on rejoin, and lets active player edit guess during steal', async () => {
    const hub = createInMemoryTransportHub();
    let hostLobby = null as LobbyState | null;
    let hostPublic = null as PublicGameState | null;
    let pauseCalls = 0;

    const host = new HostSessionController({
      roomCode: 'TAKE',
      hostClientId: 'host-1',
      hostProfile: { name: 'Anya', emoji: '🦊', color: '#FF2E93' },
      settings: {
        ...BASE_SETTINGS,
        targetCards: 2,
        allowEveryoneGuess: true,
        everyoneGuessWinnerLimit: null,
      },
      tracks: DEMO_TRACKS.slice(0, 20),
      transport: hub.connect('peer-host'),
      playbackHandlers: {
        ...makeNoopPlayback(),
        pausePlayback: async () => {
          pauseCalls += 1;
        },
      },
      onLobbyChange: (l) => {
        hostLobby = l;
      },
      onPublicStateChange: (s) => {
        hostPublic = s;
      },
    });

    // Guest joins with colliding 🦊 -> gets reassigned, then sends duplicate JOIN_LOBBY with 🦊
    const guest1 = new GuestSessionController({
      roomCode: 'TAKE',
      clientId: 'guest-1',
      profile: { name: 'Apa', emoji: '🦊', color: '#00E5FF' },
      transportFactory: () => hub.connect('peer-g1'),
      onLobbyChange: () => undefined,
      onPublicStateChange: () => undefined,
      onConnectionChange: () => undefined,
    });
    const assignedEmoji = hostLobby?.members.find((m) => m.clientId === 'guest-1')?.emoji;
    expect(assignedEmoji).toBeTruthy();
    expect(assignedEmoji).not.toBe('🦊');

    // Duplicate JOIN_LOBBY with stale 🦊 MUST NOT overwrite assigned unique emoji
    guest1.sendAction({
      type: 'JOIN_LOBBY',
      clientId: 'guest-1',
      name: 'Apa',
      emoji: '🦊',
      color: '#00E5FF',
    });
    expect(hostLobby?.members.find((m) => m.clientId === 'guest-1')?.emoji).toBe(
      assignedEmoji
    );

    // Subsequent updateProfile (name only) also preserves assigned unique emoji because GuestController synced it
    guest1.updateProfile({ name: 'Apu' });
    expect(hostLobby?.members.find((m) => m.clientId === 'guest-1')?.emoji).toBe(
      assignedEmoji
    );

    host.startGame();
    const g1StarterCards = hostPublic!.players
      .find((p) => p.id === 'guest-1')!
      .timeline.map((t) => t.id);

    // Disconnect guest-1, new device connects as guest-new and takes over guest-1's seat
    hub.disconnect('peer-g1');
    expect(hostPublic?.players.find((p) => p.id === 'guest-1')?.connected).toBe(false);

    let takerPublic = null as PublicGameState | null;
    const taker = new GuestSessionController({
      roomCode: 'TAKE',
      clientId: 'guest-new',
      profile: { name: 'Apu új telefon', emoji: '🐺', color: '#22C55E' },
      transportFactory: () => hub.connect('peer-gnew'),
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        takerPublic = s;
      },
      onConnectionChange: () => undefined,
    });

    expect(hostPublic?.pendingJoinRequests.map((r) => r.clientId)).toEqual([
      'guest-new',
    ]);
    host.dispatchLocalAction({
      type: 'APPROVE_LATE_JOIN',
      clientId: 'host-1',
      targetClientId: 'guest-new',
      starterCardCount: 0,
      replacePlayerId: 'guest-1',
    });

    expect(hostPublic?.players.map((p) => p.id)).toEqual(['host-1', 'guest-new']);
    expect(takerPublic?.players.find((p) => p.id === 'guest-new')?.timeline.map((t) => t.id)).toEqual(
      g1StarterCards
    );
    expect(hostPublic?.players.find((p) => p.id === 'guest-new')?.connected).toBe(true);

    // Active player edits guess DURING steal phase in unlimited mode
    host.dispatchLocalAction({ type: 'START_TURN', clientId: 'host-1' });
    await Promise.resolve();
    host.dispatchLocalAction({
      type: 'CONFIRM_PLACEMENT',
      clientId: 'host-1',
      slotIndex: 0,
      guess: { artist: 'Initial', title: 'Guess' },
    });
    expect(hostPublic?.turnPhase).toBe('steal');

    host.dispatchLocalAction({
      type: 'SUBMIT_PLAYER_GUESS',
      clientId: 'host-1',
      guess: { artist: 'Updated Artist', title: 'Updated Title' },
    });
    taker.sendAction({ type: 'PASS_STEAL', clientId: 'guest-new' });
    host.dispatchLocalAction({ type: 'REVEAL_NOW', clientId: 'host-1' });
    expect(hostPublic?.currentGuess).toEqual({
      artist: 'Updated Artist',
      title: 'Updated Title',
    });

    // Force a gameover via NEXT_TURN and confirm pausePlayback is NOT called!
    const snapshot = host.exportSnapshot();
    snapshot.gameState!.players[0].timeline = [
      ...snapshot.gameState!.players[0].timeline,
      DEMO_TRACKS[19],
    ];
    await host.closeRoom();

    let winPublic = null as PublicGameState | null;
    const winHost = new HostSessionController({
      roomCode: 'WIN1',
      hostClientId: 'host-1',
      hostProfile: { name: 'Anya', emoji: '🦊', color: '#FF2E93' },
      settings: snapshot.settings,
      tracks: snapshot.tracks,
      transport: hub.connect('peer-host-win'),
      restoredSnapshot: snapshot,
      playbackHandlers: {
        ...makeNoopPlayback(),
        pausePlayback: async () => {
          pauseCalls += 1;
        },
      },
      onLobbyChange: () => undefined,
      onPublicStateChange: (s) => {
        winPublic = s;
      },
    });
    pauseCalls = 0;
    winHost.dispatchLocalAction({ type: 'NEXT_TURN', clientId: 'host-1' });
    await Promise.resolve();
    expect(winPublic?.turnPhase).toBe('gameover');
    expect(pauseCalls).toBe(0);

    await guest1.leave();
    await taker.leave();
    await winHost.closeRoom();
  });
});
