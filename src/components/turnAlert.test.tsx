import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PublicGameState } from '../multiplayer/protocol';
import type { GameState, Track } from '../types/game';
import { ConnectionModePicker } from './ConnectionModePicker';
import { DevicePicker } from './DevicePicker';
import { EmojiPickerModal } from './EmojiPickerModal';
import { GameScreen } from './GameScreen';
import { MatchAwardsPanel } from './MatchAwardsPanel';
import { MultiplayerGameScreen } from './MultiplayerGameScreen';
import { MultiplayerLobbyScreen } from './MultiplayerLobbyScreen';
import { RevealCard } from './RevealCard';
import { ScoreboardModal } from './ScoreboardModal';
import { SettingsModal } from './SettingsModal';
import { StartingTokensPicker } from './StartingTokensPicker';
import { TargetCardsPicker } from './TargetCardsPicker';
import { Timeline } from './Timeline';
import { VinylPlayer } from './VinylPlayer';

function makeTrack(id: string, year: number): Track {
  return {
    id,
    uri: `spotify:track:${id}`,
    title: `Song ${id}`,
    artists: `Artist ${id}`,
    albumName: `Album ${id}`,
    releaseDate: String(year),
    year,
    originalYear: year,
    durationMs: 180000,
    isDemo: true,
  };
}

function makePublicState(overrides: Partial<PublicGameState> = {}): PublicGameState {
  return {
    id: 'mp-1',
    roomCode: 'T3ST',
    hostClientId: 'p1',
    settings: {
      targetCards: 10,
      enableTokens: true,
      startingTokens: 2,
      startAtMiddle: false,
      playlistIds: ['pl1'],
      playlistNames: ['Teszt'],
      isDemoMode: false,
    },
    players: [
      {
        id: 'p1',
        name: 'Anya',
        color: '#FF2E93',
        emoji: '🦊',
        timeline: [makeTrack('t1', 1990)],
        tokens: 2,
        connected: true,
      },
      {
        id: 'p2',
        name: 'Apa',
        color: '#00E5FF',
        emoji: '🐻',
        timeline: [makeTrack('t2', 2001)],
        tokens: 2,
        connected: true,
      },
    ],
    currentPlayerIndex: 0,
    deckCount: 10,
    discardCount: 0,
    turnPhase: 'ready',
    selectedSlotIndex: null,
    hasSubmittedGuess: false,
    currentGuess: null,
    submittedGuessPlayerIds: [],
    playerGuesses: {},
    stealAttempts: [],
    stealPassPlayerIds: [],
    revealedTrack: null,
    revealOutcome: null,
    winnerId: null,
    roundNumber: 1,
    roundHistory: [],
    timerRemainingMs: null,
    timerTotalMs: null,
    canReturnToLastReveal: false,
    canReplayTurn: false,
    playback: { isPlaying: false, isLoading: false, error: null },
    pendingJoinRequests: [],
    ...overrides,
  };
}

