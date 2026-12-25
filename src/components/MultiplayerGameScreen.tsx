import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Edit3,
  Eye,
  Home,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  SkipForward,
  Smartphone,
  Sparkles,
  Trophy,
  UserPlus,
  Wifi,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { AppThemeId } from '../types/game';
import { formatTokenCount, MAX_PLAYERS, MAX_TOKENS } from '../game/engine';
import type { GuestConnectionStatus } from '../multiplayer/guestController';
import type {
  ClientAction,
  PublicGameState,
  ReactionEvent,
} from '../multiplayer/protocol';
import { resolveStealBannerTextForClient } from '../theme/themes';
import { impactLight, impactMedium, notifyError, notifySuccess, vibrateYourTurn } from '../utils/haptics';
import {
  playCardFlip,
  playStealAlert,
  playSuccessChime,
  playVictoryFanfare,
  playWrongBuzz,
  playYourTurnAlert,
} from '../utils/soundEffects';
import { Confetti } from './Confetti';
import { FloatingReactionsOverlay, ReactionPickerBar } from './FloatingReactions';
import { MatchAwardsPanel } from './MatchAwardsPanel';
import { PhaseCountdownBar } from './PhaseCountdownBar';
import { RevealCard } from './RevealCard';
import { ScoreboardModal } from './ScoreboardModal';
import { Timeline } from './Timeline';
import { StealPopBanner, TurnMarqueeRibbon, TurnSpotlightOverlay } from './TurnSpotlightOverlay';
import { VinylPlayer } from './VinylPlayer';

interface MultiplayerGameScreenProps {
  isHost: boolean;
  myClientId: string;
  publicState: PublicGameState;
  connectionStatus: GuestConnectionStatus | 'host';
  effectiveTheme?: AppThemeId;
  localTheme?: AppThemeId;
  errorToast: string | null;
  reactions?: ReactionEvent[];
  onAction: (action: ClientAction) => void;
  onOpenDevicePicker?: () => void;
  isPhoneMode?: boolean;
  phoneActivating?: boolean;
  onActivatePhonePlayback?: () => void;
  onOpenSettings?: () => void;
  onReconnect?: () => void;
  onPlayAgain?: () => void;
  onMinimizeToHome: () => void;
  onExit: () => void;
}

