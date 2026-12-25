import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Home,
  SkipForward,
  Smartphone,
  Timer,
} from 'lucide-react';
import type {
  AppThemeId,
  GameSettings,
  SpotifyDevice,
  Track,
} from '../types/game';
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
  updateAppPrefs,
  type DevicePinMode,
} from '../services/storage';
import { impactLight, impactMedium } from '../utils/haptics';
import { shuffleArray } from '../utils/shuffle';
import {
  playCardFlip,
  startDemoSynthGroove,
  stopDemoSynthGroove,
} from '../utils/soundEffects';
import { DevicePicker } from './DevicePicker';
import { RevealCard } from './RevealCard';
import { VinylPlayer } from './VinylPlayer';

interface DjModeScreenProps {
  tracks: Track[];
  settings: GameSettings;
  effectiveTheme?: AppThemeId;
  onExit: () => void;
}

export function DjModeScreen({
  tracks,
  settings,
  effectiveTheme = 'neon',
  onExit,
}: DjModeScreenProps) {
  const [deck, setDeck] = useState<Track[]>(() => shuffleArray(tracks));
  const [cursor, setCursor] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [history, setHistory] = useState<Track[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const loadedTrackUriRef = useRef<string | null>(null);
  const playbackSeqRef = useRef(0);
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

  const [timerSetting, setTimerSetting] = useState<0 | 30 | 60>(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const currentTrack = useMemo(() => deck[cursor] || tracks[0], [deck, cursor, tracks]);
  const isDemo = settings.isDemoMode;

  useEffect(() => {
    return () => {
      stopDemoSynthGroove();
      if (!isDemo) {
        pausePlayback(activeDeviceId, activeSonosSpeaker).catch(() => undefined);
      }
    };
  }, [isDemo, activeDeviceId, activeSonosSpeaker]);

  const startTrack = useCallback(
    async (
      track: Track,
      offsetMs: number,
      sonosOverride?: LocalSonosSpeaker | null
    ) => {
      setAudioError(null);
      if (timerSetting > 0) {
        setSecondsLeft(timerSetting);
      } else {
        setSecondsLeft(null);
      }

      if (isDemo) {
        startDemoSynthGroove(track.year);
        setIsPlaying(true);
        return;
      }

      const seq = ++playbackSeqRef.current;
      loadedTrackUriRef.current = null;
      const targetSonos =
        sonosOverride !== undefined ? sonosOverride : activeSonosSpeaker;
      setIsLoading(true);
      try {
        await playTrack(
          track.uri,
          activeDeviceId,
          offsetMs,
          targetSonos,
          preferPhoneMode
        );
        if (seq !== playbackSeqRef.current) return;
        loadedTrackUriRef.current = track.uri;
        setIsPlaying(true);
      } catch (err) {
        if (seq !== playbackSeqRef.current) return;
        loadedTrackUriRef.current = null;
        setIsPlaying(false);
        setAudioError(
          err instanceof Error
            ? err.message
            : 'Nem sikerült elindítani a dalt a Spotify-on.'
        );
      } finally {
        if (seq === playbackSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [isDemo, activeDeviceId, activeSonosSpeaker, preferPhoneMode, timerSetting]
  );

  useEffect(() => {
    if (currentTrack) {
      startTrack(currentTrack, settings.startAtMiddle ? 30000 : 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, deck]);

  // Optional countdown timer
  useEffect(() => {
    if (!isPlaying || secondsLeft === null || secondsLeft <= 0 || revealed) {
      return;
    }
    const id = window.setTimeout(() => {
      setSecondsLeft((s) => (s !== null ? Math.max(0, s - 1) : null));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [isPlaying, secondsLeft, revealed]);

  useEffect(() => {
    if (secondsLeft === 0 && isPlaying && !revealed) {
      setIsPlaying(false);
      if (isDemo) {
        stopDemoSynthGroove();
      } else {
        pausePlayback(activeDeviceId, activeSonosSpeaker).catch(() => undefined);
      }
    }
  }, [secondsLeft, isPlaying, revealed, isDemo, activeDeviceId, activeSonosSpeaker]);

  const handleTogglePlay = async () => {
    if (!currentTrack) return;
    impactLight();
    if (isDemo) {
      if (isPlaying) {
        stopDemoSynthGroove();
        setIsPlaying(false);
      } else {
        startDemoSynthGroove(currentTrack.year);
        setIsPlaying(true);
      }
      return;
    }

    setIsLoading(true);
    try {
      if (isPlaying) {
        await pausePlayback(activeDeviceId, activeSonosSpeaker);
        setIsPlaying(false);
      } else if (loadedTrackUriRef.current === currentTrack.uri) {
        await resumePlayback(activeDeviceId, activeSonosSpeaker, preferPhoneMode);
        setIsPlaying(true);
      } else {
        await startTrack(currentTrack, settings.startAtMiddle ? 30000 : 0);
      }
    } catch {
      await startTrack(currentTrack, settings.startAtMiddle ? 30000 : 0);
    } finally {
      setIsLoading(false);
    }
  };

  const handleReveal = () => {
    impactMedium();
    playCardFlip();
    setRevealed(true);
    if (currentTrack && !history.some((h) => h.id === currentTrack.id)) {
      setHistory((prev) => [currentTrack, ...prev]);
    }
  };

  const handleNext = () => {
    impactMedium();
    setRevealed(false);
    if (cursor + 1 >= deck.length) {
      setDeck(shuffleArray(tracks));
      setCursor(0);
    } else {
      setCursor((c) => c + 1);
    }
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
    if (currentTrack) {
      startTrack(currentTrack, settings.startAtMiddle ? 30000 : 0, null);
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
        if (currentTrack) {
          playTrack(
            currentTrack.uri,
            device.id,
            settings.startAtMiddle ? 30000 : 0,
            null,
            true
          )
            .then(() => {
              loadedTrackUriRef.current = currentTrack.uri;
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
    [activeSonosSpeaker, currentTrack, settings.startAtMiddle]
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
    if (currentTrack) {
      startTrack(currentTrack, settings.startAtMiddle ? 30000 : 0, speaker);
    }
  };

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-screen w-full max-w-md flex-col px-4 py-3">
      {/* Header */}
      <header className="flex items-center justify-between pb-3">
        <button
          type="button"
          onClick={() => {
            stopDemoSynthGroove();
            if (!isDemo)
              pausePlayback(activeDeviceId, activeSonosSpeaker).catch(
                () => undefined
              );
            onExit();
          }}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80"
        >
          <Home className="h-4 w-4" />
        </button>

        <div className="rounded-full border border-white/15 bg-[#1A1230] px-3.5 py-1.5 text-xs font-extrabold text-white">
          🎧 DJ mód • {cursor + 1} / {deck.length}
        </div>

        {!isDemo ? (
          <button
            type="button"
            onClick={() => setShowDevicePicker(true)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-[#1DB954]"
          >
            <Smartphone className="h-4 w-4" />
          </button>
        ) : (
          <div className="w-9" />
        )}
      </header>

      {/* Timer selector */}
      <div className="mb-3 flex items-center justify-between rounded-2xl border border-white/10 bg-[#1A1230] px-3 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-bold text-white/70">
          <Timer className="h-4 w-4 text-[#00E5FF]" />
          Időzítő:
          {secondsLeft !== null && (
            <strong className="ml-1 text-[#FFB800]">{secondsLeft} mp</strong>
          )}
        </span>
        <div className="flex gap-1.5">
          {([0, 30, 60] as const).map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => {
                setTimerSetting(sec);
                setSecondsLeft(sec > 0 ? sec : null);
              }}
              className={`rounded-lg px-2.5 py-1 font-bold ${
                timerSetting === sec
                  ? 'bg-[#00E5FF] text-[#0E0A1A]'
                  : 'bg-white/10 text-white/75'
              }`}
            >
              {sec === 0 ? 'Ki' : `${sec}s`}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-4 pb-2">
        <VinylPlayer
          isPlaying={isPlaying}
          isLoading={isLoading}
          isDemoMode={isDemo}
          themeId={effectiveTheme}
          errorMessage={audioError}
          onTogglePlay={handleTogglePlay}
          onRestart={() => currentTrack && startTrack(currentTrack, 0)}
          onSeekDelta={async (delta) => {
            if (isDemo) return;
            const pos = (await getPlaybackPositionMs(activeSonosSpeaker)) ?? 30000;
            await seekPlayback(
              Math.max(0, pos + delta),
              activeDeviceId,
              activeSonosSpeaker
            );
          }}
          isPhoneMode={devicePinMode === 'phone'}
          phoneActivating={phoneActivating}
          onActivatePhonePlayback={
            !isDemo ? handleActivatePhonePlayback : undefined
          }
          onOpenDevicePicker={!isDemo ? () => setShowDevicePicker(true) : undefined}
        />

        {revealed && currentTrack ? (
          <RevealCard track={currentTrack} />
        ) : (
          <div className="flex min-h-[160px] flex-col items-center justify-center rounded-3xl border border-dashed border-white/15 bg-white/[0.03] p-6 text-center">
            <p className="text-sm font-bold text-white/80">
              A dal címe és éve rejtve van
            </p>
            <p className="mt-1 text-xs text-white/50">
              Ha készen álltok, koppints a Felfedés gombra!
            </p>
          </div>
        )}

        <div className="space-y-2.5">
          {!revealed ? (
            <button
              type="button"
              onClick={handleReveal}
              className="glow-gold flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FFB800] to-[#FF2E93] py-4 text-base font-black text-white shadow-xl active:scale-[0.98]"
            >
              <Eye className="h-5 w-5" />
              Felfedés!
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNext}
              className="glow-pink flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-base font-black text-white shadow-xl active:scale-[0.98]"
            >
              <SkipForward className="h-5 w-5" />
              Következő dal
            </button>
          )}

          {/* History drawer */}
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-[#1A1230] px-4 py-2.5 text-xs font-bold text-white/75"
          >
            <span>Eddig felfedett dalok ({history.length})</span>
            {showHistory ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {showHistory && history.length > 0 && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-2xl border border-white/10 bg-[#140E26] p-3">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate text-white/85">
                    {h.artists} – {h.title}
                  </span>
                  <span className="shrink-0 font-black text-[#FFB800]">
                    {h.year}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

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