describe('Active turn visual alert rendering', () => {
  it('renders flash, neon loop border, marquee ribbon, and pulsing CTA only on the active player ready screen', () => {
    const myTurnHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        publicState={makePublicState({ turnPhase: 'ready', currentPlayerIndex: 0 })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );

    expect(myTurnHtml).toContain('animate-turn-screen-flash');
    expect(myTurnHtml).toContain('animate-turn-border-loop');
    expect(myTurnHtml).toContain('animate-turn-marquee');
    expect(myTurnHtml).toContain('animate-turn-avatar-hop');
    expect(myTurnHtml).toContain('animate-turn-cta-pulse');
    expect(myTurnHtml).toContain('TE JÖSSZ! 🎵');
    expect(myTurnHtml).toContain('pointer-events-none');

    // Other phone waiting calmly: zero flash/loop/marquee
    const waitingHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={false}
        myClientId="p2"
        publicState={makePublicState({ turnPhase: 'ready', currentPlayerIndex: 0 })}
        connectionStatus="connected"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );

    expect(waitingHtml).not.toContain('animate-turn-screen-flash');
    expect(waitingHtml).not.toContain('animate-turn-border-loop');
    expect(waitingHtml).not.toContain('animate-turn-marquee');
    expect(waitingHtml).not.toContain('animate-turn-cta-pulse');
    expect(waitingHtml).toContain('Anya következik');
  });

  it('stops intense flash/border loop once playback starts in listening phase', () => {
    const listeningHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        publicState={makePublicState({ turnPhase: 'listening', currentPlayerIndex: 0 })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );

    expect(listeningHtml).not.toContain('animate-turn-screen-flash');
    expect(listeningHtml).not.toContain('animate-turn-border-loop');
    expect(listeningHtml).not.toContain('animate-turn-marquee');
    expect(listeningHtml).toContain('Te következel — válassz helyet az idővonalon!');
  });

  it('renders single-phone side slide-in screen transition in GameScreen ready phase', () => {
    const singleState: GameState = {
      id: 'g1',
      settings: {
        targetCards: 10,
        enableTokens: true,
        startingTokens: 2,
        startAtMiddle: false,
        playlistIds: ['pl1'],
        playlistNames: ['Teszt'],
        isDemoMode: true,
      },
      players: [
        { id: 'p1', name: 'Anya', color: '#FF2E93', emoji: '🦊', timeline: [makeTrack('t1', 1990)], tokens: 2 },
        { id: 'p2', name: 'Apa', color: '#00E5FF', emoji: '🐻', timeline: [makeTrack('t2', 2001)], tokens: 2 },
      ],
      currentPlayerIndex: 1,
      deck: [makeTrack('t3', 1985)],
      discardPile: [],
      currentTrack: null,
      selectedSlotIndex: null,
      currentGuess: null,
      stealAttempts: [],
      revealOutcome: null,
      turnPhase: 'ready',
      winnerId: null,
      roundNumber: 2,
    };

    const singleHtml = renderToStaticMarkup(
      <GameScreen
        gameState={singleState}
        onChangeState={() => undefined}
        onExitToHome={() => undefined}
        onPlayAgainSameSetup={() => undefined}
      />
    );

    expect(singleHtml).toContain('animate-turn-screen-slide-in');
    expect(singleHtml).toContain('Következő játékos • Add át a telefont!');
    expect(singleHtml).toContain('Apa következik!');
    expect(singleHtml).toContain('animate-turn-cta-pulse');
  });

  it('renders custom steal pop-in banner text & theme emojis and locks early reveal initially in steal phase', () => {
    const grinchStealHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        effectiveTheme="grinch"
        publicState={makePublicState({
          turnPhase: 'steal',
          currentPlayerIndex: 0,
          selectedSlotIndex: 0,
          settings: {
            targetCards: 10,
            enableTokens: true,
            startingTokens: 2,
            startAtMiddle: false,
            playlistIds: ['pl1'],
            playlistNames: ['Teszt'],
            isDemoMode: false,
            stealBannerText: 'CSÓRÁS TIME!',
          },
        })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );

    expect(grinchStealHtml).toContain('animate-steal-pop-in');
    expect(grinchStealHtml).toContain('CSÓRÁS TIME!');
    expect(grinchStealHtml).toContain('💚😈🎄');
    expect(grinchStealHtml).toContain('disabled=""');
    expect(grinchStealHtml).toContain('Lopási kör nyitva');

    const santaStealHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={false}
        myClientId="p2"
        effectiveTheme="santa"
        publicState={makePublicState({
          turnPhase: 'steal',
          currentPlayerIndex: 0,
          selectedSlotIndex: 0,
          settings: {
            targetCards: 10,
            enableTokens: true,
            startingTokens: 2,
            startAtMiddle: false,
            playlistIds: ['pl1'],
            playlistNames: ['Teszt'],
            isDemoMode: false,
          },
        })}
        connectionStatus="connected"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );

    expect(santaStealHtml).toContain('LOPÁS IDŐ!');
    expect(santaStealHtml).toContain('🎅🎁❄️');
  });

  it('gives Host a dedicated top skip bar on a Guest turn and removes bottom phase-advance CTAs', () => {
    const guestReadyHostHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        publicState={makePublicState({
          turnPhase: 'ready',
          currentPlayerIndex: 1, // p2's turn, p1 is Host
        })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );

    expect(guestReadyHostHtml).toContain('Házigazda • 🐻 Apa köre');
    expect(guestReadyHostHtml).toContain('Indítás');
    expect(guestReadyHostHtml).toContain('Várakozás, hogy Apa elindítsa a dalt...');
    expect(guestReadyHostHtml).not.toContain('Dal indítása (Apa helyett)');
    expect(guestReadyHostHtml).not.toContain('Dal indítása 🎵');

    const guestRevealHostHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        publicState={makePublicState({
          turnPhase: 'reveal',
          currentPlayerIndex: 1,
          selectedSlotIndex: 0,
          revealedTrack: makeTrack('rv1', 1995),
          revealOutcome: {
            activePlayerCorrect: true,
            stealerPlayerId: null,
            insertedTrack: makeTrack('rv1', 1995),
            bonusTokenAwarded: false,
          },
        })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );

    expect(guestRevealHostHtml).toContain('Házigazda • 🐻 Apa köre');
    expect(guestRevealHostHtml).toContain('Tovább');
    expect(guestRevealHostHtml).toContain('Várakozás, hogy Apa tovább lépjen...');
    expect(guestRevealHostHtml).not.toContain('Következő kör');
  });

  it('renders TargetCardsPicker presets beside custom pencil button below 12', () => {
    const presetHtml = renderToStaticMarkup(
      <TargetCardsPicker value={10} onChange={() => undefined} variant="lobby" />
    );
    expect(presetHtml).toContain('7 kártya');
    expect(presetHtml).toContain('10 kártya');
    expect(presetHtml).toContain('12 kártya');
    expect(presetHtml).toContain('Egyedi cél kártyaszám');

    const customHtml = renderToStaticMarkup(
      <TargetCardsPicker value={5} onChange={() => undefined} variant="setup" />
    );
    expect(customHtml).toContain('7 (Gyors)');
    expect(customHtml).toContain('12 (Hosszú)');
    expect(customHtml).toContain('Egyedi cél kártyaszám');
    expect(customHtml).toContain('<span>5</span>');
    expect(customHtml).toContain('border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]');
  });

  it('renders RevealCard Play/Pause control, ReactionPickerBar, and MatchAwardsPanel on gameover', () => {
    const revealCardHtml = renderToStaticMarkup(
      <RevealCard
        track={makeTrack('rc1', 1998)}
        isPlaying={true}
        onTogglePlay={() => undefined}
      />
    );
    expect(revealCardHtml).toContain('Szünet');
    expect(revealCardHtml).toContain('reveal-card-surface');

    const awardsHtml = renderToStaticMarkup(
      <MatchAwardsPanel
        players={[
          { id: 'p1', name: 'Anya', color: '#FF2E93', emoji: '🦊', timeline: [makeTrack('a', 1990)], tokens: 2 },
          { id: 'p2', name: 'Apa', color: '#00E5FF', emoji: '🐻', timeline: [makeTrack('b', 2000)], tokens: 2 },
        ]}
        roundHistory={[
          {
            roundNumber: 1,
            activePlayerId: 'p1',
            trackId: 't1',
            activePlayerCorrect: false,
            stealerPlayerId: 'p2',
            attemptedStealerIds: ['p2'],
            bonusTokenAwarded: false,
            artistTitleMatched: false,
          },
        ]}
      />
    );
    expect(awardsHtml).toContain('Különdíjak');
    expect(awardsHtml).toContain('Mestertolvaj');
    expect(awardsHtml).toContain('Elsőszámú Áldozat');

    const mpScreenWithReactionsHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        publicState={makePublicState({
          turnPhase: 'reveal',
          revealedTrack: makeTrack('rv2', 1999),
          revealOutcome: {
            activePlayerCorrect: true,
            stealerPlayerId: null,
            insertedTrack: makeTrack('rv2', 1999),
            bonusTokenAwarded: true,
            autoGuessResult: {
              artistMatched: true,
              titleMatched: true,
              bothMatched: true,
            },
          },
          currentGuess: { artist: 'Artist rv2', title: 'Song rv2' },
        })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );
    expect(mpScreenWithReactionsHtml).toContain('Reakció');
    expect(mpScreenWithReactionsHtml).toContain('Telitalálat!');
  });

  it('renders ConnectionModePicker on Guest join screen and Host lobby with Auto, Cloudflare, and P2P modes', () => {
    const pickerHtml = renderToStaticMarkup(
      <ConnectionModePicker
        mode="auto"
        cloudflareConfigured={true}
        onChange={() => undefined}
      />
    );
    expect(pickerHtml).toContain('Kapcsolat módja');
    expect(pickerHtml).toContain('Auto');
    expect(pickerHtml).toContain('Cloudflare');
    expect(pickerHtml).toContain('Helyi P2P');

    const guestJoinHtml = renderToStaticMarkup(
      <MultiplayerLobbyScreen
        role="guest"
        initialRoomCode="ABCD"
        myClientId="g1"
        initialProfile={{ name: 'Apa', emoji: '🐻', color: '#00E5FF' }}
        lobby={null}
        connectionStatus="idle"
        connectionMode="auto"
        cloudflareConfigured={false}
        onChangeConnectionMode={() => undefined}
        errorMessage={null}
        onMinimizeToHome={() => undefined}
        onLeaveRoom={() => undefined}
        onOpenSettings={() => undefined}
        onJoinRoom={() => undefined}
        onUpdateGuestProfile={() => undefined}
        onReconnect={() => undefined}
      />
    );
    expect(guestJoinHtml).toContain('Kapcsolat módja');
    expect(guestJoinHtml).toContain('Cloudflare');
    expect(guestJoinHtml).toContain('Helyi P2P');
    expect(guestJoinHtml).toContain('Csatlakozás a szobához');
  });

  it('renders EmojiPickerModal with locked taken icons, DevicePicker auto-follow option, and random-name notice', () => {
    const emojiHtml = renderToStaticMarkup(
      <EmojiPickerModal
        isOpen={true}
        selectedEmoji="🦊"
        takenEmojis={['🐻', '🚀']}
        onSelect={() => undefined}
        onClose={() => undefined}
      />
    );
    expect(emojiHtml).toContain('Válassz egyedi ikont (48)');
    expect(emojiHtml).toContain('disabled=""');
    expect(emojiHtml).toContain('🐻 foglalt');

    const deviceHtml = renderToStaticMarkup(
      <DevicePicker
        isOpen={true}
        devicePinMode="auto"
        platformOverride="web"
        onSelectDevice={() => undefined}
        onClose={() => undefined}
      />
    );
    expect(deviceHtml).toContain('Aktív Spotify eszköz követése');
    expect(deviceHtml).toContain('Android APK-t');

    const deviceIosHtml = renderToStaticMarkup(
      <DevicePicker
        isOpen={true}
        devicePinMode="auto"
        platformOverride="ios"
        onSelectDevice={() => undefined}
        onClose={() => undefined}
      />
    );
    expect(deviceIosHtml).toContain('Sonos AirPlay 2 mód');
    expect(deviceIosHtml).toContain('Váltás az iPhone-ra (AirPlay 2-höz)');

    const deviceAndroidHtml = renderToStaticMarkup(
      <DevicePicker
        isOpen={true}
        devicePinMode="auto"
        platformOverride="android-apk"
        onSelectDevice={() => undefined}
        onSelectSonosSpeaker={() => undefined}
        onClose={() => undefined}
      />
    );
    expect(deviceAndroidHtml).toContain('Helyi Sonos hangszóró (Wi-Fi)');
    expect(deviceAndroidHtml).toContain('Sonos IP (pl. 192.168.1.50)');

    const guestRandomHtml = renderToStaticMarkup(
      <MultiplayerLobbyScreen
        role="guest"
        initialRoomCode="RNDM"
        initialAssignRandomNames={true}
        myClientId="g2"
        initialProfile={{ name: '', emoji: '🦊', color: '#00E5FF' }}
        lobby={null}
        connectionStatus="idle"
        errorMessage={null}
        onMinimizeToHome={() => undefined}
        onLeaveRoom={() => undefined}
        onOpenSettings={() => undefined}
        onJoinRoom={() => undefined}
        onUpdateGuestProfile={() => undefined}
        onReconnect={() => undefined}
      />
    );
    expect(guestRandomHtml).toContain('random nevet oszt csatlakozáskor');

    const hostLobbyHtml = renderToStaticMarkup(
      <MultiplayerLobbyScreen
        role="host"
        roomCode="HOST"
        myClientId="h1"
        lobby={{
          roomCode: 'HOST',
          hostClientId: 'h1',
          hostName: 'Anya',
          members: [
            {
              clientId: 'h1',
              peerId: null,
              name: 'Anya',
              emoji: '🦊',
              color: '#FF2E93',
              isHost: true,
              isPlaying: true,
              connected: true,
            },
          ],
          settings: makePublicState().settings,
          trackCount: 0,
          started: false,
        }}
        spotifyUser={null}
        roomPrefs={{
          theme: 'neon',
          allowGuestCustomTheme: false,
          stealBannerText: 'LOPÁS IDŐ!',
          keepPlayingOnReveal: true,
          turnTimerSeconds: 0,
          stealTimerSeconds: 0,
        }}
        onMinimizeToHome={() => undefined}
        onCloseRoom={() => undefined}
        onOpenSpotifyModal={() => undefined}
        onOpenSettings={() => undefined}
        onUpdateRoomPrefs={() => undefined}
        onUpdateHostProfile={() => undefined}
        onSetHostPlaying={() => undefined}
        onUpdateConfig={() => undefined}
        onRemoveMember={() => undefined}
        onStartGame={() => undefined}
      />
    );
    expect(hostLobbyHtml).toContain('Random nevek osztása');
    expect(hostLobbyHtml).toContain('Mindenki tippelhet egyszerre');
    expect(hostLobbyHtml).toContain('Fél zseton részeredményért');
    expect(hostLobbyHtml).toContain('Kártya vásárlása 3 zsetonért');
  });

  it('prevents Timeline card overlap with shrink-0 fixed widths, renders themed Vinyl skins, Marvel/DC folders, and Host kick button', () => {
    const timelineHtml = renderToStaticMarkup(
      <Timeline
        timeline={[makeTrack('t1', 2000), makeTrack('t2', 2015)]}
        mode="steal"
        selectedSlotIndex={0}
        activePlayerName="Lady Gaga Witcher4"
      />
    );
    expect(timelineHtml).toContain('w-[88px] min-w-[88px] shrink-0');
    expect(timelineHtml).toContain('w-28 min-w-[7rem] shrink-0');
    expect(timelineHtml).toContain('break-words');

    for (const themeId of [
      'neon',
      'santa',
      'tomb-raider',
      'witcher3',
      'bg3',
      'dos2',
      'star-wars',
    ] as const) {
      const vinylHtml = renderToStaticMarkup(
        <VinylPlayer
          isPlaying={true}
          isLoading={false}
          isDemoMode={false}
          themeId={themeId}
          errorMessage={null}
          onTogglePlay={() => undefined}
          onRestart={() => undefined}
          onSeekDelta={() => undefined}
        />
      );
      expect(vinylHtml).toContain(`data-vinyl-theme="${themeId}"`);
      expect(vinylHtml).toContain('<img');
      expect(vinylHtml).toContain(`vinyl/${themeId}.webp`);
    }

    for (const themeId of ['grinch', 'mcu-spiderman', 'dc-batman'] as const) {
      const vinylHtml = renderToStaticMarkup(
        <VinylPlayer
          isPlaying={true}
          isLoading={false}
          isDemoMode={false}
          themeId={themeId}
          errorMessage={null}
          onTogglePlay={() => undefined}
          onRestart={() => undefined}
          onSeekDelta={() => undefined}
        />
      );
      expect(vinylHtml).toContain(`data-vinyl-theme="${themeId}"`);
      expect(vinylHtml).toContain('<svg');
    }

    const settingsHtml = renderToStaticMarkup(
      <SettingsModal
        isOpen={true}
        localTheme="mcu-ironman"
        effectiveTheme="mcu-ironman"
        allowGuestCustomTheme={true}
        allowGuestThemeStealText={true}
        stealBannerText="JARVIS, LOPD EL!"
        keepPlayingOnReveal={true}
        turnTimerSeconds={0}
        stealTimerSeconds={0}
        sfxMuted={false}
        isGuestInRoom={false}
        onSelectTheme={() => undefined}
        onToggleAllowGuestTheme={() => undefined}
        onToggleAllowGuestThemeStealText={() => undefined}
        onChangeStealBannerText={() => undefined}
        onToggleKeepPlayingOnReveal={() => undefined}
        onChangeTurnTimerSeconds={() => undefined}
        onChangeStealTimerSeconds={() => undefined}
        onToggleSfx={() => undefined}
        onClose={() => undefined}
      />
    );
    expect(settingsHtml).toContain('Marvel');
    expect(settingsHtml).toContain('DC');
    expect(settingsHtml).toContain('Vendégek saját témájuk lopás-szövegét lássák');
    expect(settingsHtml).toContain('JARVIS, LOPD EL!');

    const scoreboardHtml = renderToStaticMarkup(
      <ScoreboardModal
        isOpen={true}
        players={[
          { id: 'h1', name: 'Anya', color: '#FF2E93', emoji: '🦊', timeline: [makeTrack('a', 1990)], tokens: 2.5 },
          { id: 'g1', name: 'Apa', color: '#00E5FF', emoji: '🐻', timeline: [makeTrack('b', 2000)], tokens: 1 },
        ]}
        currentPlayerId="h1"
        targetCards={10}
        enableTokens={true}
        isHost={true}
        hostClientId="h1"
        onKickPlayer={() => undefined}
        onClose={() => undefined}
      />
    );
    expect(scoreboardHtml).toContain('2,5');
    expect(scoreboardHtml).toContain('Kidobás');
  });

  it('renders StartingTokensPicker (0/2/5 + pencil), seat takeover UI, active player steal guess editing only in unlimited mode, and winning track bar', () => {
    const tokensHtml = renderToStaticMarkup(
      <StartingTokensPicker value={2} onChange={() => undefined} />
    );
    expect(tokensHtml).toContain('0 🪙');
    expect(tokensHtml).toContain('2 🪙');
    expect(tokensHtml).toContain('5 🪙');
    expect(tokensHtml).toContain('Egyedi kezdő zsetonszám');

    const customTokensHtml = renderToStaticMarkup(
      <StartingTokensPicker value={1} onChange={() => undefined} />
    );
    expect(customTokensHtml).toContain('<span>1</span>');

    // Host pending join request defaults to takeover mode when someone is disconnected
    const takeoverHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        publicState={makePublicState({
          players: [
            {
              id: 'p1',
              name: 'Anya',
              color: '#FF2E93',
              emoji: '🦊',
              timeline: [makeTrack('t1', 1990)],
              tokens: 2,
              connected: true,
            },
            {
              id: 'p2',
              name: 'Apa',
              color: '#00E5FF',
              emoji: '🐻',
              timeline: [makeTrack('t2', 2001), makeTrack('t3', 2005)],
              tokens: 3,
              connected: false,
            },
          ],
          pendingJoinRequests: [
            {
              clientId: 'new-1',
              peerId: 'peer-n1',
              name: 'Bence',
              emoji: '🐺',
              color: '#22C55E',
              requestedAt: 1000,
            },
          ],
        })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );
    expect(takeoverHtml).toContain('Hely átvétele');
    expect(takeoverHtml).toContain('lecsatlakozva');
    expect(takeoverHtml).toContain('Átveszi: Apa');

    // Active player sees guess editor during steal in unlimited everyone-guess mode
    const activeUnlimitedStealHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        publicState={makePublicState({
          turnPhase: 'steal',
          currentPlayerIndex: 0,
          selectedSlotIndex: 0,
          settings: {
            ...makePublicState().settings,
            allowEveryoneGuess: true,
            everyoneGuessWinnerLimit: null,
          },
        })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );
    expect(activeUnlimitedStealHtml).toContain('Tipp módosítása / beküldése:');

    // Active player does NOT see guess editor during steal when fastest-N limit is active
    const activeLimitedStealHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        publicState={makePublicState({
          turnPhase: 'steal',
          currentPlayerIndex: 0,
          selectedSlotIndex: 0,
          settings: {
            ...makePublicState().settings,
            allowEveryoneGuess: true,
            everyoneGuessWinnerLimit: 2,
          },
        })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );
    expect(activeLimitedStealHtml).not.toContain('Tipp módosítása / beküldése:');

    // Gameover screen renders winning track bar with Host toggle
    const gameoverHtml = renderToStaticMarkup(
      <MultiplayerGameScreen
        isHost={true}
        myClientId="p1"
        publicState={makePublicState({
          turnPhase: 'gameover',
          winnerId: 'p1',
          revealedTrack: {
            ...makeTrack('win1', 1986),
            title: 'Livin on a Prayer',
            artists: 'Bon Jovi',
          },
          playback: { isPlaying: true, isLoading: false, error: null },
        })}
        connectionStatus="host"
        errorToast={null}
        onAction={() => undefined}
        onMinimizeToHome={() => undefined}
        onExit={() => undefined}
      />
    );
    expect(gameoverHtml).toContain('Livin on a Prayer');
    expect(gameoverHtml).toContain('Bon Jovi');
    expect(gameoverHtml).toContain('Győztes dal szüneteltetése');

    // Dedicated "Saját telefon (Spotify)" button renders in DevicePicker & VinylPlayer
    for (const plat of ['android-apk', 'ios', 'web'] as const) {
      const pickerHtml = renderToStaticMarkup(
        <DevicePicker
          isOpen={true}
          devicePinMode="phone"
          platformOverride={plat}
          onSelectDevice={() => undefined}
          onSelectPhoneMode={() => undefined}
          onClose={() => undefined}
        />
      );
      expect(pickerHtml).toContain('Saját telefon (Spotify)');
      expect(pickerHtml).toContain('Aktív');
    }

    const vinylPhoneHtml = renderToStaticMarkup(
      <VinylPlayer
        isPlaying={false}
        isLoading={false}
        isDemoMode={false}
        isPhoneMode={false}
        errorMessage="No active device"
        onActivatePhonePlayback={() => undefined}
        onTogglePlay={() => undefined}
        onRestart={() => undefined}
        onSeekDelta={() => undefined}
      />
    );
    expect(vinylPhoneHtml).toContain('Saját telefonon lejátszás');
    expect(vinylPhoneHtml).toContain('Saját telefon ébresztése');

    const vinylPhoneActiveHtml = renderToStaticMarkup(
      <VinylPlayer
        isPlaying={true}
        isLoading={false}
        isDemoMode={false}
        isPhoneMode={true}
        errorMessage={null}
        onActivatePhonePlayback={() => undefined}
        onTogglePlay={() => undefined}
        onRestart={() => undefined}
        onSeekDelta={() => undefined}
      />
    );
    expect(vinylPhoneActiveHtml).toContain('Saját telefon (aktív) • Újraébresztés');
  });
});