export function MultiplayerGameScreen({
  isHost,
  myClientId,
  publicState,
  connectionStatus,
  effectiveTheme = 'neon',
  localTheme = effectiveTheme,
  errorToast,
  reactions = [],
  onAction,
  onOpenDevicePicker,
  isPhoneMode = false,
  phoneActivating = false,
  onActivatePhonePlayback,
  onOpenSettings,
  onReconnect,
  onPlayAgain,
  onMinimizeToHome,
  onExit,
}: MultiplayerGameScreenProps) {
  const [pendingSlotIndex, setPendingSlotIndex] = useState<number | null>(null);
  const [guessArtist, setGuessArtist] = useState('');
  const [guessTitle, setGuessTitle] = useState('');
  const [guessSaved, setGuessSaved] = useState(false);
  const guessDebounceRef = useRef<number | null>(null);
  const [viewMode, setViewMode] = useState<'active' | 'mine'>('active');
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [editingYear, setEditingYear] = useState(false);
  const [yearInput, setYearInput] = useState('');
  const [starterCounts, setStarterCounts] = useState<Record<string, number>>({});
  const [joinModes, setJoinModes] = useState<Record<string, 'new' | 'replace'>>({});
  const [replaceTargets, setReplaceTargets] = useState<Record<string, string>>({});
  const [stealRevealUnlocked, setStealRevealUnlocked] = useState(false);
  const [confirmEarlyReveal, setConfirmEarlyReveal] = useState(false);
  const [confirmHostSkip, setConfirmHostSkip] = useState(false);
  const [confirmHostReplay, setConfirmHostReplay] = useState(false);

  const activePlayer = publicState.players[publicState.currentPlayerIndex];
  const myPlayer = publicState.players.find((p) => p.id === myClientId) || null;
  const isMyTurn = activePlayer?.id === myClientId;
  const canControlTurn = isMyTurn || isHost;
  const isDemo = publicState.settings.isDemoMode;
  const allowEveryoneGuess = Boolean(
    publicState.settings.allowEveryoneGuess && publicState.settings.enableTokens
  );
  const isUnlimitedEveryoneGuess =
    allowEveryoneGuess && !publicState.settings.everyoneGuessWinnerLimit;
  const allowHalfTokens = Boolean(
    publicState.settings.allowHalfTokensForPartialGuess &&
      publicState.settings.enableTokens
  );
  const allowBuyCard = publicState.settings.allowBuyCardWithTokens === true;
  const stealLabel = resolveStealBannerTextForClient({
    hostStealText: publicState.settings.stealBannerText,
    hostTheme: publicState.settings.theme,
    localTheme,
    isGuestInRoom: !isHost,
    allowGuestCustomTheme: publicState.settings.allowGuestCustomTheme,
    allowGuestThemeStealText: publicState.settings.allowGuestThemeStealText,
  });
  const maxStarterCards = Math.max(0, publicState.settings.targetCards - 1);
  const minPlayerCards = publicState.players.reduce(
    (min, p) => Math.min(min, p.timeline.length),
    publicState.settings.targetCards
  );
  const defaultStarterCount = Math.min(
    maxStarterCards,
    Math.max(1, minPlayerCards)
  );

  const prevPhaseRef = useRef(publicState.turnPhase);
  const prevRoundRef = useRef(publicState.roundNumber);
  const lastTurnAlertKeyRef = useRef<string | null>(null);
  const currentTurnKey = `${publicState.roundNumber}-${activePlayer?.id ?? ''}`;

  // Sound + haptic burst once per incoming turn when it is this device's turn
  useEffect(() => {
    if (publicState.turnPhase === 'gameover') {
      lastTurnAlertKeyRef.current = null;
      return;
    }
    if (
      isMyTurn &&
      publicState.turnPhase === 'ready' &&
      lastTurnAlertKeyRef.current !== currentTurnKey
    ) {
      lastTurnAlertKeyRef.current = currentTurnKey;
      vibrateYourTurn();
      playYourTurnAlert();
    }
  }, [isMyTurn, publicState.turnPhase, currentTurnKey]);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (guessDebounceRef.current !== null) {
        window.clearTimeout(guessDebounceRef.current);
      }
    };
  }, []);

  const scheduleGuessSync = (nextArtist: string, nextTitle: string) => {
    if (!allowEveryoneGuess || !myPlayer) return;
    setGuessSaved(false);
    if (guessDebounceRef.current !== null) {
      window.clearTimeout(guessDebounceRef.current);
    }
    guessDebounceRef.current = window.setTimeout(() => {
      guessDebounceRef.current = null;
      onAction({
        type: 'SUBMIT_PLAYER_GUESS',
        clientId: myClientId,
        guess: { artist: nextArtist.trim(), title: nextTitle.trim() },
      });
      if (nextArtist.trim() || nextTitle.trim()) {
        setGuessSaved(true);
      }
    }, 500);
  };

  const handleSaveGuessNow = () => {
    if (!allowEveryoneGuess || !myPlayer) return;
    if (guessDebounceRef.current !== null) {
      window.clearTimeout(guessDebounceRef.current);
      guessDebounceRef.current = null;
    }
    impactLight();
    onAction({
      type: 'SUBMIT_PLAYER_GUESS',
      clientId: myClientId,
      guess: { artist: guessArtist.trim(), title: guessTitle.trim() },
    });
    setGuessSaved(Boolean(guessArtist.trim() || guessTitle.trim()));
  };

  const flushPendingGuessIfNeeded = () => {
    if (!allowEveryoneGuess || !myPlayer) return;
    if (guessDebounceRef.current !== null) {
      window.clearTimeout(guessDebounceRef.current);
      guessDebounceRef.current = null;
      onAction({
        type: 'SUBMIT_PLAYER_GUESS',
        clientId: myClientId,
        guess: { artist: guessArtist.trim(), title: guessTitle.trim() },
      });
      setGuessSaved(Boolean(guessArtist.trim() || guessTitle.trim()));
    }
  };

  // Reset local pending slot on turn/phase change and trigger synced SFX & haptics
  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const prevRound = prevRoundRef.current;

    if (prevRound !== publicState.roundNumber || publicState.turnPhase === 'ready') {
      if (guessDebounceRef.current !== null) {
        window.clearTimeout(guessDebounceRef.current);
        guessDebounceRef.current = null;
      }
      setPendingSlotIndex(null);
      setGuessArtist('');
      setGuessTitle('');
      setGuessSaved(false);
      setEditingYear(false);
      setViewMode('active');
    } else if (
      publicState.turnPhase === 'reveal' ||
      publicState.turnPhase === 'gameover'
    ) {
      if (guessDebounceRef.current !== null) {
        window.clearTimeout(guessDebounceRef.current);
        guessDebounceRef.current = null;
      }
    }

    if (prevPhase !== publicState.turnPhase) {
      if (publicState.turnPhase === 'steal') {
        playStealAlert();
        if (!isMyTurn) {
          impactMedium();
        }
      } else if (publicState.turnPhase === 'reveal') {
        playCardFlip();
        if (
          publicState.revealOutcome?.activePlayerCorrect ||
          publicState.revealOutcome?.stealerPlayerId
        ) {
          notifySuccess();
          playSuccessChime();
        } else {
          notifyError();
          playWrongBuzz();
        }
      } else if (publicState.turnPhase === 'gameover') {
        playVictoryFanfare();
      }
    }

    prevPhaseRef.current = publicState.turnPhase;
    prevRoundRef.current = publicState.roundNumber;
  }, [publicState.turnPhase, publicState.roundNumber, publicState.revealOutcome, isMyTurn]);

  // Prevent accidental touch-bounce skip when entering steal phase
  useEffect(() => {
    setConfirmEarlyReveal(false);
    setConfirmHostSkip(false);
    if (publicState.turnPhase !== 'steal') {
      setStealRevealUnlocked(false);
      return;
    }
    setStealRevealUnlocked(false);
    const unlockTimer = window.setTimeout(() => {
      setStealRevealUnlocked(true);
    }, 2000);
    return () => window.clearTimeout(unlockTimer);
  }, [publicState.turnPhase, publicState.roundNumber]);

  useEffect(() => {
    if (!confirmEarlyReveal && !confirmHostSkip) return;
    const resetTimer = window.setTimeout(() => {
      setConfirmEarlyReveal(false);
      setConfirmHostSkip(false);
    }, 4000);
    return () => window.clearTimeout(resetTimer);
  }, [confirmEarlyReveal, confirmHostSkip]);

  // Steal readiness calculation
  const eligibleChallengers = publicState.players.filter(
    (p, idx) => idx !== publicState.currentPlayerIndex && p.tokens >= 1
  );
  const decidedCount = eligibleChallengers.filter(
    (p) =>
      publicState.stealAttempts.some((a) => a.playerId === p.id) ||
      publicState.stealPassPlayerIds.includes(p.id)
  ).length;
  const allChallengersDecided =
    eligibleChallengers.length > 0 &&
    decidedCount >= eligibleChallengers.length;

  const mySteal = publicState.stealAttempts.find(
    (a) => a.playerId === myClientId
  );
  const iPassed = publicState.stealPassPlayerIds.includes(myClientId);

  if (publicState.turnPhase === 'gameover') {
    const winner =
      publicState.players.find((p) => p.id === publicState.winnerId) ||
      publicState.players[0];
    const sorted = [...publicState.players].sort(
      (a, b) => b.timeline.length - a.timeline.length
    );

    return (
      <div className="pt-safe pb-safe mx-auto flex min-h-screen w-full max-w-md flex-col justify-between px-5 py-6">
        <Confetti />
        <div className="mt-6 flex flex-col items-center text-center">
          <div className="glow-gold flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-[#FFB800] to-[#FF2E93] shadow-2xl">
            <Trophy className="h-10 w-10 text-white" />
          </div>
          <p className="mt-4 text-xs font-extrabold uppercase tracking-widest text-[#FFB800]">
            Győztes!
          </p>
          <h2 className="mt-1 text-3xl font-black text-white">
            {winner.emoji} {winner.name}
          </h2>
          <p className="mt-1 text-sm text-white/70">
            {winner.timeline.length} kártyával megnyerte a Wi-Fi partit!
          </p>
          {publicState.revealedTrack && (
            <div className="mt-3 flex max-w-full items-center gap-2.5 rounded-full border border-[#FFB800]/35 bg-[#1A1230]/90 px-3.5 py-2 text-xs shadow-lg">
              <span className="truncate font-bold text-white/90">
                🎵 {publicState.revealedTrack.title} — {publicState.revealedTrack.artists}
              </span>
              {isHost && (
                <button
                  type="button"
                  onClick={() =>
                    onAction({
                      type: 'PLAYBACK_CMD',
                      clientId: myClientId,
                      command: 'toggle',
                    })
                  }
                  aria-label={
                    publicState.playback.isPlaying
                      ? 'Győztes dal szüneteltetése'
                      : 'Győztes dal lejátszása'
                  }
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1DB954] text-black active:scale-90"
                >
                  {publicState.playback.isPlaying ? (
                    <Pause className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="h-3.5 w-3.5 translate-x-0.5 fill-current" />
                  )}
                </button>
              )}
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
                  <span className="text-sm font-extrabold text-white">
                    {p.name}
                    {p.id === myClientId && (
                      <span className="ml-2 rounded-full bg-[#FF2E93]/25 px-2 py-0.5 text-[10px] text-pink-200">
                        Te
                      </span>
                    )}
                  </span>
                </div>
                <span className="text-sm font-black text-[#FFB800]">
                  {p.timeline.length} kártya
                </span>
              </div>
            ))}
          </div>

          <MatchAwardsPanel
            players={publicState.players}
            roundHistory={publicState.roundHistory}
          />
        </div>

        <div className="space-y-2.5">
          {isHost && onPlayAgain ? (
            <button
              type="button"
              onClick={onPlayAgain}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-sm font-black text-white shadow-xl active:scale-[0.98]"
            >
              <RotateCcw className="h-4 w-4" />
              Új játék ugyanezzel a szobával
            </button>
          ) : (
            <p className="text-center text-xs text-white/55">
              A Házigazda új játékot tud indítani ugyanezzel a csapattal.
            </p>
          )}
          <button
            type="button"
            onClick={onExit}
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
    <div className="pt-safe pb-safe relative mx-auto flex min-h-screen w-full max-w-md flex-col px-4 py-3">
      <FloatingReactionsOverlay reactions={reactions} />
      <TurnSpotlightOverlay
        active={
          isMyTurn &&
          (publicState.turnPhase === 'ready' ||
            publicState.turnPhase === 'listening')
        }
        flashTriggerKey={currentTurnKey}
        accentColor={activePlayer.color}
        intensity={publicState.turnPhase === 'ready' ? 'full' : 'subtle'}
      />

      <StealPopBanner
        active={publicState.turnPhase === 'steal'}
        triggerKey={`${publicState.roundNumber}-${activePlayer.id}-steal`}
        text={stealLabel}
        themeId={effectiveTheme}
      />

      {/* Top HUD */}
      <header className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          onClick={onMinimizeToHome}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80"
          aria-label="Főmenü (szoba aktív marad)"
          title="Főmenü (szoba aktív marad)"
        >
          <Home className="h-4 w-4" />
        </button>

        {/* Room + My Progress Pill */}
        <div className="flex items-center gap-2 rounded-full border border-white/15 bg-[#1A1230] px-3 py-1.5 text-xs">
          <button
            type="button"
            onClick={onReconnect}
            className="inline-flex items-center gap-1 font-mono font-bold text-[#00E5FF]"
            title="Kapcsolat állapota"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connectionStatus === 'host' || connectionStatus === 'connected'
                  ? 'bg-[#1DB954]'
                  : 'bg-amber-400 animate-pulse'
              }`}
            />
            {publicState.roomCode}
          </button>

          {myPlayer ? (
            <>
              <span className="text-white/25">|</span>
              <span className="font-extrabold text-white">
                {myPlayer.emoji} {myPlayer.timeline.length}/{publicState.settings.targetCards}
              </span>
              {publicState.settings.enableTokens && (
                <span className="font-bold text-[#FFB800]">
                  🪙{formatTokenCount(myPlayer.tokens)}
                </span>
              )}
            </>
          ) : (
            <span className="font-bold text-white/70">DJ Házigazda</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isHost && !isDemo && onOpenDevicePicker && (
            <button
              type="button"
              onClick={onOpenDevicePicker}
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

      {isHost &&
        (!isMyTurn ||
          publicState.canReturnToLastReveal ||
          publicState.turnPhase === 'listening' ||
          (publicState.turnPhase === 'reveal' && publicState.canReplayTurn)) && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-white/15 bg-[#1A1230]/90 px-3 py-2 text-xs shadow-sm">
            <span className="truncate font-bold text-white/75">
              🛡️ Házigazda • {activePlayer.emoji} {activePlayer.name} köre
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(publicState.turnPhase === 'ready' ||
                publicState.turnPhase === 'listening') &&
                publicState.canReturnToLastReveal && (
                  <button
                    key="host-top-back-reveal"
                    type="button"
                    onClick={() => {
                      impactMedium();
                      onAction({
                        type: 'HOST_RETURN_TO_LAST_REVEAL',
                        clientId: myClientId,
                      });
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#FFB800]/45 bg-[#FFB800]/15 px-2.5 py-1.5 text-[11px] font-extrabold text-[#FFB800] active:scale-95"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Előző felfedés
                  </button>
                )}

              {publicState.turnPhase === 'ready' && !isMyTurn && (
                <button
                  key="host-top-start"
                  type="button"
                  onClick={() => {
                    impactMedium();
                    onAction({
                      type: 'START_TURN',
                      clientId: myClientId,
                      expectedRound: publicState.roundNumber,
                    });
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white/15 px-3 py-1.5 text-[11px] font-extrabold text-white active:scale-95"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  Indítás
                </button>
              )}

              {publicState.turnPhase === 'listening' && (
                <button
                  key="host-top-free-skip"
                  type="button"
                  onClick={() => {
                    impactMedium();
                    setPendingSlotIndex(null);
                    setGuessArtist('');
                    setGuessTitle('');
                    setGuessSaved(false);
                    onAction({
                      type: 'HOST_FREE_SKIP_TRACK',
                      clientId: myClientId,
                      expectedRound: publicState.roundNumber,
                    });
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#00E5FF]/40 bg-[#00E5FF]/15 px-2.5 py-1.5 text-[11px] font-extrabold text-cyan-200 active:scale-95"
                >
                  <SkipForward className="h-3 w-3" />
                  Másik dal (ingyen)
                </button>
              )}

              {publicState.turnPhase === 'listening' && !isMyTurn && (
                <button
                  key="host-top-skip-listening"
                  type="button"
                  onClick={() => {
                    if (!confirmHostSkip) {
                      impactLight();
                      setConfirmHostSkip(true);
                      return;
                    }
                    impactMedium();
                    setConfirmHostSkip(false);
                    onAction({
                      type: 'HOST_FORCE_SKIP_TURN',
                      clientId: myClientId,
                      expectedRound: publicState.roundNumber,
                    });
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold active:scale-95 ${
                    confirmHostSkip
                      ? 'bg-rose-500 text-white'
                      : 'border border-white/20 bg-white/10 text-white/85'
                  }`}
                >
                  <SkipForward className="h-3 w-3" />
                  {confirmHostSkip ? 'Biztosan átugrod?' : 'Kör átugrása'}
                </button>
              )}

              {publicState.turnPhase === 'steal' &&
                !isMyTurn &&
                (allChallengersDecided ? (
                  <button
                    key="host-top-reveal-ready"
                    type="button"
                    onClick={() => {
                      impactMedium();
                      onAction({
                        type: 'REVEAL_NOW',
                        clientId: myClientId,
                        expectedRound: publicState.roundNumber,
                      });
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#1DB954] px-3 py-1.5 text-[11px] font-black text-black active:scale-95"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    Felfedés
                  </button>
                ) : !stealRevealUnlocked ? (
                  <span className="shrink-0 rounded-xl bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/55">
                    ⏳ Lopás nyitva ({decidedCount}/{eligibleChallengers.length})
                  </span>
                ) : (
                  <button
                    key="host-top-reveal-early"
                    type="button"
                    onClick={() => {
                      if (!confirmHostSkip) {
                        impactLight();
                        setConfirmHostSkip(true);
                        return;
                      }
                      impactMedium();
                      setConfirmHostSkip(false);
                      onAction({
                        type: 'REVEAL_NOW',
                        clientId: myClientId,
                        expectedRound: publicState.roundNumber,
                      });
                    }}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-extrabold active:scale-95 ${
                      confirmHostSkip
                        ? 'bg-amber-400 text-black'
                        : 'border border-amber-400/40 bg-amber-500/15 text-amber-100'
                    }`}
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    {confirmHostSkip ? 'Biztosan felfeded?' : 'Felfedés előre'}
                  </button>
                ))}

              {publicState.turnPhase === 'reveal' && publicState.canReplayTurn && (
                <button
                  key="host-top-replay"
                  type="button"
                  onClick={() => {
                    if (!confirmHostReplay) {
                      impactLight();
                      setConfirmHostReplay(true);
                      window.setTimeout(() => setConfirmHostReplay(false), 4000);
                      return;
                    }
                    impactMedium();
                    setConfirmHostReplay(false);
                    onAction({
                      type: 'HOST_REPLAY_TURN_NEW_TRACK',
                      clientId: myClientId,
                    });
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold active:scale-95 ${
                    confirmHostReplay
                      ? 'bg-[#00E5FF] text-[#0E0A1A]'
                      : 'border border-[#00E5FF]/40 bg-[#00E5FF]/15 text-cyan-200'
                  }`}
                >
                  <RefreshCw className="h-3 w-3" />
                  {confirmHostReplay ? 'Biztos új dal?' : 'Új dal (újrajátszás)'}
                </button>
              )}

              {publicState.turnPhase === 'reveal' && !isMyTurn && (
                <button
                  key="host-top-next"
                  type="button"
                  onClick={() => {
                    impactMedium();
                    onAction({
                      type: 'NEXT_TURN',
                      clientId: myClientId,
                      expectedRound: publicState.roundNumber,
                    });
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white/15 px-3 py-1.5 text-[11px] font-extrabold text-white active:scale-95"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  Tovább
                </button>
              )}
            </div>
          </div>
        )}

      {errorToast && (
        <div className="mb-2 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-center text-xs font-semibold text-amber-100">
          {errorToast}
        </div>
      )}

      {connectionStatus === 'reconnecting' && (
        <div className="mb-2 flex items-center justify-between rounded-2xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
          <span className="inline-flex items-center gap-1.5">
            <Wifi className="h-3.5 w-3.5 animate-pulse" />
            Újracsatlakozás a Házigazdához...
          </span>
          {onReconnect && (
            <button
              type="button"
              onClick={onReconnect}
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2 py-1 text-[11px] font-bold"
            >
              <RefreshCw className="h-3 w-3" />
              Frissítés
            </button>
          )}
        </div>
      )}

      {isHost && publicState.pendingJoinRequests.length > 0 && (
        <div className="mb-2 space-y-2">
          {(() => {
            const replaceablePlayers = publicState.players
              .filter((p) => p.id !== publicState.hostClientId)
              .sort((a, b) => Number(a.connected) - Number(b.connected));
            const hasDisconnected = replaceablePlayers.some((p) => !p.connected);
            const roomAtCap = publicState.players.length >= MAX_PLAYERS;
            const defaultMode: 'new' | 'replace' =
              replaceablePlayers.length > 0 && (hasDisconnected || roomAtCap)
                ? 'replace'
                : 'new';

            return publicState.pendingJoinRequests.map((req) => {
              const mode =
                replaceablePlayers.length === 0
                  ? 'new'
                  : joinModes[req.clientId] ?? defaultMode;
              const selectedReplaceId =
                replaceTargets[req.clientId] &&
                replaceablePlayers.some(
                  (p) => p.id === replaceTargets[req.clientId]
                )
                  ? replaceTargets[req.clientId]
                  : replaceablePlayers[0]?.id ?? '';
              const selectedReplacePlayer = replaceablePlayers.find(
                (p) => p.id === selectedReplaceId
              );
              const count = Math.max(
                0,
                Math.min(
                  maxStarterCards,
                  starterCounts[req.clientId] ?? defaultStarterCount
                )
              );

              return (
                <div
                  key={req.clientId}
                  className="rounded-2xl border border-[#00E5FF]/55 bg-gradient-to-r from-[#00E5FF]/15 to-[#3B82F6]/15 p-3 shadow-lg"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <UserPlus className="h-4 w-4 shrink-0 text-[#00E5FF]" />
                      <p className="truncate text-xs font-extrabold text-white">
                        {req.emoji} {req.name} csatlakozna menetközben
                      </p>
                    </div>
                  </div>

                  {replaceablePlayers.length > 0 && (
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setJoinModes((prev) => ({
                            ...prev,
                            [req.clientId]: 'replace',
                          }))
                        }
                        className={`rounded-xl border py-1.5 text-[11px] font-extrabold transition ${
                          mode === 'replace'
                            ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                            : 'border-white/15 bg-white/5 text-white/70'
                        }`}
                      >
                        🔄 Hely átvétele
                      </button>
                      <button
                        type="button"
                        disabled={roomAtCap}
                        onClick={() =>
                          setJoinModes((prev) => ({
                            ...prev,
                            [req.clientId]: 'new',
                          }))
                        }
                        className={`rounded-xl border py-1.5 text-[11px] font-extrabold transition disabled:opacity-40 ${
                          mode === 'new'
                            ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-cyan-200'
                            : 'border-white/15 bg-white/5 text-white/70'
                        }`}
                      >
                        ➕ Új játékosként
                      </button>
                    </div>
                  )}

                  {mode === 'replace' && replaceablePlayers.length > 0 ? (
                    <div className="mt-2.5 space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {replaceablePlayers.map((p) => {
                          const isSelected = p.id === selectedReplaceId;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() =>
                                setReplaceTargets((prev) => ({
                                  ...prev,
                                  [req.clientId]: p.id,
                                }))
                              }
                              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold transition ${
                                isSelected
                                  ? 'border-[#FFB800] bg-[#FFB800]/20 text-white'
                                  : 'border-white/15 bg-[#0E0A1A]/75 text-white/75'
                              }`}
                            >
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  p.connected ? 'bg-[#1DB954]' : 'bg-amber-400'
                                }`}
                              />
                              <span className="truncate">
                                {p.emoji} {p.name}
                              </span>
                              <span className="text-[10px] text-white/55">
                                {p.connected ? 'aktív' : 'lecsatlakozva'} •{' '}
                                {p.timeline.length} kártya •{' '}
                                {formatTokenCount(p.tokens)} 🪙
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onAction({
                              type: 'REJECT_LATE_JOIN',
                              clientId: myClientId,
                              targetClientId: req.clientId,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 active:scale-95"
                        >
                          <X className="h-3.5 w-3.5" />
                          Elutasít
                        </button>
                        <button
                          type="button"
                          disabled={!selectedReplacePlayer}
                          onClick={() => {
                            if (!selectedReplacePlayer) return;
                            onAction({
                              type: 'APPROVE_LATE_JOIN',
                              clientId: myClientId,
                              targetClientId: req.clientId,
                              starterCardCount: 0,
                              replacePlayerId: selectedReplacePlayer.id,
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#FFB800] px-3 py-1.5 text-[11px] font-black text-[#0E0A1A] active:scale-95 disabled:opacity-40"
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                          Átveszi: {selectedReplacePlayer?.name}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0E0A1A]/80 px-2 py-1">
                        <span className="text-[11px] font-semibold text-white/70">
                          Kezdő kártya:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setStarterCounts((prev) => ({
                              ...prev,
                              [req.clientId]: Math.max(0, count - 1),
                            }))
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 text-white active:scale-90"
                          aria-label="Kevesebb kezdőkártya"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center text-xs font-black text-[#FFB800]">
                          {count}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setStarterCounts((prev) => ({
                              ...prev,
                              [req.clientId]: Math.min(maxStarterCards, count + 1),
                            }))
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 text-white active:scale-90"
                          aria-label="Több kezdőkártya"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onAction({
                              type: 'REJECT_LATE_JOIN',
                              clientId: myClientId,
                              targetClientId: req.clientId,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 active:scale-95"
                        >
                          <X className="h-3.5 w-3.5" />
                          Elutasít
                        </button>
                        <button
                          type="button"
                          disabled={roomAtCap}
                          onClick={() =>
                            onAction({
                              type: 'APPROVE_LATE_JOIN',
                              clientId: myClientId,
                              targetClientId: req.clientId,
                              starterCardCount: count,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-[#1DB954] px-3 py-1.5 text-[11px] font-black text-black active:scale-95 disabled:opacity-40"
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                          Elfogad (+{count})
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            });
          })()}
        </div>
      )}

      {/* Timeline switcher for spectators/non-active players */}
      {myPlayer &&
        !isMyTurn &&
        (publicState.turnPhase === 'ready' ||
          publicState.turnPhase === 'listening') && (
          <div className="mb-2 grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-[#1A1230] p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('active')}
              className={`rounded-xl py-1.5 font-extrabold transition ${
                viewMode === 'active'
                  ? 'bg-[#FF2E93] text-white'
                  : 'text-white/65'
              }`}
            >
              {activePlayer.emoji} {activePlayer.name} ({activePlayer.timeline.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mine')}
              className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 font-extrabold transition ${
                viewMode === 'mine'
                  ? 'bg-[#00E5FF] text-[#0E0A1A]'
                  : 'text-white/65'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Saját kártyáim ({myPlayer.timeline.length})
            </button>
          </div>
        )}

      {/* Main phase body */}
      <main className="flex flex-1 flex-col justify-between gap-3 pb-2">
        {publicState.turnPhase === 'ready' && (
          <div className="flex flex-1 flex-col justify-between py-1">
            <div
              className={`overflow-hidden rounded-3xl border text-center shadow-2xl ${
                isMyTurn ? 'ring-2 ring-[#FFB800]/75' : ''
              }`}
              style={{
                borderColor: isMyTurn ? '#FFB800' : `${activePlayer.color}66`,
                background: isMyTurn
                  ? `linear-gradient(155deg, ${activePlayer.color}38, #1A1230 72%)`
                  : `linear-gradient(155deg, ${activePlayer.color}22, #1A1230 70%)`,
                boxShadow: isMyTurn
                  ? `0 0 36px ${activePlayer.color}55`
                  : undefined,
              }}
            >
              {isMyTurn && <TurnMarqueeRibbon />}

              <div className={isMyTurn ? 'px-5 pb-5 pt-4' : 'p-5'}>
                <p className="text-xs font-extrabold uppercase tracking-widest text-white/60">
                  {publicState.roundNumber}. kör
                </p>
                <div
                  className={`my-3 text-6xl ${isMyTurn ? 'animate-turn-avatar-hop' : ''}`}
                >
                  {activePlayer.emoji}
                </div>
                <h2 className="text-2xl font-black text-white">
                  {isMyTurn ? 'TE JÖSSZ! 🎵' : `${activePlayer.name} következik`}
                </h2>
                <p className="mt-1 text-xs text-white/65">
                  {isMyTurn
                    ? 'Indítsd el a dalt, hallgasd meg, és szúrd be a saját idővonaladra!'
                    : 'Figyeljetek a zenére, hamarosan akár lophatsz is!'}
                </p>

                <div className="mt-4 flex justify-center gap-3 text-xs font-bold">
                  <span className="rounded-full bg-white/10 px-3 py-1.5 text-white">
                    🃏 {activePlayer.timeline.length} / {publicState.settings.targetCards} kártya
                  </span>
                  {publicState.settings.enableTokens && (
                    <span className="rounded-full bg-[#FFB800]/20 px-3 py-1.5 text-[#FFB800]">
                      🪙 {formatTokenCount(activePlayer.tokens)} zseton
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-white/50">
                {viewMode === 'mine' && myPlayer && !isMyTurn
                  ? 'Saját idővonalad'
                  : `${activePlayer.name} jelenlegi idővonala`}
              </p>
              <Timeline
                timeline={
                  viewMode === 'mine' && myPlayer && !isMyTurn
                    ? myPlayer.timeline
                    : activePlayer.timeline
                }
                mode="preview"
                selectedSlotIndex={null}
              />
            </div>

            {isMyTurn ? (
              <div className="space-y-2.5">
                {allowBuyCard &&
                  publicState.settings.enableTokens &&
                  activePlayer.tokens >= 3 && (
                  <button
                    type="button"
                    onClick={() => {
                      impactMedium();
                      onAction({ type: 'BUY_FREE_CARD', clientId: myClientId });
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#FFB800]/60 bg-[#FFB800]/15 py-3 text-sm font-extrabold text-[#FFB800] active:scale-[0.98]"
                  >
                    <Sparkles className="h-4 w-4" />
                    3 zseton → Ingyen kártya az idővonalra!
                  </button>
                )}

                <button
                  key="cta-start-turn"
                  type="button"
                  onClick={() => {
                    impactMedium();
                    onAction({
                      type: 'START_TURN',
                      clientId: myClientId,
                      expectedRound: publicState.roundNumber,
                    });
                  }}
                  className="animate-turn-cta-pulse flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-base font-black text-white shadow-xl active:scale-[0.98]"
                >
                  Dal indítása 🎵
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-white/15 p-3.5 text-center text-xs text-white/60">
                Várakozás, hogy {activePlayer.name} elindítsa a dalt...
              </div>
            )}
          </div>
        )}

        {publicState.turnPhase === 'listening' && (
          <div className="flex flex-1 flex-col justify-between gap-3">
            {publicState.timerRemainingMs !== null &&
              publicState.timerTotalMs !== null && (
                <PhaseCountdownBar
                  remainingMs={publicState.timerRemainingMs}
                  totalMs={publicState.timerTotalMs}
                  phaseKey={`mp-listening-${publicState.roundNumber}-${publicState.timerTotalMs}`}
                  label="Tippelési idő"
                  onExpire={() => {
                    if (isMyTurn && pendingSlotIndex !== null) {
                      onAction({
                        type: 'CONFIRM_PLACEMENT',
                        clientId: myClientId,
                        slotIndex: pendingSlotIndex,
                        guess: {
                          artist: guessArtist.trim(),
                          title: guessTitle.trim(),
                        },
                      });
                    }
                  }}
                />
              )}

            {isMyTurn && (
              <div className="rounded-full border border-[#1DB954]/40 bg-[#1DB954]/10 px-3 py-1 text-center text-[11px] font-extrabold text-[#1DB954]">
                Te következel — válassz helyet az idővonalon!
              </div>
            )}
            <div className={canControlTurn ? '' : 'pointer-events-none opacity-90'}>
              <VinylPlayer
                isPlaying={publicState.playback.isPlaying}
                isLoading={publicState.playback.isLoading}
                isDemoMode={isDemo}
                themeId={effectiveTheme}
                errorMessage={publicState.playback.error}
                onTogglePlay={() =>
                  onAction({
                    type: 'PLAYBACK_CMD',
                    clientId: myClientId,
                    command: 'toggle',
                  })
                }
                onRestart={() =>
                  onAction({
                    type: 'PLAYBACK_CMD',
                    clientId: myClientId,
                    command: 'restart',
                  })
                }
                onSeekDelta={(deltaMs) =>
                  onAction({
                    type: 'PLAYBACK_CMD',
                    clientId: myClientId,
                    command: deltaMs < 0 ? 'seek_back' : 'seek_forward',
                  })
                }
                isPhoneMode={isPhoneMode}
                phoneActivating={phoneActivating}
                onActivatePhonePlayback={
                  isHost && !isDemo ? onActivatePhonePlayback : undefined
                }
                onOpenDevicePicker={isHost && !isDemo ? onOpenDevicePicker : undefined}
              />
            </div>

            {isMyTurn ? (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-white/75">
                      Bökj a beszúrás helyére!
                    </p>
                    {publicState.settings.enableTokens &&
                      activePlayer.tokens >= 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            impactMedium();
                            setPendingSlotIndex(null);
                            setGuessArtist('');
                            setGuessTitle('');
                            onAction({ type: 'SKIP_TRACK', clientId: myClientId });
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-cyan-300 active:scale-95"
                        >
                          <SkipForward className="h-3 w-3" />
                          Dal csere (1 🪙)
                        </button>
                      )}
                  </div>

                  <Timeline
                    timeline={activePlayer.timeline}
                    mode="place"
                    selectedSlotIndex={pendingSlotIndex}
                    onSelectSlot={(slotIdx) => {
                      impactLight();
                      setPendingSlotIndex(slotIdx);
                    }}
                  />
                </div>

                <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#1A1230]/80 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold text-white/65">
                      Bónusz tipp (opcionális, +1 🪙 ha mindkettő jó):
                    </p>
                    {allowEveryoneGuess && (
                      <span className="text-[10px] font-bold text-[#1DB954]">
                        ✍️ {publicState.submittedGuessPlayerIds.length}/
                        {publicState.players.length}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={guessArtist}
                      maxLength={50}
                      onChange={(e) => {
                        setGuessArtist(e.target.value);
                        scheduleGuessSync(e.target.value, guessTitle);
                      }}
                      placeholder="Előadó..."
                      className="w-full rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs font-semibold text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={guessTitle}
                      maxLength={60}
                      onChange={(e) => {
                        setGuessTitle(e.target.value);
                        scheduleGuessSync(guessArtist, e.target.value);
                      }}
                      placeholder="Dal címe..."
                      className="w-full rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs font-semibold text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                    />
                  </div>
                </div>

                {publicState.settings.enableTokens &&
                  eligibleChallengers.length === 0 && (
                    <p className="text-center text-[11px] font-semibold text-white/55">
                      ℹ️ A többieknek jelenleg 0 🪙 zsetonjuk van — véglegesítés után rögtön felfedés jön.
                    </p>
                  )}

                <button
                  key="cta-confirm-placement"
                  type="button"
                  disabled={pendingSlotIndex === null}
                  onClick={() => {
                    if (pendingSlotIndex === null) return;
                    if (guessDebounceRef.current !== null) {
                      window.clearTimeout(guessDebounceRef.current);
                      guessDebounceRef.current = null;
                    }
                    setGuessSaved(Boolean(guessArtist.trim() || guessTitle.trim()));
                    impactMedium();
                    onAction({
                      type: 'CONFIRM_PLACEMENT',
                      clientId: myClientId,
                      slotIndex: pendingSlotIndex,
                      guess: {
                        artist: guessArtist.trim(),
                        title: guessTitle.trim(),
                      },
                    });
                  }}
                  className="glow-pink flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-base font-black text-white shadow-xl transition active:scale-[0.98] disabled:opacity-35"
                >
                  <Check className="h-5 w-5" />
                  Beszúrás véglegesítése
                </button>
              </>
            ) : (
              <div className="space-y-2">
                <div className="rounded-2xl border border-white/10 bg-[#1A1230] px-4 py-3 text-center text-xs font-semibold text-white/80">
                  ⏳ {activePlayer.emoji} <strong>{activePlayer.name}</strong> hallgatja a dalt és gondolkodik a helyén...
                </div>
                {allowEveryoneGuess && myPlayer && (
                  <div className="space-y-2 rounded-2xl border border-[#FFB800]/35 bg-[#1A1230]/90 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-extrabold text-[#FFB800]">
                        ✍️ Mindenki tippelhet! (+1 🪙)
                      </p>
                      <span className="text-[10px] font-bold text-white/65">
                        {publicState.submittedGuessPlayerIds.length}/
                        {publicState.players.length} tippelt
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={guessArtist}
                        maxLength={50}
                        onChange={(e) => {
                          setGuessArtist(e.target.value);
                          scheduleGuessSync(e.target.value, guessTitle);
                        }}
                        placeholder="Előadó..."
                        className="w-full rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs font-semibold text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={guessTitle}
                        maxLength={60}
                        onChange={(e) => {
                          setGuessTitle(e.target.value);
                          scheduleGuessSync(guessArtist, e.target.value);
                        }}
                        placeholder="Dal címe..."
                        className="w-full rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs font-semibold text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveGuessNow}
                      className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                        guessSaved
                          ? 'bg-[#1DB954]/20 text-[#1DB954]'
                          : 'bg-[#FFB800]/20 text-[#FFB800]'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {guessSaved ? 'Tipp mentve ✓' : 'Tipp mentése'}
                    </button>
                  </div>
                )}
                <Timeline
                  timeline={
                    viewMode === 'mine' && myPlayer
                      ? myPlayer.timeline
                      : activePlayer.timeline
                  }
                  mode="preview"
                  selectedSlotIndex={null}
                />
              </div>
            )}
          </div>
        )}

        {publicState.turnPhase === 'steal' && (
          <div className="flex flex-1 flex-col justify-between gap-3">
            {publicState.timerRemainingMs !== null &&
              publicState.timerTotalMs !== null && (
                <PhaseCountdownBar
                  remainingMs={publicState.timerRemainingMs}
                  totalMs={publicState.timerTotalMs}
                  phaseKey={`mp-steal-${publicState.roundNumber}-${publicState.timerTotalMs}`}
                  label="Lopási idő"
                />
              )}

            <div className="rounded-3xl border border-[#00E5FF]/40 bg-[#00E5FF]/10 p-4 text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#00E5FF]/20 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-[#00E5FF]">
                <Zap className="h-3.5 w-3.5" />
                {stealLabel}
              </div>
              <p className="mt-2 text-sm font-bold text-white">
                {isMyTurn
                  ? 'A többiek most dönthetnek, hogy megpróbálják-e ellopni a kártyádat!'
                  : myPlayer && myPlayer.tokens >= 1
                    ? `Szerinted ${activePlayer.name} elrontotta? Bökj egy másik helyre (1 🪙) vagy passzolj!`
                    : 'Nincs elég zsetonod a lopáshoz — figyelj, mi történik!'}
              </p>
              <p className="mt-1.5 text-xs font-semibold text-cyan-200">
                Döntöttek: {decidedCount} / {eligibleChallengers.length} játékos
              </p>
              {publicState.hasSubmittedGuess && (
                <p className="mt-1 text-[11px] font-semibold text-amber-200">
                  ✍️ {activePlayer.name} előadó/cím tippet is leadott (felfedéskor látszik)
                </p>
              )}
            </div>

            <Timeline
              timeline={activePlayer.timeline}
              mode="steal"
              selectedSlotIndex={publicState.selectedSlotIndex}
              activePlayerName={activePlayer.name}
              stealAttempts={publicState.stealAttempts}
              players={publicState.players}
              activeChallengerId={
                !isMyTurn && myPlayer && myPlayer.tokens >= 1 ? myClientId : null
              }
              onSelectSlot={(slotIdx) => {
                if (isMyTurn || !myPlayer || myPlayer.tokens < 1) return;
                impactLight();
                onAction({
                  type: 'TOGGLE_STEAL',
                  clientId: myClientId,
                  slotIndex: slotIdx,
                });
              }}
            />

            {allowEveryoneGuess &&
              myPlayer &&
              (!isMyTurn || isUnlimitedEveryoneGuess) && (
              <div className="space-y-2 rounded-2xl border border-[#FFB800]/35 bg-[#1A1230]/90 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-extrabold text-[#FFB800]">
                    ✍️ Tipp módosítása / beküldése:
                  </p>
                  <span className="text-[10px] font-bold text-white/65">
                    {publicState.submittedGuessPlayerIds.length}/
                    {publicState.players.length} tippelt
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={guessArtist}
                    maxLength={50}
                    onChange={(e) => {
                      setGuessArtist(e.target.value);
                      scheduleGuessSync(e.target.value, guessTitle);
                    }}
                    placeholder="Előadó..."
                    className="w-full rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs font-semibold text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={guessTitle}
                    maxLength={60}
                    onChange={(e) => {
                      setGuessTitle(e.target.value);
                      scheduleGuessSync(guessArtist, e.target.value);
                    }}
                    placeholder="Dal címe..."
                    className="w-full rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs font-semibold text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveGuessNow}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                    guessSaved
                      ? 'bg-[#1DB954]/20 text-[#1DB954]'
                      : 'bg-[#FFB800]/20 text-[#FFB800]'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  {guessSaved ? 'Tipp mentve ✓' : 'Tipp mentése'}
                </button>
              </div>
            )}

            {!isMyTurn && myPlayer && myPlayer.tokens >= 1 && (
              <div className="space-y-2">
                {mySteal && (
                  <p className="text-center text-xs font-extrabold text-[#00E5FF]">
                    ⚡ Lopási zsetonodat leraktad! (Koppints rá újra a visszavonáshoz)
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    impactLight();
                    onAction({ type: 'PASS_STEAL', clientId: myClientId });
                  }}
                  className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-3.5 text-sm font-extrabold transition active:scale-[0.98] ${
                    iPassed
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/15 bg-white/5 text-white/85'
                  }`}
                >
                  <XCircle className="h-4 w-4" />
                  {iPassed ? 'Passzoltál (nem lopsz) ✓' : 'Nem lopok (Passz)'}
                </button>
              </div>
            )}

            {isMyTurn ? (
              allChallengersDecided ? (
                <button
                  key="cta-reveal-ready"
                  type="button"
                  onClick={() => {
                    impactMedium();
                    flushPendingGuessIfNeeded();
                    onAction({
                      type: 'REVEAL_NOW',
                      clientId: myClientId,
                      expectedRound: publicState.roundNumber,
                    });
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1DB954] py-4 text-base font-black text-black shadow-[0_0_28px_rgba(29,185,84,0.45)] transition active:scale-[0.98]"
                >
                  Mindenki döntött — Felfedés! 🃏
                </button>
              ) : !stealRevealUnlocked ? (
                <button
                  key="cta-reveal-locked"
                  type="button"
                  disabled
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 py-3.5 text-sm font-extrabold text-white/60 opacity-75"
                >
                  ⏳ Lopási kör nyitva — várakozás ({decidedCount}/{eligibleChallengers.length})
                </button>
              ) : !confirmEarlyReveal ? (
                <button
                  key="cta-reveal-ask-early"
                  type="button"
                  onClick={() => {
                    impactLight();
                    setConfirmEarlyReveal(true);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-500/15 py-3.5 text-sm font-extrabold text-amber-100 transition active:scale-[0.98]"
                >
                  Felfedés lopás előtt ({decidedCount}/{eligibleChallengers.length} döntött)
                </button>
              ) : (
                <button
                  key="cta-reveal-confirm-early"
                  type="button"
                  onClick={() => {
                    impactMedium();
                    flushPendingGuessIfNeeded();
                    onAction({
                      type: 'REVEAL_NOW',
                      clientId: myClientId,
                      expectedRound: publicState.roundNumber,
                    });
                  }}
                  className="glow-gold flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FFB800] to-[#FF2E93] py-4 text-sm font-black text-white shadow-xl transition active:scale-[0.98]"
                >
                  Biztosan felfeded lopás előtt? Koppints újra! 🃏
                </button>
              )
            ) : (
              <p className="text-center text-xs text-white/55">
                Várakozás, hogy {activePlayer.name} felfedje a kártyát...
              </p>
            )}
          </div>
        )}

        {publicState.turnPhase === 'reveal' &&
          publicState.revealedTrack &&
          publicState.revealOutcome && (
            <div className="flex flex-1 flex-col justify-between gap-3">
              <div
                className={`rounded-2xl border p-3.5 text-center text-sm font-extrabold ${
                  publicState.revealOutcome.activePlayerCorrect
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                    : publicState.revealOutcome.stealerPlayerId
                      ? 'border-[#00E5FF]/50 bg-[#00E5FF]/20 text-cyan-100'
                      : 'border-rose-400/40 bg-rose-500/15 text-rose-100'
                }`}
              >
                {publicState.revealOutcome.activePlayerCorrect &&
                  `🎉 Helyes! A kártya ${activePlayer.name} idővonalára került!`}
                {!publicState.revealOutcome.activePlayerCorrect &&
                  publicState.revealOutcome.stealerPlayerId &&
                  `⚡ LOPÁS! ${
                    publicState.players.find(
                      (p) => p.id === publicState.revealOutcome?.stealerPlayerId
                    )?.name
                  } elvitte a kártyát!`}
                {!publicState.revealOutcome.activePlayerCorrect &&
                  !publicState.revealOutcome.stealerPlayerId &&
                  '😅 Sajnos nem talált — a kártya kikerült a játékból.'}
              </div>

              <RevealCard
                track={publicState.revealedTrack}
                isPlaying={publicState.playback.isPlaying}
                isAudioLoading={publicState.playback.isLoading}
                onTogglePlay={
                  canControlTurn
                    ? () =>
                        onAction({
                          type: 'PLAYBACK_CMD',
                          clientId: myClientId,
                          command: 'toggle',
                        })
                    : undefined
                }
              />

              {publicState.revealOutcome.stealTokenRefunded && (
                <p className="text-center text-xs font-extrabold text-[#00E5FF]">
                  🪙 Sikeres lopás — a felhasznált zseton visszajárt!
                </p>
              )}

              {allowEveryoneGuess ? (
                <div className="space-y-2 rounded-2xl border border-[#FFB800]/35 bg-[#1A1230]/95 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-extrabold text-[#FFB800]">
                      ✍️ Mindenki tippje
                    </p>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/75">
                      {publicState.settings.everyoneGuessWinnerLimit
                        ? `Első ${publicState.settings.everyoneGuessWinnerLimit} leggyorsabb`
                        : 'Limit nélküli'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {publicState.players.map((p) => {
                      const outcome =
                        publicState.revealOutcome?.playerGuessOutcomes?.[p.id];
                      const guess = publicState.playerGuesses[p.id];
                      const hasGuessText = Boolean(
                        guess?.artist || guess?.title
                      );
                      return (
                        <div
                          key={p.id}
                          className={`rounded-xl border p-2 ${
                            outcome?.bonusTokenAwarded
                              ? 'border-[#1DB954]/45 bg-[#1DB954]/10'
                              : 'border-white/10 bg-[#0E0A1A]/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span>{p.emoji}</span>
                              <span className="truncate font-bold text-white">
                                {p.name}
                              </span>
                              {outcome?.speedRank && (
                                <span className="rounded-full bg-[#00E5FF]/20 px-1.5 py-0.5 text-[10px] font-black text-[#00E5FF]">
                                  #{outcome.speedRank}
                                </span>
                              )}
                              {outcome?.bonusTokenAwarded &&
                                (outcome.bonusTokenDelta ?? 1) > 0 && (
                                  <span className="rounded-full bg-[#1DB954]/25 px-1.5 py-0.5 text-[10px] font-black text-[#1DB954]">
                                    🎯 +{formatTokenCount(outcome.bonusTokenDelta ?? 1)} 🪙
                                  </span>
                                )}
                              {outcome?.excludedByLimit && (
                                <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                                  Limit miatt nem járt
                                </span>
                              )}
                            </div>

                            {isHost && (
                              <div className="flex shrink-0 items-center gap-1">
                                {allowHalfTokens && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      impactLight();
                                      onAction({
                                        type: 'TOGGLE_BONUS_TOKEN',
                                        clientId: myClientId,
                                        targetPlayerId: p.id,
                                        bonusDelta: 0.5,
                                      });
                                    }}
                                    className={`rounded-lg border px-1.5 py-1 text-[10px] font-black transition active:scale-95 ${
                                      outcome?.bonusTokenDelta === 0.5
                                        ? 'border-[#FFB800] bg-[#FFB800]/25 text-[#FFB800]'
                                        : 'border-white/15 bg-white/10 text-white/80'
                                    }`}
                                  >
                                    {outcome?.bonusTokenDelta === 0.5
                                      ? '✓ +0,5'
                                      : '+0,5'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    impactLight();
                                    onAction({
                                      type: 'TOGGLE_BONUS_TOKEN',
                                      clientId: myClientId,
                                      targetPlayerId: p.id,
                                      bonusDelta: 1,
                                    });
                                  }}
                                  className={`rounded-lg border px-2 py-1 text-[10px] font-black transition active:scale-95 ${
                                    (outcome?.bonusTokenDelta ??
                                      (outcome?.bonusTokenAwarded ? 1 : 0)) >= 1
                                      ? 'border-[#FFB800] bg-[#FFB800]/25 text-[#FFB800]'
                                      : 'border-white/15 bg-white/10 text-white/80'
                                  }`}
                                >
                                  {(outcome?.bonusTokenDelta ??
                                    (outcome?.bonusTokenAwarded ? 1 : 0)) >= 1
                                    ? '✓ +1 🪙'
                                    : '+1 🪙'}
                                </button>
                              </div>
                            )}
                          </div>

                          {hasGuessText ? (
                            <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-white/75">
                              <span className="truncate">
                                {guess.artist || '—'} — {guess.title || '—'}
                              </span>
                              {outcome && (
                                <div className="flex shrink-0 gap-1 text-[10px] font-bold">
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 ${
                                      outcome.autoResult.artistMatched
                                        ? 'bg-emerald-500/20 text-emerald-200'
                                        : 'bg-white/10 text-white/45'
                                    }`}
                                  >
                                    Előadó {outcome.autoResult.artistMatched ? '✓' : '✗'}
                                  </span>
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 ${
                                      outcome.autoResult.titleMatched
                                        ? 'bg-emerald-500/20 text-emerald-200'
                                        : 'bg-white/10 text-white/45'
                                    }`}
                                  >
                                    Cím {outcome.autoResult.titleMatched ? '✓' : '✗'}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <p className="mt-0.5 text-[10px] text-white/40">
                              Nem küldött írásos tippet
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                publicState.currentGuess && (
                  <div className="rounded-2xl border border-[#FFB800]/35 bg-[#FFB800]/10 px-4 py-2.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-extrabold text-[#FFB800]">
                        ✍️ {activePlayer.name} tippje:
                      </p>
                      {publicState.revealOutcome.autoGuessResult?.bothMatched && (
                        <span className="rounded-full bg-[#1DB954]/25 px-2 py-0.5 text-[10px] font-black text-[#1DB954]">
                          🎯 Telitalálat!{' '}
                          {publicState.revealOutcome.bonusTokenAwarded
                            ? '+1 🪙'
                            : 'Max 🪙'}
                        </span>
                      )}
                    </div>
                    <p className="font-bold text-white">
                      {publicState.currentGuess.artist || '—'} —{' '}
                      {publicState.currentGuess.title || '—'}
                    </p>
                    {publicState.revealOutcome.autoGuessResult && (
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                        <span
                          className={`rounded-full px-2 py-0.5 ${
                            publicState.revealOutcome.autoGuessResult.artistMatched
                              ? 'bg-emerald-500/20 text-emerald-200'
                              : 'bg-white/10 text-white/55'
                          }`}
                        >
                          Előadó:{' '}
                          {publicState.revealOutcome.autoGuessResult.artistMatched
                            ? '✓'
                            : '✗'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 ${
                            publicState.revealOutcome.autoGuessResult.titleMatched
                              ? 'bg-emerald-500/20 text-emerald-200'
                              : 'bg-white/10 text-white/55'
                          }`}
                        >
                          Cím:{' '}
                          {publicState.revealOutcome.autoGuessResult.titleMatched
                            ? '✓'
                            : '✗'}
                        </span>
                      </div>
                    )}
                  </div>
                )
              )}

              {canControlTurn && (
                <div className="space-y-2">
                  {!allowEveryoneGuess &&
                    publicState.settings.enableTokens &&
                    (activePlayer.tokens < MAX_TOKENS ||
                      publicState.revealOutcome.bonusTokenAwarded) && (
                      <button
                        type="button"
                        onClick={() => {
                          impactLight();
                          onAction({
                            type: 'TOGGLE_BONUS_TOKEN',
                            clientId: myClientId,
                          });
                        }}
                        className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-3 text-xs font-extrabold transition ${
                          publicState.revealOutcome.bonusTokenAwarded
                            ? 'border-[#FFB800] bg-[#FFB800]/25 text-[#FFB800]'
                            : 'border-white/15 bg-white/5 text-white/85'
                        }`}
                      >
                        <Sparkles className="h-4 w-4" />
                        {publicState.revealOutcome.bonusTokenAwarded
                          ? 'Bónusz zseton megadva (+1 🪙) — visszavonás'
                          : 'Előadó + cím is megvolt! (+1 🪙)'}
                      </button>
                    )}

                  {isHost &&
                    (!editingYear ? (
                      <button
                        type="button"
                        onClick={() => {
                          setYearInput(
                            String(publicState.revealedTrack?.year || '')
                          );
                          setEditingYear(true);
                        }}
                        className="flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-white/55 hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Évszám nem stimmel? Javítás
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
                          onClick={() => {
                            const parsed = Number.parseInt(yearInput, 10);
                            if (
                              !Number.isNaN(parsed) &&
                              parsed >= 1900 &&
                              parsed <= 2030
                            ) {
                              onAction({
                                type: 'OVERRIDE_YEAR',
                                clientId: myClientId,
                                year: parsed,
                              });
                              setEditingYear(false);
                            }
                          }}
                          className="flex-1 rounded-xl bg-cyan-400 py-2 text-xs font-black text-[#0E0A1A]"
                        >
                          Mentés
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingYear(false)}
                          className="rounded-xl bg-white/10 px-3 py-2 text-xs text-white/70"
                        >
                          Mégse
                        </button>
                      </div>
                    ))}
                </div>
              )}

              {isMyTurn ? (
                <button
                  key="cta-next-turn"
                  type="button"
                  onClick={() => {
                    impactLight();
                    onAction({
                      type: 'NEXT_TURN',
                      clientId: myClientId,
                      expectedRound: publicState.roundNumber,
                    });
                  }}
                  className="glow-pink flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-base font-black text-white shadow-xl active:scale-[0.98]"
                >
                  {publicState.players.some(
                    (p) => p.timeline.length >= publicState.settings.targetCards
                  )
                    ? 'Eredményhirdetés 🏆'
                    : 'Következő kör'}
                  <ArrowRight className="h-5 w-5" />
                </button>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/15 p-3.5 text-center text-xs text-white/60">
                  Várakozás, hogy {activePlayer.name} tovább lépjen...
                </div>
              )}
            </div>
          )}
      </main>

      <div className="pt-2">
        <ReactionPickerBar
          onSend={(emoji) => {
            impactLight();
            onAction({ type: 'SEND_REACTION', clientId: myClientId, emoji });
          }}
        />
      </div>

      <ScoreboardModal
        isOpen={showScoreboard}
        players={publicState.players}
        currentPlayerId={activePlayer.id}
        targetCards={publicState.settings.targetCards}
        enableTokens={publicState.settings.enableTokens}
        isHost={isHost}
        hostClientId={publicState.hostClientId}
        onKickPlayer={
          isHost
            ? (targetPlayerId) =>
                onAction({
                  type: 'KICK_PLAYER',
                  clientId: myClientId,
                  targetPlayerId,
                })
            : undefined
        }
        onClose={() => setShowScoreboard(false)}
      />
    </div>
  );
}
