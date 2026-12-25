import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import {
  ArrowRight,
  Check,
  Edit3,
  Home,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  SkipForward,
  Smartphone,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import type { AppThemeId, GameState, SpotifyDevice } from '../types/game';
import { resolveStealBannerText } from '../theme/themes';
import {
  advanceTurn,
  buyFreeCardWithTokens,
  confirmPlacement,
  drawNextTrack,
  formatTokenCount,
  MAX_TOKENS,
  overrideCurrentTrackYearOnReveal,
  replayTurnWithNewTrack,
  returnToLastReveal,
  revealAndScore,
  skipTrackFree,
  skipTrackWithToken,
  toggleBonusTokenOnReveal,
  toggleStealAttempt,
} from '../game/engine';
import {
  isNativeAndroid,
  pauseSonos,
  type LocalSonosSpeaker,
} from '../services/sonosLocal';
import {
  activateThisPhonePlayback,
  getPlaybackPositionMs,
  pausePlayback,
  playTrack,
  resumePlayback,
  seekPlayback,
  transferPlayback,
} from '../services/spotifyPlayer';
import {
  getAppPrefs,
  setYearOverride,
  updateAppPrefs,
  type DevicePinMode,
} from '../services/storage';
import { impactLight, impactMedium, notifyError, notifySuccess, vibrateYourTurn } from '../utils/haptics';
import {
  playCardFlip,
  playStealAlert,
  playSuccessChime,
  playVictoryFanfare,
  playWrongBuzz,
  playYourTurnAlert,
  startDemoSynthGroove,
  stopDemoSynthGroove,
} from '../utils/soundEffects';
import { Confetti } from './Confetti';
import { DevicePicker } from './DevicePicker';
import { MatchAwardsPanel } from './MatchAwardsPanel';
import { PhaseCountdownBar } from './PhaseCountdownBar';
import { RevealCard } from './RevealCard';
import { ScoreboardModal } from './ScoreboardModal';
import { Timeline } from './Timeline';
import { StealPopBanner } from './TurnSpotlightOverlay';
import { VinylPlayer } from './VinylPlayer';

interface GameScreenProps {
  gameState: GameState;
  effectiveTheme?: AppThemeId;
  onChangeState: (next: GameState) => void;
  onOpenSettings?: () => void;
  onExitToHome: () => void;
  onPlayAgainSameSetup: () => void;
}

export function GameScreen({
  gameState,
  effectiveTheme = 'neon',
  onChangeState,
  onOpenSettings,
  onExitToHome,
  onPlayAgainSameSetup,
}: GameScreenProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const loadedTrackUriRef = useRef<string | null>(null);
  const playbackSeqRef = useRef(0);
  const [confirmReplay, setConfirmReplay] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [showDevicePicker, setShowDevicePicker] = useState(false);
  const [devicePinMode, setDevicePinMode] = useState<DevicePinMode>(
    () => getAppPrefs().devicePinMode
  );
  const [preferredDeviceId, setPreferredDeviceId] = useState<string | undefined>(
    () => getAppPrefs().preferredDeviceId
  );
  const [selectedSonosSpeaker, setSelectedSonosSpeaker] = useState<
    LocalSonosSpeaker | undefined
  >(() => getAppPrefs().selectedSonosSpeaker);
  const [phoneActivating, setPhoneActivating] = useState(false);
  const pendingPhoneWakeRef = useRef(false);
  const activeDeviceId =
    devicePinMode === 'manual' || devicePinMode === 'phone'
      ? preferredDeviceId
      : undefined;
  const preferPhoneMode = devicePinMode === 'phone';
  const activeSonosSpeaker =
    devicePinMode === 'sonos-local' && isNativeAndroid()
      ? selectedSonosSpeaker ?? null
      : null;
  const [selectedChallengerId, setSelectedChallengerId] = useState<string | null>(
    null
  );
  const [guessArtist, setGuessArtist] = useState('');
  const [guessTitle, setGuessTitle] = useState('');
  const [editingYear, setEditingYear] = useState(false);
  const [yearInput, setYearInput] = useState('');
  const [stealRevealUnlocked, setStealRevealUnlocked] = useState(false);

  const activePlayer = gameState.players[gameState.currentPlayerIndex];
  const isDemo = gameState.settings.isDemoMode;
  const stealLabel = resolveStealBannerText(gameState.settings.stealBannerText);
  const keepPlayingOnReveal = gameState.settings.keepPlayingOnReveal !== false;
  const turnTimerSeconds = gameState.settings.turnTimerSeconds ?? 0;
  const stealTimerSeconds = gameState.settings.stealTimerSeconds ?? 0;

  useEffect(() => {
    if (gameState.turnPhase !== 'steal') {
      setStealRevealUnlocked(false);
      return;
    }
    setStealRevealUnlocked(false);
    const t = window.setTimeout(() => setStealRevealUnlocked(true), 1000);
    return () => window.clearTimeout(t);
  }, [gameState.turnPhase, gameState.roundNumber]);

  useEffect(() => {
    return () => {
      stopDemoSynthGroove();
      if (!isDemo) {
        pausePlayback(activeDeviceId, activeSonosSpeaker).catch(() => undefined);
      }
    };
  }, [isDemo, activeDeviceId, activeSonosSpeaker]);

  const startCurrentTrackPlayback = useCallback(
    async (
      trackUri: string,
      startOffsetMs: number,
      sonosOverride?: LocalSonosSpeaker | null
    ) => {
      setAudioError(null);
      if (isDemo) {
        startDemoSynthGroove(trackUri.length + gameState.roundNumber);
        setIsPlaying(true);
        return;
      }

      const seq = ++playbackSeqRef.current;
      loadedTrackUriRef.current = null;
      const targetSonos =
        sonosOverride !== undefined ? sonosOverride : activeSonosSpeaker;
      setIsAudioLoading(true);
      try {
        await playTrack(
          trackUri,
          activeDeviceId,
          startOffsetMs,
          targetSonos,
          preferPhoneMode
        );
        if (seq !== playbackSeqRef.current) return;
        loadedTrackUriRef.current = trackUri;
        setIsPlaying(true);
      } catch (err) {
        if (seq !== playbackSeqRef.current) return;
        loadedTrackUriRef.current = null;
        setIsPlaying(false);
        const msg =
          err instanceof Error
            ? err.message
            : 'Nem sikerült elindítani a Spotify lejátszást.';
        const isRestrictedOrSonos =
          msg.includes('403') || msg.toLowerCase().includes('sonos');
        setAudioError(
          !isRestrictedOrSonos &&
            (msg.toLowerCase().includes('device') || msg.includes('404'))
            ? 'Nem található aktív Spotify lejátszó eszköz! Nyisd meg a Spotify appot, vagy válassz eszközt alább.'
            : msg
        );
      } finally {
        if (seq === playbackSeqRef.current) {
          setIsAudioLoading(false);
        }
      }
    },
    [isDemo, activeDeviceId, activeSonosSpeaker, preferPhoneMode, gameState.roundNumber]
  );

  const stopAudio = useCallback(async () => {
    setIsPlaying(false);
    if (isDemo) {
      stopDemoSynthGroove();
      return;
    }
    try {
      await pausePlayback(activeDeviceId, activeSonosSpeaker);
    } catch {
      // Ignore pause errors if device stopped
    }
  }, [isDemo, activeDeviceId, activeSonosSpeaker]);

  const handleDrawAndPlay = async () => {
    impactMedium();
    const next = drawNextTrack(gameState);
    onChangeState(next);
    if (next.currentTrack) {
      const startPos = next.settings.startAtMiddle ? 30000 : 0;
      await startCurrentTrackPlayback(next.currentTrack.uri, startPos);
    }
  };

  const handleTogglePlay = async () => {
    if (!gameState.currentTrack) return;
    impactLight();

    if (isDemo) {
      if (isPlaying) {
        stopDemoSynthGroove();
        setIsPlaying(false);
      } else {
        startDemoSynthGroove(gameState.roundNumber);
        setIsPlaying(true);
      }
      return;
    }

    setIsAudioLoading(true);
    setAudioError(null);
    try {
      if (isPlaying) {
        await pausePlayback(activeDeviceId, activeSonosSpeaker);
        setIsPlaying(false);
      } else if (loadedTrackUriRef.current === gameState.currentTrack.uri) {
        await resumePlayback(activeDeviceId, activeSonosSpeaker, preferPhoneMode);
        setIsPlaying(true);
      } else {
        await startCurrentTrackPlayback(
          gameState.currentTrack.uri,
          gameState.settings.startAtMiddle ? 30000 : 0
        );
      }
    } catch {
      // Fallback: replay current track from start
      await startCurrentTrackPlayback(
        gameState.currentTrack.uri,
        gameState.settings.startAtMiddle ? 30000 : 0
      );
    } finally {
      setIsAudioLoading(false);
    }
  };

  const handleRestartTrack = async () => {
    if (!gameState.currentTrack) return;
    impactLight();
    await startCurrentTrackPlayback(gameState.currentTrack.uri, 0);
  };

  const handleSeekDelta = async (deltaMs: number) => {
    if (isDemo || !gameState.currentTrack) return;
    try {
      const currentPos = (await getPlaybackPositionMs(activeSonosSpeaker)) ?? 30000;
      await seekPlayback(
        Math.max(0, currentPos + deltaMs),
        activeDeviceId,
        activeSonosSpeaker
      );
    } catch (err) {
      setAudioError(
        err instanceof Error ? err.message : 'Nem sikerült tekerni a dalt.'
      );
    }
  };

  const handleSkipTrack = async () => {
    impactMedium();
    setGuessArtist('');
    setGuessTitle('');
    const next = skipTrackWithToken(gameState);
    onChangeState(next);
    if (next.currentTrack) {
      const startPos = next.settings.startAtMiddle ? 30000 : 0;
      await startCurrentTrackPlayback(next.currentTrack.uri, startPos);
    }
  };

  const handleFreeSkipTrack = async () => {
    impactMedium();
    setGuessArtist('');
    setGuessTitle('');
    const next = skipTrackFree(gameState);
    onChangeState(next);
    if (next.currentTrack) {
      const startPos = next.settings.startAtMiddle ? 30000 : 0;
      await startCurrentTrackPlayback(next.currentTrack.uri, startPos);
    }
  };

  const handleReplayTurnNewTrack = async () => {
    if (!confirmReplay) {
      impactLight();
      setConfirmReplay(true);
      window.setTimeout(() => setConfirmReplay(false), 4000);
      return;
    }
    impactMedium();
    setConfirmReplay(false);
    setGuessArtist('');
    setGuessTitle('');
    setEditingYear(false);
    const next = replayTurnWithNewTrack(gameState);
    onChangeState(next);
    if (next.currentTrack) {
      const startPos = next.settings.startAtMiddle ? 30000 : 0;
      await startCurrentTrackPlayback(next.currentTrack.uri, startPos);
    }
  };

  const handleReturnToLastReveal = () => {
    impactMedium();
    stopAudio().catch(() => undefined);
    setEditingYear(false);
    setConfirmReplay(false);
    const next = returnToLastReveal(gameState);
    onChangeState(next);
  };

  const handleBuyFreeCard = () => {
    impactMedium();
    playSuccessChime();
    const next = buyFreeCardWithTokens(gameState);
    onChangeState(next);
    if (next.turnPhase === 'gameover') {
      playVictoryFanfare();
    } else if (next.turnPhase === 'ready') {
      vibrateYourTurn();
      playYourTurnAlert();
    }
  };

  const handleConfirmSlot = async () => {
    if (gameState.selectedSlotIndex === null) return;
    impactMedium();
    const next = confirmPlacement(gameState, gameState.selectedSlotIndex, {
      artist: guessArtist.trim(),
      title: guessTitle.trim(),
    });
    onChangeState(next);

    if (next.turnPhase === 'steal') {
      playStealAlert();
      const firstEligible = next.players.find(
        (p, idx) => idx !== next.currentPlayerIndex && p.tokens >= 1
      );
      setSelectedChallengerId(firstEligible?.id || null);
    } else if (next.turnPhase === 'reveal') {
      if (!keepPlayingOnReveal) {
        await stopAudio();
      }
      playCardFlip();
      if (next.revealOutcome?.activePlayerCorrect) {
        notifySuccess();
        playSuccessChime();
      } else {
        notifyError();
        playWrongBuzz();
      }
    }
  };

  const handleRevealFromSteal = async () => {
    impactMedium();
    if (!keepPlayingOnReveal) {
      await stopAudio();
    }
    const next = revealAndScore(gameState);
    onChangeState(next);
    playCardFlip();

    if (next.revealOutcome?.activePlayerCorrect || next.revealOutcome?.stealerPlayerId) {
      notifySuccess();
      playSuccessChime();
    } else {
      notifyError();
      playWrongBuzz();
    }
  };

  const handleNextTurn = () => {
    impactLight();
    setEditingYear(false);
    setSelectedChallengerId(null);
    setGuessArtist('');
    setGuessTitle('');
    const next = advanceTurn(gameState);
    onChangeState(next);
    if (next.turnPhase === 'gameover') {
      playVictoryFanfare();
      if (!isPlaying && next.currentTrack) {
        handleTogglePlay().catch(() => undefined);
      }
    } else {
      stopAudio().catch(() => undefined);
      if (next.turnPhase === 'ready') {
        vibrateYourTurn();
        playYourTurnAlert();
      }
    }
  };

  const handleSaveYearOverride = () => {
    if (!gameState.currentTrack) return;
    const parsed = Number.parseInt(yearInput, 10);
    if (Number.isNaN(parsed) || parsed < 1900 || parsed > 2030) return;

    setYearOverride(gameState.currentTrack.id, parsed);
    const next = overrideCurrentTrackYearOnReveal(gameState, parsed);
    onChangeState(next);
    setEditingYear(false);
  };

  const handleSelectDevice = (device: SpotifyDevice | null) => {
    if (activeSonosSpeaker) {
      pauseSonos(activeSonosSpeaker).catch(() => undefined);
    }
    if (!device) {
      setDevicePinMode('auto');
      setPreferredDeviceId(undefined);
      updateAppPrefs({ devicePinMode: 'auto', preferredDeviceId: undefined });
      return;
    }
    setDevicePinMode('manual');
    setPreferredDeviceId(device.id);
    updateAppPrefs({ devicePinMode: 'manual', preferredDeviceId: device.id });
    transferPlayback(device.id, false).catch(() => undefined);
    if (gameState.turnPhase === 'listening' && gameState.currentTrack) {
      startCurrentTrackPlayback(
        gameState.currentTrack.uri,
        gameState.settings.startAtMiddle ? 30000 : 0,
        null
      );
    }
  };

  const handleSelectPhoneMode = useCallback(
    (device?: SpotifyDevice) => {
      if (activeSonosSpeaker) {
        pauseSonos(activeSonosSpeaker).catch(() => undefined);
      }
      setDevicePinMode('phone');
      if (device?.id) {
        setPreferredDeviceId(device.id);
        pendingPhoneWakeRef.current = false;
        updateAppPrefs({ devicePinMode: 'phone', preferredDeviceId: device.id });
        if (gameState.turnPhase === 'listening' && gameState.currentTrack) {
          playTrack(
            gameState.currentTrack.uri,
            device.id,
            gameState.settings.startAtMiddle ? 30000 : 0,
            null,
            true
          )
            .then(() => {
              loadedTrackUriRef.current = gameState.currentTrack!.uri;
              setIsPlaying(true);
              setAudioError(null);
            })
            .catch((err) => {
              setAudioError(
                err instanceof Error
                  ? err.message
                  : 'Nem sikerült elindítani a dalt a telefonodon.'
              );
            });
        }
      } else {
        pendingPhoneWakeRef.current = true;
        updateAppPrefs({ devicePinMode: 'phone' });
      }
    },
    [
      activeSonosSpeaker,
      gameState.turnPhase,
      gameState.currentTrack,
      gameState.settings.startAtMiddle,
    ]
  );

  const handleActivatePhonePlayback = useCallback(async () => {
    setPhoneActivating(true);
    setAudioError(null);
    try {
      const res = await activateThisPhonePlayback({
        preferredDeviceId,
        allowColdLaunch: true,
      });
      if (res.status === 'ready') {
        handleSelectPhoneMode(res.device);
      } else if (res.status === 'launched') {
        handleSelectPhoneMode(undefined);
        setAudioError(
          'Megnyitottuk a Spotify-t az ébresztéshez — amint visszalépsz ide, automatikusan elindul!'
        );
      } else {
        setAudioError(res.reason);
      }
    } catch (err) {
      setAudioError(
        err instanceof Error
          ? err.message
          : 'Nem sikerült felébreszteni a telefonod Spotify-ját.'
      );
    } finally {
      setPhoneActivating(false);
    }
  }, [preferredDeviceId, handleSelectPhoneMode]);

  useEffect(() => {
    const completePendingWake = async () => {
      if (!pendingPhoneWakeRef.current) return;
      pendingPhoneWakeRef.current = false;
      const res = await activateThisPhonePlayback({
        preferredDeviceId,
        allowColdLaunch: false,
      });
      if (res.status === 'ready') {
        handleSelectPhoneMode(res.device);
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
  }, [preferredDeviceId, handleSelectPhoneMode]);

  const handleSelectSonosSpeaker = (speaker: LocalSonosSpeaker) => {
    if (devicePinMode !== 'sonos-local') {
      pausePlayback(activeDeviceId).catch(() => undefined);
    }
    setDevicePinMode('sonos-local');
    setSelectedSonosSpeaker(speaker);
    updateAppPrefs({
      devicePinMode: 'sonos-local',
      selectedSonosSpeaker: speaker,
    });
    if (gameState.turnPhase === 'listening' && gameState.currentTrack) {
      startCurrentTrackPlayback(
        gameState.currentTrack.uri,
        gameState.settings.startAtMiddle ? 30000 : 0,
        speaker
      );
    }
  };

  if (gameState.turnPhase === 'gameover') {
    const winner =
      gameState.players.find((p) => p.id === gameState.winnerId) ||
      gameState.players[0];
    const sorted = [...gameState.players].sort(
      (a, b) => b.timeline.length - a.timeline.length
    );

    return (
      <div className="pt-safe pb-safe mx-auto flex min-h-screen w-full max-w-md flex-col justify-between px-5 py-6">
        <Confetti />

        <div className="mt-6 flex flex-col items-center text-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-[#FFB800] to-[#FF2E93] shadow-2xl glow-gold">
            <Trophy className="h-10 w-10 text-white" />
          </div>
          <p className="mt-4 text-xs font-extrabold uppercase tracking-widest text-[#FFB800]">
            Győztes!
          </p>
          <h2 className="mt-1 text-3xl font-black text-white">
            {winner.emoji} {winner.name}
          </h2>
          <p className="mt-1 text-sm text-white/70">
            {winner.timeline.length} kártyával megnyerte a Faaaaamilyster partit!
          </p>
          {gameState.currentTrack && (
            <div className="mt-3 flex max-w-full items-center gap-2.5 rounded-full border border-[#FFB800]/35 bg-[#1A1230]/90 px-3.5 py-2 text-xs shadow-lg">
              <span className="truncate font-bold text-white/90">
                🎵 {gameState.currentTrack.title} — {gameState.currentTrack.artists}
              </span>
              <button
                type="button"
                onClick={() => handleTogglePlay().catch(() => undefined)}
                aria-label={
                  isPlaying
                    ? 'Győztes dal szüneteltetése'
                    : 'Győztes dal lejátszása'
                }
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1DB954] text-black active:scale-90"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="h-3.5 w-3.5 translate-x-0.5 fill-current" />
                )}
              </button>
            </div>
          )}
        </div>

        <div className="my-5 flex-1 space-y-4 overflow-y-auto">
          <div className="space-y-2.5">
            {sorted.map((p, idx) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#1A1230] px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <span className="text-sm font-black text-white/45">
                    #{idx + 1}
                  </span>
                  <span className="text-2xl">{p.emoji}</span>
                  <span className="text-sm font-extrabold text-white">{p.name}</span>
                </div>
                <span className="text-sm font-black text-[#FFB800]">
                  {p.timeline.length} kártya
                </span>
              </div>
            ))}
          </div>

          <MatchAwardsPanel
            players={gameState.players}
            roundHistory={gameState.roundHistory}
          />
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              stopAudio().catch(() => undefined);
              onPlayAgainSameSetup();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-sm font-black text-white shadow-xl active:scale-[0.98]"
          >
            <RotateCcw className="h-4 w-4" />
            Új játék ugyanezzel a csapattal
          </button>
          <button
            type="button"
            onClick={() => {
              stopAudio().catch(() => undefined);
              onExitToHome();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 py-3.5 text-sm font-bold text-white/80 active:scale-[0.98]"
          >
            <Home className="h-4 w-4" />
            Vissza a főmenübe
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-hidden px-4 py-3">
      <StealPopBanner
        active={gameState.turnPhase === 'steal'}
        triggerKey={`${gameState.roundNumber}-${activePlayer.id}-single-steal`}
        text={stealLabel}
        themeId={effectiveTheme}
      />
      {/* Top HUD */}
      <header className="flex items-center justify-between gap-2 pb-3">
        <button
          type="button"
          onClick={() => {
            stopAudio();
            onExitToHome();
          }}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80"
          aria-label="Főmenü"
        >
          <Home className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 rounded-full border border-white/15 bg-[#1A1230] px-3 py-1.5">
          <span className="text-base">{activePlayer.emoji}</span>
          <span className="max-w-[110px] truncate text-xs font-extrabold text-white">
            {activePlayer.name}
          </span>
          <span className="text-[11px] font-bold text-[#FFB800]">
            {activePlayer.timeline.length}/{gameState.settings.targetCards}
          </span>
          {gameState.settings.enableTokens && (
            <span className="text-[11px] font-bold text-cyan-300">
              🪙{activePlayer.tokens}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!isDemo && (
            <button
              type="button"
              onClick={() => setShowDevicePicker(true)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-[#1DB954]"
              aria-label="Spotify eszköz"
            >
              <Smartphone className="h-4 w-4" />
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80"
              aria-label="Beállítások és témák"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowScoreboard(true)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-[#FFB800]"
            aria-label="Tabella"
          >
            <Trophy className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main phase body */}
      <main className="flex flex-1 flex-col justify-between gap-4 pb-2">
        {gameState.turnPhase === 'ready' && (
          <div
            key={`single-turn-${gameState.roundNumber}-${activePlayer.id}`}
            className="animate-turn-screen-slide-in flex flex-1 flex-col justify-between py-2"
          >
            <div
              className="overflow-hidden rounded-3xl border text-center shadow-2xl"
              style={{
                borderColor: `${activePlayer.color}88`,
                background: `linear-gradient(155deg, ${activePlayer.color}2A, #1A1230 70%)`,
                boxShadow: `0 0 32px ${activePlayer.color}40`,
              }}
            >
              <div
                className="px-4 py-1.5 text-[11px] font-black uppercase tracking-widest text-[#0E0A1A]"
                style={{
                  background: `linear-gradient(90deg, ${activePlayer.color}, #FFB800)`,
                }}
              >
                Következő játékos • Add át a telefont!
              </div>
              <div className="p-6">
                <p className="text-xs font-extrabold uppercase tracking-widest text-white/60">
                  {gameState.roundNumber}. kör
                </p>
                <div className="animate-turn-avatar-hop my-4 text-6xl">
                  {activePlayer.emoji}
                </div>
                <h2 className="text-2xl font-black text-white">
                  {activePlayer.name} következik!
                </h2>
                <p className="mt-1 text-xs text-white/65">
                  Add át neki a telefont, majd indítsátok a következő dalt.
                </p>

                <div className="mt-5 flex justify-center gap-3 text-xs font-bold">
                  <span className="rounded-full bg-white/10 px-3 py-1.5 text-white">
                    🃏 {activePlayer.timeline.length} / {gameState.settings.targetCards} kártya
                  </span>
                  {gameState.settings.enableTokens && (
                    <span className="rounded-full bg-[#FFB800]/20 px-3 py-1.5 text-[#FFB800]">
                      🪙 {formatTokenCount(activePlayer.tokens)} zseton
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-white/50">
                Jelenlegi idővonalad
              </p>
              <Timeline
                timeline={activePlayer.timeline}
                mode="preview"
                selectedSlotIndex={null}
              />
            </div>

            <div className="space-y-2.5">
              {gameState.lastRevealSnapshot && (
                <button
                  type="button"
                  onClick={handleReturnToLastReveal}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#FFB800]/40 bg-[#FFB800]/10 py-2.5 text-xs font-extrabold text-[#FFB800] active:scale-[0.98]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Visszalépés az előző felfedéshez (bónusz zsetonhoz)
                </button>
              )}

              {gameState.settings.allowBuyCardWithTokens === true &&
                gameState.settings.enableTokens &&
                activePlayer.tokens >= 3 && (
                  <button
                    type="button"
                    onClick={handleBuyFreeCard}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#FFB800]/60 bg-[#FFB800]/15 py-3 text-sm font-extrabold text-[#FFB800] active:scale-[0.98]"
                >
                  <Sparkles className="h-4 w-4" />
                  3 zseton → Ingyen kártya az idővonalra!
                </button>
              )}

              <button
                type="button"
                onClick={handleDrawAndPlay}
                className="animate-turn-cta-pulse flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-base font-black text-white shadow-xl active:scale-[0.98]"
              >
                Dal indítása 🎵
              </button>
            </div>
          </div>
        )}

        {gameState.turnPhase === 'listening' && (
          <div className="flex flex-1 flex-col justify-between gap-4">
            {turnTimerSeconds > 0 && (
              <PhaseCountdownBar
                remainingMs={turnTimerSeconds * 1000}
                totalMs={turnTimerSeconds * 1000}
                phaseKey={`single-listening-${gameState.roundNumber}`}
                label="Tippelési idő"
                onExpire={() => {
                  const slot =
                    gameState.selectedSlotIndex ??
                    Math.floor(activePlayer.timeline.length / 2);
                  const next = confirmPlacement(gameState, slot, {
                    artist: guessArtist.trim(),
                    title: guessTitle.trim(),
                  });
                  onChangeState(next);
                  if (next.turnPhase === 'steal') {
                    playStealAlert();
                    const firstEligible = next.players.find(
                      (p, idx) => idx !== next.currentPlayerIndex && p.tokens >= 1
                    );
                    setSelectedChallengerId(firstEligible?.id || null);
                  } else if (next.turnPhase === 'reveal') {
                    if (!keepPlayingOnReveal) stopAudio().catch(() => undefined);
                    playCardFlip();
                  }
                }}
              />
            )}

            <VinylPlayer
              isPlaying={isPlaying}
              isLoading={isAudioLoading}
              isDemoMode={isDemo}
              themeId={effectiveTheme}
              errorMessage={audioError}
              onTogglePlay={handleTogglePlay}
              onRestart={handleRestartTrack}
              onSeekDelta={handleSeekDelta}
              isPhoneMode={devicePinMode === 'phone'}
              phoneActivating={phoneActivating}
              onActivatePhonePlayback={
                !isDemo ? handleActivatePhonePlayback : undefined
              }
              onOpenDevicePicker={
                !isDemo ? () => setShowDevicePicker(true) : undefined
              }
            />

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-white/70">
                  Hová illik az idővonaladon?
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleFreeSkipTrack}
                    className="inline-flex items-center gap-1 rounded-full border border-[#00E5FF]/35 bg-[#00E5FF]/10 px-2.5 py-1 text-[11px] font-bold text-cyan-200 active:scale-95"
                  >
                    <SkipForward className="h-3 w-3" />
                    Másik dal (ingyen)
                  </button>
                  {gameState.settings.enableTokens && activePlayer.tokens >= 1 && (
                    <button
                      type="button"
                      onClick={handleSkipTrack}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-cyan-300 active:scale-95"
                    >
                      <SkipForward className="h-3 w-3" />
                      Csere (1 🪙)
                    </button>
                  )}
                </div>
              </div>

              <Timeline
                timeline={activePlayer.timeline}
                mode="place"
                selectedSlotIndex={gameState.selectedSlotIndex}
                onSelectSlot={(slotIdx) => {
                  impactLight();
                  onChangeState({ ...gameState, selectedSlotIndex: slotIdx });
                }}
              />
            </div>

            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#1A1230]/80 p-2.5">
              <p className="text-[11px] font-bold text-white/65">
                Bónusz tipp (opcionális, +1 🪙 ha mindkettő jó):
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={guessArtist}
                  maxLength={50}
                  onChange={(e) => setGuessArtist(e.target.value)}
                  placeholder="Előadó..."
                  className="w-full rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs font-semibold text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                />
                <input
                  type="text"
                  value={guessTitle}
                  maxLength={60}
                  onChange={(e) => setGuessTitle(e.target.value)}
                  placeholder="Dal címe..."
                  className="w-full rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs font-semibold text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                />
              </div>
            </div>

            <button
              key="single-confirm-slot"
              type="button"
              disabled={gameState.selectedSlotIndex === null}
              onClick={handleConfirmSlot}
              className="glow-pink flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-base font-black text-white shadow-xl transition active:scale-[0.98] disabled:opacity-35"
            >
              <Check className="h-5 w-5" />
              Ide rakom! (Véglegesítés)
            </button>
          </div>
        )}

        {gameState.turnPhase === 'steal' && (
          <div className="flex flex-1 flex-col justify-between gap-4">
            {stealTimerSeconds > 0 && (
              <PhaseCountdownBar
                remainingMs={stealTimerSeconds * 1000}
                totalMs={stealTimerSeconds * 1000}
                phaseKey={`single-steal-${gameState.roundNumber}`}
                label="Lopási idő"
                onExpire={() => {
                  handleRevealFromSteal().catch(() => undefined);
                }}
              />
            )}

            <div className="rounded-3xl border border-[#00E5FF]/40 bg-[#00E5FF]/10 p-4 text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#00E5FF]/20 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-[#00E5FF]">
                <Zap className="h-3.5 w-3.5" />
                {stealLabel}
              </div>
              <p className="mt-2 text-sm font-bold text-white">
                Szerinted {activePlayer.name} elrontotta? Válassz ki egy játékost és bökj egy másik helyre (1 🪙)!
              </p>

              {/* Challenger selector */}
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {gameState.players
                  .filter(
                    (p, idx) =>
                      idx !== gameState.currentPlayerIndex && p.tokens >= 1
                  )
                  .map((p) => {
                    const isSelected = selectedChallengerId === p.id;
                    const hasPlaced = gameState.stealAttempts.some(
                      (a) => a.playerId === p.id
                    );
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          impactLight();
                          setSelectedChallengerId(p.id);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition ${
                          isSelected
                            ? 'border-[#00E5FF] bg-[#00E5FF] text-[#0E0A1A]'
                            : hasPlaced
                              ? 'border-[#00E5FF]/60 bg-[#00E5FF]/20 text-cyan-200'
                              : 'border-white/15 bg-white/5 text-white/80'
                        }`}
                      >
                        <span>{p.emoji}</span>
                        <span>{p.name}</span>
                        <span className="opacity-75">🪙{p.tokens}</span>
                      </button>
                    );
                  })}
              </div>
            </div>

            <Timeline
              timeline={activePlayer.timeline}
              mode="steal"
              selectedSlotIndex={gameState.selectedSlotIndex}
              activePlayerName={activePlayer.name}
              stealAttempts={gameState.stealAttempts}
              players={gameState.players}
              activeChallengerId={selectedChallengerId}
              onSelectSlot={(slotIdx) => {
                if (!selectedChallengerId) return;
                impactLight();
                onChangeState(
                  toggleStealAttempt(gameState, selectedChallengerId, slotIdx)
                );
              }}
            />

            <button
              key="single-reveal-steal"
              type="button"
              disabled={!stealRevealUnlocked}
              onClick={handleRevealFromSteal}
              className="glow-gold flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FFB800] to-[#FF2E93] py-4 text-base font-black text-white shadow-xl active:scale-[0.98] disabled:opacity-55"
            >
              {!stealRevealUnlocked
                ? '⏳ Lopási kör nyitva...'
                : 'Felfedés! 🃏'}
              {stealRevealUnlocked &&
                gameState.stealAttempts.length > 0 &&
                ` (${gameState.stealAttempts.length} lopás)`}
            </button>
          </div>
        )}

        {gameState.turnPhase === 'reveal' &&
          gameState.currentTrack &&
          gameState.revealOutcome && (
            <div className="flex flex-1 flex-col justify-between gap-4">
              {/* Verdict Banner */}
              <div
                className={`rounded-2xl border p-3.5 text-center text-sm font-extrabold ${
                  gameState.revealOutcome.activePlayerCorrect
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                    : gameState.revealOutcome.stealerPlayerId
                      ? 'border-[#00E5FF]/50 bg-[#00E5FF]/20 text-cyan-100'
                      : 'border-rose-400/40 bg-rose-500/15 text-rose-100'
                }`}
              >
                {gameState.revealOutcome.activePlayerCorrect &&
                  `🎉 Helyes! A kártya ${activePlayer.name} idővonalára került!`}
                {!gameState.revealOutcome.activePlayerCorrect &&
                  gameState.revealOutcome.stealerPlayerId &&
                  `⚡ LOPÁS! ${
                    gameState.players.find(
                      (p) => p.id === gameState.revealOutcome?.stealerPlayerId
                    )?.name
                  } elvitte a kártyát!`}
                {!gameState.revealOutcome.activePlayerCorrect &&
                  !gameState.revealOutcome.stealerPlayerId &&
                  '😅 Sajnos nem talált — a kártya kikerült a játékból.'}
              </div>

              <RevealCard
                track={gameState.currentTrack}
                isPlaying={isPlaying}
                isAudioLoading={isAudioLoading}
                onTogglePlay={handleTogglePlay}
              />

              {gameState.revealOutcome.stealTokenRefunded && (
                <p className="text-center text-xs font-extrabold text-[#00E5FF]">
                  🪙 Sikeres lopás — a felhasznált zseton visszajárt!
                </p>
              )}

              {gameState.currentGuess && (
                <div className="rounded-2xl border border-[#FFB800]/35 bg-[#FFB800]/10 px-4 py-2.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-extrabold text-[#FFB800]">
                      ✍️ {activePlayer.name} tippje:
                    </p>
                    {gameState.revealOutcome.autoGuessResult?.bothMatched && (
                      <span className="rounded-full bg-[#1DB954]/25 px-2 py-0.5 text-[10px] font-black text-[#1DB954]">
                        🎯 Telitalálat!{' '}
                        {gameState.revealOutcome.bonusTokenAwarded
                          ? '+1 🪙'
                          : 'Max 🪙'}
                      </span>
                    )}
                  </div>
                  <p className="font-bold text-white">
                    {gameState.currentGuess.artist || '—'} —{' '}
                    {gameState.currentGuess.title || '—'}
                  </p>
                  {gameState.revealOutcome.autoGuessResult && (
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                      <span
                        className={`rounded-full px-2 py-0.5 ${
                          gameState.revealOutcome.autoGuessResult.artistMatched
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-white/10 text-white/55'
                        }`}
                      >
                        Előadó:{' '}
                        {gameState.revealOutcome.autoGuessResult.artistMatched
                          ? '✓'
                          : '✗'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 ${
                          gameState.revealOutcome.autoGuessResult.titleMatched
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-white/10 text-white/55'
                        }`}
                      >
                        Cím:{' '}
                        {gameState.revealOutcome.autoGuessResult.titleMatched
                          ? '✓'
                          : '✗'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Bonus token & Year fix */}
              <div className="space-y-2.5">
                {gameState.settings.enableTokens &&
                  gameState.settings.allowEveryoneGuess && (
                    <div className="space-y-2 rounded-2xl border border-[#FFB800]/35 bg-[#1A1230]/90 p-3">
                      <p className="text-[11px] font-extrabold text-[#FFB800]">
                        ✍️ Mindenki tippelhet — bónusz zseton (limit nélkül):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {gameState.players.map((p) => {
                          const outcome =
                            gameState.revealOutcome?.playerGuessOutcomes?.[p.id];
                          const delta =
                            outcome?.bonusTokenDelta ??
                            (outcome?.bonusTokenAwarded ? 1 : 0);
                          return (
                            <div
                              key={p.id}
                              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2 py-1 text-xs font-bold text-white"
                            >
                              <span>{p.emoji}</span>
                              <span>{p.name}</span>
                              {gameState.settings.allowHalfTokensForPartialGuess && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    impactLight();
                                    onChangeState(
                                      toggleBonusTokenOnReveal(
                                        gameState,
                                        p.id,
                                        0.5
                                      )
                                    );
                                  }}
                                  className={`rounded-lg border px-1.5 py-0.5 text-[10px] font-black transition active:scale-95 ${
                                    delta === 0.5
                                      ? 'border-[#FFB800] bg-[#FFB800]/25 text-[#FFB800]'
                                      : 'border-white/15 bg-white/10 text-white/80'
                                  }`}
                                >
                                  +0,5
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  impactLight();
                                  onChangeState(
                                    toggleBonusTokenOnReveal(gameState, p.id, 1)
                                  );
                                }}
                                className={`rounded-lg border px-1.5 py-0.5 text-[10px] font-black transition active:scale-95 ${
                                  delta >= 1
                                    ? 'border-[#FFB800] bg-[#FFB800]/25 text-[#FFB800]'
                                    : 'border-white/15 bg-white/10 text-white/80'
                                }`}
                              >
                                {delta >= 1 ? '✓ +1 🪙' : '+1 🪙'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {gameState.settings.enableTokens &&
                  !gameState.settings.allowEveryoneGuess &&
                  (activePlayer.tokens < MAX_TOKENS ||
                    gameState.revealOutcome.bonusTokenAwarded) && (
                    <button
                      type="button"
                      onClick={() => {
                        impactLight();
                        onChangeState(toggleBonusTokenOnReveal(gameState));
                      }}
                      className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-3 text-xs font-extrabold transition ${
                        gameState.revealOutcome.bonusTokenAwarded
                          ? 'border-[#FFB800] bg-[#FFB800]/25 text-[#FFB800]'
                          : 'border-white/15 bg-white/5 text-white/85'
                      }`}
                    >
                      <Sparkles className="h-4 w-4" />
                      {gameState.revealOutcome.bonusTokenAwarded
                        ? 'Bónusz zseton megadva (+1 🪙) — visszavonás'
                        : 'Előadó + cím is megvolt! (+1 🪙)'}
                    </button>
                  )}

                {gameState.turnStartSnapshot && (
                  <button
                    type="button"
                    onClick={handleReplayTurnNewTrack}
                    className={`flex w-full items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-xs font-extrabold transition active:scale-[0.98] ${
                      confirmReplay
                        ? 'border-[#00E5FF] bg-[#00E5FF] text-[#0E0A1A]'
                        : 'border-[#00E5FF]/35 bg-[#00E5FF]/10 text-cyan-200'
                    }`}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {confirmReplay
                      ? 'Biztos új dallal újrajátszátok?'
                      : 'Kör újrajátszása új dallal'}
                  </button>
                )}

                {!editingYear ? (
                  <button
                    type="button"
                    onClick={() => {
                      setYearInput(String(gameState.currentTrack?.year || ''));
                      setEditingYear(true);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-white/50 hover:text-white/80"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Évszám nem stimmel? Javítás (újraszámolja a kört)
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-[#1A1230] p-2.5">
                    <input
                      type="number"
                      min={1900}
                      max={2030}
                      value={yearInput}
                      onChange={(e) => setYearInput(e.target.value)}
                      className="w-24 rounded-xl border border-white/20 bg-[#0E0A1A] px-3 py-2 text-center text-sm font-black text-[#FFB800]"
                    />
                    <button
                      type="button"
                      onClick={handleSaveYearOverride}
                      className="flex-1 rounded-xl bg-cyan-400 py-2 text-xs font-black text-[#0E0A1A]"
                    >
                      Mentés & újraszámolás
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingYear(false)}
                      className="rounded-xl bg-white/10 px-3 py-2 text-xs text-white/70"
                    >
                      Mégse
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleNextTurn}
                className="glow-pink flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-base font-black text-white shadow-xl active:scale-[0.98]"
              >
                {gameState.players.some(
                  (p) => p.timeline.length >= gameState.settings.targetCards
                )
                  ? 'Eredményhirdetés 🏆'
                  : 'Következő kör'}
                <ArrowRight className="h-5 w-5" />
              </button>
            </div>
          )}
      </main>

      <ScoreboardModal
        isOpen={showScoreboard}
        players={gameState.players}
        currentPlayerId={activePlayer.id}
        targetCards={gameState.settings.targetCards}
        enableTokens={gameState.settings.enableTokens}
        onClose={() => setShowScoreboard(false)}
      />

      <DevicePicker
        isOpen={showDevicePicker}
        devicePinMode={devicePinMode}
        selectedDeviceId={preferredDeviceId}
        selectedSonosSpeaker={selectedSonosSpeaker}
        onSelectDevice={handleSelectDevice}
        onSelectPhoneMode={handleSelectPhoneMode}
        onSelectSonosSpeaker={handleSelectSonosSpeaker}
        onClose={() => setShowDevicePicker(false)}
      />
    </div>
  );
}
