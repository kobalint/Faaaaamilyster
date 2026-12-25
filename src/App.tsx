import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import type {
  AppThemeId,
  GameSettings,
  GameState,
  PlayerSetupInput,
  SpotifyDevice,
  SpotifyUser,
  StealTimerSeconds,
  Track,
  TurnTimerSeconds,
} from './types/game';
import {
  applyThemeToDocument,
  getThemeMeta,
  isPresetStealText,
  normalizeThemeId,
  resolveStealBannerText,
} from './theme/themes';
import { createGame } from './game/engine';
import {
  GuestSessionController,
  type GuestConnectionStatus,
} from './multiplayer/guestController';
import { HostSessionController } from './multiplayer/hostController';
import {
  generateRoomCode,
  type LobbyState,
  type PublicGameState,
  type ReactionEvent,
} from './multiplayer/protocol';
import {
  createRoomTransport,
  getConfiguredCloudflareUrl,
  type TransportDiagnostics,
} from './multiplayer/transport';
import { fetchCurrentUser } from './services/spotifyApi';
import {
  handleAuthCallbackUrl,
  isSpotifyAuthenticated,
  logoutSpotify,
  subscribeNativeAuthCallback,
} from './services/spotifyAuth';
import {
  isNativeAndroid,
  pauseSonos,
  type LocalSonosSpeaker,
} from './services/sonosLocal';
import {
  activateThisPhonePlayback,
  getPlaybackPositionMs,
  pausePlayback,
  playTrack,
  resumePlayback,
  seekPlayback,
  transferPlayback,
} from './services/spotifyPlayer';
import {
  getActiveRoomSession,
  getAppPrefs,
  getOrCreateClientId,
  getSavedGameState,
  getSavedHostRoomSnapshot,
  getSavedMultiplayerProfile,
  normalizeConnectionMode,
  saveActiveRoomSession,
  saveGameState,
  saveHostRoomSnapshot,
  saveMultiplayerProfile,
  setYearOverride,
  updateAppPrefs,
  type ActiveRoomSession,
  type ConnectionMode,
  type HostRoomSnapshot,
} from './services/storage';
import { startDemoSynthGroove, stopDemoSynthGroove } from './utils/soundEffects';
import { useScreenWakeLock } from './utils/wakeLock';
import { DevicePicker } from './components/DevicePicker';
import { DjModeScreen } from './components/DjModeScreen';
import { GameScreen } from './components/GameScreen';
import { GameSetupScreen } from './components/GameSetupScreen';
import { HomeScreen } from './components/HomeScreen';
import { MultiplayerGameScreen } from './components/MultiplayerGameScreen';
import { MultiplayerLobbyScreen } from './components/MultiplayerLobbyScreen';
import { SettingsModal } from './components/SettingsModal';
import { SpotifySetupModal } from './components/SpotifySetupModal';
import { ThemeBackdrop } from './components/ThemeBackdrop';

type ViewState =
  | { name: 'home' }
  | { name: 'setup'; mode: 'board' | 'dj' }
  | { name: 'game' }
  | { name: 'dj'; tracks: Track[]; settings: GameSettings }
  | { name: 'mp-host-lobby'; roomCode: string }
  | {
      name: 'mp-guest-lobby';
      initialRoomCode?: string;
      initialAssignRandomNames?: boolean;
    }
  | { name: 'mp-game'; role: 'host' | 'guest' };

export function App() {
  const [view, setView] = useState<ViewState>({ name: 'home' });
  const [spotifyUser, setSpotifyUser] = useState<SpotifyUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showSpotifyModal, setShowSpotifyModal] = useState(false);

  const [savedGame, setSavedGame] = useState<GameState | null>(() =>
    getSavedGameState()
  );
  const [activeGame, setActiveGame] = useState<GameState | null>(null);
  const [lastSetup, setLastSetup] = useState<{
    players: PlayerSetupInput[];
    tracks: Track[];
    settings: GameSettings;
  } | null>(null);

  const [appPrefs, setAppPrefs] = useState(() => getAppPrefs());
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const sfxMuted = appPrefs.sfxMuted;
  const preferredDeviceId = appPrefs.preferredDeviceId;
  const devicePinMode = appPrefs.devicePinMode;
  const selectedSonosSpeaker = appPrefs.selectedSonosSpeaker;
  const [showMpDevicePicker, setShowMpDevicePicker] = useState(false);
  const [phoneActivating, setPhoneActivating] = useState(false);
  const pendingPhoneWakeRef = useRef(false);

  // Multiplayer state
  const [myClientId] = useState(() => getOrCreateClientId());
  const [mpProfile, setMpProfile] = useState(() => getSavedMultiplayerProfile());
  const hostControllerRef = useRef<HostSessionController | null>(null);
  const guestControllerRef = useRef<GuestSessionController | null>(null);
  const mpPlaybackPlayingRef = useRef(false);
  const mpLoadedTrackUriRef = useRef<string | null>(null);
  const mpSettingsRef = useRef<GameSettings>({
    targetCards: 10,
    enableTokens: true,
    startingTokens: 2,
    allowBuyCardWithTokens: false,
    startAtMiddle: false,
    playlistIds: [],
    playlistNames: [],
    isDemoMode: false,
    theme: appPrefs.theme,
    allowGuestCustomTheme: appPrefs.allowGuestCustomTheme,
    allowGuestThemeStealText: appPrefs.allowGuestThemeStealText,
    stealBannerText: resolveStealBannerText(appPrefs.stealBannerText),
    keepPlayingOnReveal: appPrefs.keepPlayingOnReveal,
    turnTimerSeconds: 0,
    stealTimerSeconds: 0,
  });
  const preferredDeviceRef = useRef(preferredDeviceId);
  preferredDeviceRef.current = preferredDeviceId;
  const devicePinModeRef = useRef(devicePinMode);
  devicePinModeRef.current = devicePinMode;
  const selectedSonosRef = useRef<LocalSonosSpeaker | undefined>(
    selectedSonosSpeaker
  );
  selectedSonosRef.current = selectedSonosSpeaker;
  const getActiveDeviceId = () =>
    devicePinModeRef.current === 'manual' || devicePinModeRef.current === 'phone'
      ? preferredDeviceRef.current
      : undefined;
  const isPhoneModeActive = () => devicePinModeRef.current === 'phone';
  const getActiveSonosSpeaker = () =>
    devicePinModeRef.current === 'sonos-local' && isNativeAndroid()
      ? selectedSonosRef.current ?? null
      : null;

  const [mpLobby, setMpLobby] = useState<LobbyState | null>(null);
  const [mpPublicState, setMpPublicState] = useState<PublicGameState | null>(null);
  const [mpTransportStatus, setMpTransportStatus] =
    useState<TransportDiagnostics | null>(null);
  const [mpReactions, setMpReactions] = useState<ReactionEvent[]>([]);
  const [savedRoomSession, setSavedRoomSession] =
    useState<ActiveRoomSession | null>(() => getActiveRoomSession());
  const [mpGuestStatus, setMpGuestStatus] = useState<
    GuestConnectionStatus | 'idle'
  >('idle');
  const [mpPendingApprovalMsg, setMpPendingApprovalMsg] = useState<
    string | null
  >(null);
  const [mpErrorToast, setMpErrorToast] = useState<string | null>(null);
  const viewNameRef = useRef(view.name);
  viewNameRef.current = view.name;

  const showTimedToast = useCallback((msg: string) => {
    setMpErrorToast(msg);
    window.setTimeout(() => {
      setMpErrorToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const handleIncomingReaction = useCallback((reaction: ReactionEvent) => {
    setMpReactions((prev) => [...prev.slice(-11), reaction]);
    window.setTimeout(() => {
      setMpReactions((prev) => prev.filter((item) => item.id !== reaction.id));
    }, 2800);
  }, []);

  useScreenWakeLock(
    view.name !== 'home' || Boolean(mpPublicState || mpLobby)
  );

  const teardownMultiplayer = useCallback(async () => {
    stopDemoSynthGroove();
    mpPlaybackPlayingRef.current = false;
    saveActiveRoomSession(null);
    saveHostRoomSnapshot(null);
    setSavedRoomSession(null);

    if (hostControllerRef.current) {
      const ref = hostControllerRef.current;
      hostControllerRef.current = null;
      await ref.closeRoom();
    }
    if (guestControllerRef.current) {
      const ref = guestControllerRef.current;
      guestControllerRef.current = null;
      await ref.leave();
    }
    setMpLobby(null);
    setMpPublicState(null);
    setMpTransportStatus(null);
    setMpReactions([]);
    setMpGuestStatus('idle');
    setMpPendingApprovalMsg(null);
    setMpErrorToast(null);
  }, []);

  const refreshSpotifyProfile = useCallback(async () => {
    if (!isSpotifyAuthenticated()) {
      setSpotifyUser(null);
      return;
    }
    try {
      const profile = await fetchCurrentUser();
      setSpotifyUser(profile);
      setAuthError(null);
    } catch (err) {
      logoutSpotify();
      setSpotifyUser(null);
      setAuthError(
        err instanceof Error
          ? err.message
          : 'A Spotify munkamenet lejárt, jelentkezz be újra.'
      );
    }
  }, []);

  // Handle web OAuth callback, ?room=XXXX QR links & native appUrlOpen callbacks
  useEffect(() => {
    const url = new URL(window.location.href);
    const appBasePath = import.meta.env.BASE_URL || '/';
    const roomParam = url.searchParams.get('room');
    const modeParam = url.searchParams.get('mode');
    const rnameParam = url.searchParams.get('rname');
    if (modeParam && ['auto', 'cloudflare', 'p2p'].includes(modeParam)) {
      const nextMode = normalizeConnectionMode(modeParam);
      setAppPrefs(updateAppPrefs({ connectionMode: nextMode }));
    }
    if (roomParam && /^[a-zA-Z0-9]{4,6}$/.test(roomParam.trim())) {
      window.history.replaceState({}, document.title, appBasePath);
      setView({
        name: 'mp-guest-lobby',
        initialRoomCode: roomParam.trim().toUpperCase(),
        initialAssignRandomNames: rnameParam === '1',
      });
    }

    if (
      url.pathname.endsWith('/callback') ||
      url.searchParams.has('code') ||
      url.searchParams.has('error')
    ) {
      handleAuthCallbackUrl(window.location.href)
        .then(() => {
          window.history.replaceState({}, document.title, appBasePath);
          return refreshSpotifyProfile();
        })
        .catch((err) => {
          window.history.replaceState({}, document.title, appBasePath);
          setAuthError(
            err instanceof Error ? err.message : 'Spotify belépési hiba.'
          );
          setShowSpotifyModal(true);
        });
    } else {
      refreshSpotifyProfile();
    }

    const unsubAuth = subscribeNativeAuthCallback(
      () => {
        refreshSpotifyProfile();
        setShowSpotifyModal(false);
      },
      (msg) => {
        setAuthError(msg);
        setShowSpotifyModal(true);
      }
    );

    let unsubRoomDeepLink = () => undefined;
    if (Capacitor.isNativePlatform()) {
      let removed = false;
      let handle: { remove: () => Promise<void> } | null = null;
      CapApp.addListener('appUrlOpen', (event) => {
        if (!event.url) return;
        try {
          const parsed = new URL(event.url);
          const roomCode = parsed.searchParams.get('room');
          const modeParam = parsed.searchParams.get('mode');
          const rnameParam = parsed.searchParams.get('rname');
          if (modeParam && ['auto', 'cloudflare', 'p2p'].includes(modeParam)) {
            setAppPrefs(
              updateAppPrefs({ connectionMode: normalizeConnectionMode(modeParam) })
            );
          }
          if (parsed.host === 'join' && roomCode) {
            setView({
              name: 'mp-guest-lobby',
              initialRoomCode: roomCode.toUpperCase(),
              initialAssignRandomNames: rnameParam === '1',
            });
          }
        } catch {
          // Ignore malformed deep links
        }
      }).then((listener) => {
        if (removed) listener.remove().catch(() => undefined);
        else handle = listener;
      });
      unsubRoomDeepLink = () => {
        removed = true;
        handle?.remove().catch(() => undefined);
      };
    }

    return () => {
      unsubAuth();
      unsubRoomDeepLink();
    };
  }, [refreshSpotifyProfile]);

  // Handle Android hardware Back button cleanly
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let removed = false;
    let handle: { remove: () => Promise<void> } | null = null;

    CapApp.addListener('backButton', () => {
      if (showSpotifyModal) {
        setShowSpotifyModal(false);
        return;
      }
      if (showMpDevicePicker) {
        setShowMpDevicePicker(false);
        return;
      }
      if (view.name !== 'home') {
        // Non-destructive Back: keep active Wi-Fi room alive so user can jump right back in!
        setView({ name: 'home' });
        return;
      }
      CapApp.exitApp().catch(() => undefined);
    }).then((listener) => {
      if (removed) {
        listener.remove().catch(() => undefined);
      } else {
        handle = listener;
      }
    });

    return () => {
      removed = true;
      handle?.remove().catch(() => undefined);
    };
  }, [view.name, showSpotifyModal, showMpDevicePicker]);

  // When Host returns from background (e.g. after switching to Spotify), re-announce room state to peers
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        hostControllerRef.current?.reannounceToPeers();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    let unsubNative = () => undefined;
    if (Capacitor.isNativePlatform()) {
      let removed = false;
      let handle: { remove: () => Promise<void> } | null = null;
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          hostControllerRef.current?.reannounceToPeers();
        }
      }).then((listener) => {
        if (removed) listener.remove().catch(() => undefined);
        else handle = listener;
      });
      unsubNative = () => {
        removed = true;
        handle?.remove().catch(() => undefined);
      };
    }

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      unsubNative();
    };
  }, []);

  const handleToggleSfx = () => {
    const next = updateAppPrefs({ sfxMuted: !sfxMuted });
    setAppPrefs(next);
  };

  const roomPrefs = {
    theme: appPrefs.theme,
    allowGuestCustomTheme: appPrefs.allowGuestCustomTheme,
    allowGuestThemeStealText: appPrefs.allowGuestThemeStealText,
    stealBannerText: appPrefs.stealBannerText,
    keepPlayingOnReveal: appPrefs.keepPlayingOnReveal,
    turnTimerSeconds: appPrefs.turnTimerSeconds,
    stealTimerSeconds: appPrefs.stealTimerSeconds,
  };

  const isGuestInRoom =
    view.name === 'mp-guest-lobby' ||
    (view.name === 'mp-game' && view.role === 'guest') ||
    Boolean((mpPublicState || mpLobby) && savedRoomSession?.role === 'guest');
  const roomSettingsForTheme = mpPublicState?.settings ?? mpLobby?.settings;
  const effectiveTheme: AppThemeId =
    isGuestInRoom && roomSettingsForTheme?.theme
      ? roomSettingsForTheme.allowGuestCustomTheme
        ? appPrefs.theme
        : normalizeThemeId(roomSettingsForTheme.theme)
      : appPrefs.theme;

  useEffect(() => {
    applyThemeToDocument(effectiveTheme);
  }, [effectiveTheme]);

  const updateGameState = (next: GameState) => {
    setActiveGame(next);
    if (next.turnPhase === 'gameover') {
      saveGameState(null);
      setSavedGame(null);
    } else {
      saveGameState(next);
      setSavedGame(next);
    }
  };

  const handleUpdateRoomPrefs = (
    patch: Partial<{
      theme: AppThemeId;
      allowGuestCustomTheme: boolean;
      allowGuestThemeStealText: boolean;
      stealBannerText: string;
      keepPlayingOnReveal: boolean;
      turnTimerSeconds: TurnTimerSeconds;
      stealTimerSeconds: StealTimerSeconds;
    }>
  ) => {
    const enhancedPatch = { ...patch };
    // Auto-switch steal banner text to the new theme's default unless the Host set a custom text
    if (
      patch.theme !== undefined &&
      patch.stealBannerText === undefined &&
      isPresetStealText(appPrefs.stealBannerText)
    ) {
      enhancedPatch.stealBannerText = getThemeMeta(patch.theme).defaultStealText;
    }
    const next = updateAppPrefs(enhancedPatch);
    setAppPrefs(next);
    const normalizedPatch = {
      ...enhancedPatch,
      ...(enhancedPatch.stealBannerText !== undefined
        ? { stealBannerText: resolveStealBannerText(enhancedPatch.stealBannerText) }
        : {}),
    };
    mpSettingsRef.current = { ...mpSettingsRef.current, ...normalizedPatch };
    hostControllerRef.current?.updateRoomPreferences(normalizedPatch);
    if (activeGame) {
      updateGameState({
        ...activeGame,
        settings: {
          ...activeGame.settings,
          ...normalizedPatch,
        },
      });
    }
  };

  const handleStartBoardGame = (
    players: PlayerSetupInput[],
    tracks: Track[],
    settings: GameSettings
  ) => {
    const game = createGame(players, tracks, settings);
    setLastSetup({ players, tracks, settings });
    updateGameState(game);
    setView({ name: 'game' });
  };

  const handlePlayAgainSameSetup = () => {
    if (!lastSetup) {
      setView({ name: 'setup', mode: 'board' });
      return;
    }
    handleStartBoardGame(
      lastSetup.players,
      lastSetup.tracks,
      lastSetup.settings
    );
  };

  const cloudflareConfigured = Boolean(
    getConfiguredCloudflareUrl(appPrefs.customCloudflareUrl)
  );

  const handleChangeConnectionMode = (nextMode: ConnectionMode) => {
    const nextPrefs = updateAppPrefs({ connectionMode: nextMode });
    setAppPrefs(nextPrefs);
    if (hostControllerRef.current && mpLobby) {
      hostControllerRef.current
        .replaceTransport(
          createRoomTransport(mpLobby.roomCode, {
            role: 'host',
            mode: nextMode,
            customCloudflareUrl: nextPrefs.customCloudflareUrl,
          })
        )
        .catch(() => undefined);
    }
    if (guestControllerRef.current) {
      guestControllerRef.current
        .switchTransportFactory((code) =>
          createRoomTransport(code, {
            role: 'guest',
            mode: nextMode,
            customCloudflareUrl: nextPrefs.customCloudflareUrl,
          })
        )
        .catch(() => undefined);
    }
  };

  const handleChangeCustomCloudflareUrl = (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    const nextPrefs = updateAppPrefs({
      customCloudflareUrl: trimmed.length > 0 ? trimmed : undefined,
    });
    setAppPrefs(nextPrefs);
  };

  const launchHostController = useCallback(
    (roomCode: string, restoredSnapshot?: HostRoomSnapshot) => {
      const initialSettings: GameSettings = restoredSnapshot
        ? restoredSnapshot.settings
        : {
            targetCards: 10,
            enableTokens: true,
            startingTokens: 2,
            startAtMiddle: false,
            playlistIds: [],
            playlistNames: [],
            isDemoMode: false,
            theme: appPrefs.theme,
            allowGuestCustomTheme: appPrefs.allowGuestCustomTheme,
            stealBannerText: resolveStealBannerText(appPrefs.stealBannerText),
            keepPlayingOnReveal: appPrefs.keepPlayingOnReveal,
            turnTimerSeconds: appPrefs.turnTimerSeconds,
            stealTimerSeconds: appPrefs.stealTimerSeconds,
          };
      mpSettingsRef.current = initialSettings;

      const prefsSnapshot = getAppPrefs();
      const controller = new HostSessionController({
        roomCode,
        hostClientId: myClientId,
        hostProfile: mpProfile,
        settings: initialSettings,
        tracks: restoredSnapshot ? restoredSnapshot.tracks : [],
        transport: createRoomTransport(roomCode, {
          role: 'host',
          mode: prefsSnapshot.connectionMode,
          customCloudflareUrl: prefsSnapshot.customCloudflareUrl,
        }),
        restoredSnapshot,
        onPersistSnapshot: (snap) => {
          saveHostRoomSnapshot(snap);
        },
        playbackHandlers: {
          playTrack: async (track, offsetMs) => {
            if (mpSettingsRef.current.isDemoMode || track.isDemo) {
              startDemoSynthGroove(track.year);
              mpLoadedTrackUriRef.current = track.uri;
              mpPlaybackPlayingRef.current = true;
              return;
            }
            mpLoadedTrackUriRef.current = null;
            await playTrack(
              track.uri,
              getActiveDeviceId(),
              offsetMs,
              getActiveSonosSpeaker(),
              isPhoneModeActive()
            );
            mpLoadedTrackUriRef.current = track.uri;
            mpPlaybackPlayingRef.current = true;
          },
          togglePlay: async (track) => {
            if (mpSettingsRef.current.isDemoMode || track.isDemo) {
              if (mpPlaybackPlayingRef.current) {
                stopDemoSynthGroove();
                mpPlaybackPlayingRef.current = false;
              } else {
                startDemoSynthGroove(track.year);
                mpLoadedTrackUriRef.current = track.uri;
                mpPlaybackPlayingRef.current = true;
              }
              return;
            }
            if (mpPlaybackPlayingRef.current) {
              await pausePlayback(getActiveDeviceId(), getActiveSonosSpeaker());
              mpPlaybackPlayingRef.current = false;
            } else if (mpLoadedTrackUriRef.current === track.uri) {
              try {
                await resumePlayback(
                  getActiveDeviceId(),
                  getActiveSonosSpeaker(),
                  isPhoneModeActive()
                );
              } catch {
                await playTrack(
                  track.uri,
                  getActiveDeviceId(),
                  mpSettingsRef.current.startAtMiddle ? 30000 : 0,
                  getActiveSonosSpeaker(),
                  isPhoneModeActive()
                );
              }
              mpLoadedTrackUriRef.current = track.uri;
              mpPlaybackPlayingRef.current = true;
            } else {
              // Never resume an unrelated/previous Spotify track!
              await playTrack(
                track.uri,
                getActiveDeviceId(),
                mpSettingsRef.current.startAtMiddle ? 30000 : 0,
                getActiveSonosSpeaker(),
                isPhoneModeActive()
              );
              mpLoadedTrackUriRef.current = track.uri;
              mpPlaybackPlayingRef.current = true;
            }
          },
          restartTrack: async (track) => {
            if (mpSettingsRef.current.isDemoMode || track.isDemo) {
              startDemoSynthGroove(track.year);
              mpLoadedTrackUriRef.current = track.uri;
              mpPlaybackPlayingRef.current = true;
              return;
            }
            mpLoadedTrackUriRef.current = null;
            await playTrack(
              track.uri,
              getActiveDeviceId(),
              0,
              getActiveSonosSpeaker(),
              isPhoneModeActive()
            );
            mpLoadedTrackUriRef.current = track.uri;
            mpPlaybackPlayingRef.current = true;
          },
          seekDelta: async (deltaMs) => {
            if (mpSettingsRef.current.isDemoMode) return;
            const sonos = getActiveSonosSpeaker();
            const pos = (await getPlaybackPositionMs(sonos)) ?? 30000;
            await seekPlayback(
              Math.max(0, pos + deltaMs),
              getActiveDeviceId(),
              sonos
            );
          },
          pausePlayback: async () => {
            stopDemoSynthGroove();
            mpPlaybackPlayingRef.current = false;
            mpLoadedTrackUriRef.current = null;
            if (!mpSettingsRef.current.isDemoMode) {
              await pausePlayback(
                getActiveDeviceId(),
                getActiveSonosSpeaker()
              ).catch(() => undefined);
            }
          },
          onYearOverride: (trackId, year) => {
            setYearOverride(trackId, year);
          },
        },
        onLobbyChange: (lobby) => setMpLobby(lobby),
        onPublicStateChange: (pub) => {
          setMpPublicState(pub);
          if (pub && viewNameRef.current === 'mp-host-lobby') {
            setView({ name: 'mp-game', role: 'host' });
          }
        },
        onReaction: handleIncomingReaction,
        onTransportStatus: setMpTransportStatus,
        onErrorToast: showTimedToast,
      });

      hostControllerRef.current = controller;
      const session: ActiveRoomSession = { roomCode, role: 'host' };
      saveActiveRoomSession(session);
      setSavedRoomSession(session);

      if (restoredSnapshot?.gameState) {
        setView({ name: 'mp-game', role: 'host' });
      } else {
        setView({ name: 'mp-host-lobby', roomCode });
      }
    },
    [myClientId, mpProfile, spotifyUser, showTimedToast, handleIncomingReaction]
  );

  const handleStartMultiplayerHost = async () => {
    await teardownMultiplayer();
    const roomCode = generateRoomCode(4);
    launchHostController(roomCode);
  };

  const handleGuestJoinRoom = async (
    roomCode: string,
    profile: { name: string; emoji: string; color: string }
  ) => {
    await teardownMultiplayer();
    setMpProfile(profile);
    saveMultiplayerProfile(profile);
    const session: ActiveRoomSession = { roomCode, role: 'guest' };
    saveActiveRoomSession(session);
    setSavedRoomSession(session);

    const prefsSnapshot = getAppPrefs();
    const controller = new GuestSessionController({
      roomCode,
      clientId: myClientId,
      profile,
      transportFactory: (code) =>
        createRoomTransport(code, {
          role: 'guest',
          mode: prefsSnapshot.connectionMode,
          customCloudflareUrl: prefsSnapshot.customCloudflareUrl,
        }),
      onLobbyChange: (lobby) => {
        setMpPendingApprovalMsg(null);
        setMpLobby(lobby);
        const myMember = lobby.members.find((m) => m.clientId === myClientId);
        if (myMember) {
          setMpProfile((prev) => {
            if (
              prev.name === myMember.name &&
              prev.emoji === myMember.emoji &&
              prev.color === myMember.color
            ) {
              return prev;
            }
            const nextProfile = {
              name: myMember.name,
              emoji: myMember.emoji,
              color: myMember.color,
            };
            saveMultiplayerProfile(nextProfile);
            return nextProfile;
          });
        }
      },
      onPublicStateChange: (pub) => {
        setMpPendingApprovalMsg(null);
        setMpPublicState(pub);
        if (viewNameRef.current === 'mp-guest-lobby') {
          setView({ name: 'mp-game', role: 'guest' });
        }
      },
      onConnectionChange: (status) => setMpGuestStatus(status),
      onJoinPending: (message) => setMpPendingApprovalMsg(message),
      onReaction: handleIncomingReaction,
      onTransportStatus: setMpTransportStatus,
      onErrorToast: showTimedToast,
      onRoomClosed: (reason) => {
        showTimedToast(reason);
        teardownMultiplayer().then(() => setView({ name: 'home' }));
      },
    });

    guestControllerRef.current = controller;
  };

  const handleResumeActiveRoom = async () => {
    // 1. Live in-memory Host session
    if (hostControllerRef.current) {
      hostControllerRef.current.reannounceToPeers();
      if (mpPublicState) {
        setView({ name: 'mp-game', role: 'host' });
      } else if (mpLobby) {
        setView({ name: 'mp-host-lobby', roomCode: mpLobby.roomCode });
      }
      return;
    }

    // 2. Live in-memory Guest session
    if (guestControllerRef.current) {
      guestControllerRef.current.sendAction({
        type: 'REJOIN',
        clientId: myClientId,
      });
      if (mpPublicState) {
        setView({ name: 'mp-game', role: 'guest' });
      } else if (mpLobby) {
        setView({ name: 'mp-guest-lobby', initialRoomCode: mpLobby.roomCode });
      }
      return;
    }

    // 3. Restoring after full app close / page reload
    const session = savedRoomSession ?? getActiveRoomSession();
    if (!session) return;

    if (session.role === 'host') {
      const snap = getSavedHostRoomSnapshot();
      if (snap && snap.roomCode === session.roomCode) {
        launchHostController(session.roomCode, snap);
      } else {
        launchHostController(session.roomCode);
      }
      return;
    }

    // Guest restore: reconnect to room and jump straight to game when Host replies
    setView({ name: 'mp-guest-lobby', initialRoomCode: session.roomCode });
    await handleGuestJoinRoom(session.roomCode, mpProfile);
  };

  const handleSelectMpDevice = (device: SpotifyDevice | null) => {
    const prevSonos = getActiveSonosSpeaker();
    if (prevSonos) {
      pauseSonos(prevSonos).catch(() => undefined);
    }
    if (!device) {
      devicePinModeRef.current = 'auto';
      preferredDeviceRef.current = undefined;
      setAppPrefs(
        updateAppPrefs({ devicePinMode: 'auto', preferredDeviceId: undefined })
      );
      return;
    }
    devicePinModeRef.current = 'manual';
    preferredDeviceRef.current = device.id;
    setAppPrefs(
      updateAppPrefs({ devicePinMode: 'manual', preferredDeviceId: device.id })
    );
    transferPlayback(device.id, false).catch(() => undefined);
    if (mpPublicState?.turnPhase === 'listening') {
      hostControllerRef.current?.dispatchLocalAction({
        type: 'PLAYBACK_CMD',
        clientId: myClientId,
        command: 'restart',
      });
    }
  };

  const handleSelectMpPhoneMode = useCallback(
    (device?: SpotifyDevice) => {
      const prevSonos = getActiveSonosSpeaker();
      if (prevSonos) {
        pauseSonos(prevSonos).catch(() => undefined);
      }
      devicePinModeRef.current = 'phone';
      if (device?.id) {
        preferredDeviceRef.current = device.id;
        pendingPhoneWakeRef.current = false;
        setAppPrefs(
          updateAppPrefs({ devicePinMode: 'phone', preferredDeviceId: device.id })
        );
        if (mpPublicState?.turnPhase === 'listening') {
          hostControllerRef.current?.dispatchLocalAction({
            type: 'PLAYBACK_CMD',
            clientId: myClientId,
            command: 'restart',
          });
        }
      } else {
        pendingPhoneWakeRef.current = true;
        setAppPrefs(updateAppPrefs({ devicePinMode: 'phone' }));
      }
    },
    [mpPublicState?.turnPhase, myClientId]
  );

  const handleActivateMpPhonePlayback = useCallback(async () => {
    setPhoneActivating(true);
    try {
      const prevSonos = getActiveSonosSpeaker();
      if (prevSonos) {
        pauseSonos(prevSonos).catch(() => undefined);
      }
      const res = await activateThisPhonePlayback({
        preferredDeviceId: preferredDeviceRef.current,
        allowColdLaunch: true,
      });
      if (res.status === 'ready') {
        handleSelectMpPhoneMode(res.device);
        showTimedToast(`📱 Saját telefon csatlakoztatva (${res.device.name})!`);
      } else if (res.status === 'launched') {
        handleSelectMpPhoneMode(undefined);
        showTimedToast(
          '📱 Spotify megnyitva az ébresztéshez — visszalépéskor automatikusan elindul!'
        );
      } else {
        showTimedToast(res.reason);
      }
    } catch (err) {
      showTimedToast(
        err instanceof Error
          ? err.message
          : 'Nem sikerült felébreszteni a telefonod Spotify-ját.'
      );
    } finally {
      setPhoneActivating(false);
    }
  }, [handleSelectMpPhoneMode, showTimedToast]);

  useEffect(() => {
    const completePendingWake = async () => {
      if (!pendingPhoneWakeRef.current) return;
      pendingPhoneWakeRef.current = false;
      const res = await activateThisPhonePlayback({
        preferredDeviceId: preferredDeviceRef.current,
        allowColdLaunch: false,
      });
      if (res.status === 'ready') {
        handleSelectMpPhoneMode(res.device);
        showTimedToast(`📱 Saját telefon aktív (${res.device.name})!`);
      }
    };

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        completePendingWake().catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', onVis);

    let removed = false;
    let capHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          completePendingWake().catch(() => undefined);
        }
      }).then((listener) => {
        if (removed) {
          listener.remove().catch(() => undefined);
        } else {
          capHandle = listener;
        }
      });
    }

    return () => {
      removed = true;
      document.removeEventListener('visibilitychange', onVis);
      capHandle?.remove().catch(() => undefined);
    };
  }, [handleSelectMpPhoneMode, showTimedToast]);

  const handleSelectMpSonosSpeaker = (speaker: LocalSonosSpeaker) => {
    if (devicePinModeRef.current !== 'sonos-local') {
      pausePlayback(getActiveDeviceId()).catch(() => undefined);
    }
    devicePinModeRef.current = 'sonos-local';
    selectedSonosRef.current = speaker;
    setAppPrefs(
      updateAppPrefs({
        devicePinMode: 'sonos-local',
        selectedSonosSpeaker: speaker,
      })
    );
    if (mpPublicState?.turnPhase === 'listening') {
      hostControllerRef.current?.dispatchLocalAction({
        type: 'PLAYBACK_CMD',
        clientId: myClientId,
        command: 'restart',
      });
    }
  };

  return (
    <div className="relative min-h-screen bg-[#0E0A1A] text-white">
      <ThemeBackdrop themeId={effectiveTheme} />
      <div className="relative z-10">
      {view.name === 'home' && (
        <HomeScreen
          spotifyUser={spotifyUser}
          savedGame={savedGame}
          activeRoom={
            savedRoomSession
              ? {
                  roomCode: savedRoomSession.roomCode,
                  role: savedRoomSession.role,
                  inGame: Boolean(
                    mpPublicState ||
                      (savedRoomSession.role === 'host' &&
                        getSavedHostRoomSnapshot()?.gameState)
                  ),
                }
              : null
          }
          sfxMuted={sfxMuted}
          onToggleSfx={handleToggleSfx}
          onOpenSpotifyModal={() => setShowSpotifyModal(true)}
          onOpenSettings={() => setShowSettingsModal(true)}
          onResumeGame={() => {
            if (!savedGame) return;
            setActiveGame(savedGame);
            setView({ name: 'game' });
          }}
          onDiscardSavedGame={() => {
            saveGameState(null);
            setSavedGame(null);
          }}
          onResumeActiveRoom={handleResumeActiveRoom}
          onLeaveActiveRoom={() => {
            teardownMultiplayer().catch(() => undefined);
          }}
          onStartSetup={(mode) => setView({ name: 'setup', mode })}
          onStartMultiplayerHost={handleStartMultiplayerHost}
          onJoinMultiplayerGuest={() =>
            setView({ name: 'mp-guest-lobby' })
          }
        />
      )}

      {view.name === 'setup' && (
        <GameSetupScreen
          mode={view.mode}
          spotifyUser={spotifyUser}
          roomPrefs={roomPrefs}
          onBack={() => setView({ name: 'home' })}
          onOpenSpotifyModal={() => setShowSpotifyModal(true)}
          onOpenSettings={() => setShowSettingsModal(true)}
          onStartBoardGame={handleStartBoardGame}
          onStartDjMode={(tracks, settings) =>
            setView({ name: 'dj', tracks, settings })
          }
        />
      )}

      {view.name === 'game' && activeGame && (
        <GameScreen
          gameState={activeGame}
          effectiveTheme={effectiveTheme}
          onChangeState={updateGameState}
          onOpenSettings={() => setShowSettingsModal(true)}
          onExitToHome={() => setView({ name: 'home' })}
          onPlayAgainSameSetup={handlePlayAgainSameSetup}
        />
      )}

      {view.name === 'dj' && (
        <DjModeScreen
          tracks={view.tracks}
          settings={view.settings}
          effectiveTheme={effectiveTheme}
          onExit={() => setView({ name: 'home' })}
        />
      )}

      {view.name === 'mp-host-lobby' && (
        <MultiplayerLobbyScreen
          role="host"
          roomCode={view.roomCode}
          myClientId={myClientId}
          lobby={mpLobby}
          spotifyUser={spotifyUser}
          roomPrefs={roomPrefs}
          connectionMode={appPrefs.connectionMode}
          transportStatus={mpTransportStatus}
          cloudflareConfigured={cloudflareConfigured}
          onChangeConnectionMode={handleChangeConnectionMode}
          onMinimizeToHome={() => setView({ name: 'home' })}
          onCloseRoom={() => {
            teardownMultiplayer().then(() => setView({ name: 'home' }));
          }}
          onOpenSpotifyModal={() => setShowSpotifyModal(true)}
          onOpenSettings={() => setShowSettingsModal(true)}
          onUpdateRoomPrefs={handleUpdateRoomPrefs}
          onUpdateHostProfile={(patch) => {
            const next = { ...mpProfile, ...patch };
            setMpProfile(next);
            saveMultiplayerProfile(next);
            hostControllerRef.current?.updateHostProfile(patch);
          }}
          onAssignRandomNamesNow={() => {
            hostControllerRef.current?.assignRandomNamesToExistingGuests();
          }}
          onSetHostPlaying={(isPlaying) => {
            hostControllerRef.current?.setHostPlaying(isPlaying);
          }}
          onUpdateConfig={(settings, tracks) => {
            mpSettingsRef.current = settings;
            hostControllerRef.current?.updateSettingsAndTracks(settings, tracks);
          }}
          onRemoveMember={(cid) => {
            hostControllerRef.current?.removeMember(cid);
          }}
          onStartGame={() => {
            hostControllerRef.current?.startGame();
          }}
        />
      )}

      {view.name === 'mp-guest-lobby' && (
        <MultiplayerLobbyScreen
          role="guest"
          initialRoomCode={view.initialRoomCode}
          initialAssignRandomNames={view.initialAssignRandomNames}
          myClientId={myClientId}
          initialProfile={mpProfile}
          lobby={mpLobby}
          connectionStatus={mpGuestStatus}
          connectionMode={appPrefs.connectionMode}
          transportStatus={mpTransportStatus}
          cloudflareConfigured={cloudflareConfigured}
          onChangeConnectionMode={handleChangeConnectionMode}
          pendingApprovalMessage={mpPendingApprovalMsg}
          errorMessage={mpErrorToast}
          onMinimizeToHome={() => setView({ name: 'home' })}
          onLeaveRoom={() => {
            teardownMultiplayer().then(() => setView({ name: 'home' }));
          }}
          onOpenSettings={() => setShowSettingsModal(true)}
          onJoinRoom={handleGuestJoinRoom}
          onUpdateGuestProfile={(patch) => {
            const next = { ...mpProfile, ...patch };
            setMpProfile(next);
            saveMultiplayerProfile(next);
            guestControllerRef.current?.updateProfile(patch);
          }}
          onReconnect={() => {
            guestControllerRef.current?.reconnect(true);
          }}
        />
      )}

      {view.name === 'mp-game' && mpPublicState && (
        <MultiplayerGameScreen
          isHost={view.role === 'host'}
          myClientId={myClientId}
          publicState={mpPublicState}
          connectionStatus={
            view.role === 'host'
              ? 'host'
              : mpGuestStatus === 'idle'
                ? 'connecting'
                : mpGuestStatus
          }
          effectiveTheme={effectiveTheme}
          localTheme={appPrefs.theme}
          errorToast={mpErrorToast}
          reactions={mpReactions}
          onAction={(action) => {
            if (view.role === 'host') {
              hostControllerRef.current?.dispatchLocalAction(action);
            } else {
              guestControllerRef.current?.sendAction(action);
            }
          }}
          onOpenDevicePicker={
            view.role === 'host' ? () => setShowMpDevicePicker(true) : undefined
          }
          isPhoneMode={devicePinMode === 'phone'}
          phoneActivating={phoneActivating}
          onActivatePhonePlayback={
            view.role === 'host' ? handleActivateMpPhonePlayback : undefined
          }
          onOpenSettings={() => setShowSettingsModal(true)}
          onReconnect={
            view.role === 'guest'
              ? () => guestControllerRef.current?.reconnect(true)
              : undefined
          }
          onPlayAgain={
            view.role === 'host'
              ? () => hostControllerRef.current?.playAgain()
              : undefined
          }
          onMinimizeToHome={() => setView({ name: 'home' })}
          onExit={() => {
            teardownMultiplayer().then(() => setView({ name: 'home' }));
          }}
        />
      )}

      <SpotifySetupModal
        isOpen={showSpotifyModal}
        user={spotifyUser}
        authError={authError}
        onUserChanged={(u) => {
          setSpotifyUser(u);
          setAuthError(null);
        }}
        onClose={() => setShowSpotifyModal(false)}
      />

      <DevicePicker
        isOpen={showMpDevicePicker}
        devicePinMode={devicePinMode}
        selectedDeviceId={preferredDeviceId}
        selectedSonosSpeaker={selectedSonosSpeaker}
        onSelectDevice={handleSelectMpDevice}
        onSelectPhoneMode={handleSelectMpPhoneMode}
        onSelectSonosSpeaker={handleSelectMpSonosSpeaker}
        onClose={() => setShowMpDevicePicker(false)}
      />

      <SettingsModal
        isOpen={showSettingsModal}
        localTheme={appPrefs.theme}
        effectiveTheme={effectiveTheme}
        allowGuestCustomTheme={appPrefs.allowGuestCustomTheme}
        allowGuestThemeStealText={appPrefs.allowGuestThemeStealText}
        stealBannerText={appPrefs.stealBannerText}
        keepPlayingOnReveal={appPrefs.keepPlayingOnReveal}
        turnTimerSeconds={appPrefs.turnTimerSeconds}
        stealTimerSeconds={appPrefs.stealTimerSeconds}
        connectionMode={appPrefs.connectionMode}
        customCloudflareUrl={appPrefs.customCloudflareUrl ?? ''}
        cloudflareConfigured={cloudflareConfigured}
        sfxMuted={sfxMuted}
        isGuestInRoom={isGuestInRoom}
        roomHostThemeId={
          roomSettingsForTheme?.theme
            ? normalizeThemeId(roomSettingsForTheme.theme)
            : undefined
        }
        roomAllowsGuestTheme={Boolean(
          roomSettingsForTheme?.allowGuestCustomTheme
        )}
        roomAllowsGuestThemeStealText={Boolean(
          roomSettingsForTheme?.allowGuestThemeStealText
        )}
        onSelectTheme={(theme) => handleUpdateRoomPrefs({ theme })}
        onToggleAllowGuestTheme={(allow) =>
          handleUpdateRoomPrefs({ allowGuestCustomTheme: allow })
        }
        onToggleAllowGuestThemeStealText={(allow) =>
          handleUpdateRoomPrefs({ allowGuestThemeStealText: allow })
        }
        onChangeStealBannerText={(text) =>
          handleUpdateRoomPrefs({ stealBannerText: text })
        }
        onToggleKeepPlayingOnReveal={(keepPlaying) =>
          handleUpdateRoomPrefs({ keepPlayingOnReveal: keepPlaying })
        }
        onChangeTurnTimerSeconds={(sec) =>
          handleUpdateRoomPrefs({ turnTimerSeconds: sec })
        }
        onChangeStealTimerSeconds={(sec) =>
          handleUpdateRoomPrefs({ stealTimerSeconds: sec })
        }
        onChangeConnectionMode={handleChangeConnectionMode}
        onChangeCustomCloudflareUrl={handleChangeCustomCloudflareUrl}
        onToggleSfx={handleToggleSfx}
        onClose={() => setShowSettingsModal(false)}
      />
      </div>
    </div>
  );
}

export default App;
