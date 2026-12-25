import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  CalendarCog,
  Check,
  Clock,
  Copy,
  Dices,
  Link2,
  Loader2,
  Music2,
  Palette,
  RefreshCw,
  Settings,
  Share2,
  Trash2,
  Users,
  Wifi,
} from 'lucide-react';
import type {
  AppThemeId,
  GameSettings,
  PlaylistSummary,
  SpotifyUser,
  StealTimerSeconds,
  Track,
  TurnTimerSeconds,
} from '../types/game';
import { MAX_PLAYERS } from '../game/engine';
import { resolveStealBannerText } from '../theme/themes';
import type { GuestConnectionStatus } from '../multiplayer/guestController';
import {
  buildRoomInviteUrl,
  type LobbyState,
} from '../multiplayer/protocol';
import {
  extractPlaylistId,
  fetchPlaylistSummaryById,
  fetchTracksForPlaylists,
  formatPlaylistFailureWarning,
  mergeUserAndSavedPlaylists,
} from '../services/spotifyApi';
import {
  getSavedSharedPlaylistIds,
  getYearOverrides,
  removeYearOverride,
  saveSharedPlaylistId,
  setYearOverride,
  type ConnectionMode,
} from '../services/storage';
import type { TransportDiagnostics } from '../multiplayer/transport';
import { ConnectionModePicker } from './ConnectionModePicker';
import { EmojiPickerModal } from './EmojiPickerModal';
import { TargetCardsPicker } from './TargetCardsPicker';
import { YearEditorModal } from './YearEditorModal';
import {
  isInvalidPlayerName,
  pickFirstAvailableEmoji,
} from '../utils/playerIdentity';

const COLOR_CHOICES = ['#FF2E93', '#00E5FF', '#FFB800', '#22C55E', '#A855F7', '#FF7A00'];

interface HostLobbyProps {
  role: 'host';
  roomCode: string;
  myClientId: string;
  lobby: LobbyState | null;
  spotifyUser: SpotifyUser | null;
  roomPrefs: {
    theme: AppThemeId;
    allowGuestCustomTheme: boolean;
    allowGuestThemeStealText?: boolean;
    stealBannerText: string;
    keepPlayingOnReveal: boolean;
    turnTimerSeconds: TurnTimerSeconds;
    stealTimerSeconds: StealTimerSeconds;
  };
  connectionMode?: ConnectionMode;
  transportStatus?: TransportDiagnostics | null;
  cloudflareConfigured?: boolean;
  onChangeConnectionMode?: (mode: ConnectionMode) => void;
  onMinimizeToHome: () => void;
  onCloseRoom: () => void;
  onOpenSpotifyModal: () => void;
  onOpenSettings: () => void;
  onUpdateRoomPrefs: (
    patch: Partial<{
      theme: AppThemeId;
      allowGuestCustomTheme: boolean;
      allowGuestThemeStealText: boolean;
      stealBannerText: string;
      keepPlayingOnReveal: boolean;
      turnTimerSeconds: TurnTimerSeconds;
      stealTimerSeconds: StealTimerSeconds;
    }>
  ) => void;
  onUpdateHostProfile: (patch: { name?: string; emoji?: string; color?: string }) => void;
  onAssignRandomNamesNow?: () => void;
  onSetHostPlaying: (isPlaying: boolean) => void;
  onUpdateConfig: (settings: GameSettings, tracks: Track[]) => void;
  onRemoveMember: (clientId: string) => void;
  onStartGame: () => void;
}

interface GuestLobbyProps {
  role: 'guest';
  initialRoomCode?: string;
  initialAssignRandomNames?: boolean;
  myClientId: string;
  initialProfile: { name: string; emoji: string; color: string };
  lobby: LobbyState | null;
  connectionStatus: GuestConnectionStatus | 'idle';
  connectionMode?: ConnectionMode;
  transportStatus?: TransportDiagnostics | null;
  cloudflareConfigured?: boolean;
  onChangeConnectionMode?: (mode: ConnectionMode) => void;
  pendingApprovalMessage?: string | null;
  errorMessage: string | null;
  onMinimizeToHome: () => void;
  onLeaveRoom: () => void;
  onOpenSettings: () => void;
  onJoinRoom: (roomCode: string, profile: { name: string; emoji: string; color: string }) => void;
  onUpdateGuestProfile: (patch: { name?: string; emoji?: string; color?: string }) => void;
  onReconnect: () => void;
}

export type MultiplayerLobbyScreenProps = HostLobbyProps | GuestLobbyProps;

export function MultiplayerLobbyScreen(props: MultiplayerLobbyScreenProps) {
  if (props.role === 'host') {
    return <HostLobbyView {...props} />;
  }
  return <GuestLobbyView {...props} />;
}

function HostLobbyView({
  roomCode,
  myClientId,
  lobby,
  spotifyUser,
  roomPrefs,
  connectionMode = 'auto',
  transportStatus = null,
  cloudflareConfigured = false,
  onChangeConnectionMode,
  onMinimizeToHome,
  onCloseRoom,
  onOpenSpotifyModal,
  onOpenSettings,
  onUpdateRoomPrefs,
  onUpdateHostProfile,
  onAssignRandomNamesNow,
  onSetHostPlaying,
  onUpdateConfig,
  onRemoveMember,
  onStartGame,
}: HostLobbyProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [selectedPlaylistIds, setSelectedPlaylistIds] = useState<string[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [playlistInput, setPlaylistInput] = useState('');
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [trackWarning, setTrackWarning] = useState<string | null>(null);
  const [loadedTracks, setLoadedTracks] = useState<Track[]>([]);
  const [duplicatesRemoved, setDuplicatesRemoved] = useState(0);
  const [loadingTracks, setLoadingTracks] = useState(false);

  const [yearOverrides, setYearOverridesState] = useState<Record<string, number>>(
    () => getYearOverrides()
  );
  const [showYearEditor, setShowYearEditor] = useState(false);

  const [targetCards, setTargetCards] = useState(10);
  const [enableTokens, setEnableTokens] = useState(true);
  const [startingTokens, setStartingTokens] = useState(2);
  const [refundTokenOnSuccessfulSteal, setRefundTokenOnSuccessfulSteal] =
    useState(false);
  const [allowEveryoneGuess, setAllowEveryoneGuess] = useState(false);
  const [everyoneGuessWinnerLimit, setEveryoneGuessWinnerLimit] = useState<
    number | null
  >(null);
  const [allowHalfTokensForPartialGuess, setAllowHalfTokensForPartialGuess] =
    useState(false);
  const [allowBuyCardWithTokens, setAllowBuyCardWithTokens] = useState(false);
  const [assignRandomNames, setAssignRandomNames] = useState(false);
  const [showHostEmojiPicker, setShowHostEmojiPicker] = useState(false);
  const [startAtMiddle, setStartAtMiddle] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const hostMember = lobby?.members.find((m) => m.clientId === myClientId);
  const [hostName, setHostName] = useState(hostMember?.name || 'Házigazda');
  const inviteUrl = buildRoomInviteUrl(
    roomCode,
    connectionMode,
    assignRandomNames
  );
  const hostTakenEmojis =
    lobby?.members
      .filter((m) => m.clientId !== myClientId)
      .map((m) => m.emoji) ?? [];
  const guestMemberCount =
    lobby?.members.filter((m) => !m.isHost).length ?? 0;

  useEffect(() => {
    QRCode.toDataURL(inviteUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0E0A1A', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => undefined);
  }, [inviteUrl]);

  const loadPlaylists = useCallback(async () => {
    if (!spotifyUser) return;
    setLoadingPlaylists(true);
    setPlaylistError(null);
    try {
      const list = await mergeUserAndSavedPlaylists(
        spotifyUser.id,
        getSavedSharedPlaylistIds()
      );
      setPlaylists(list);
    } catch (err) {
      setPlaylistError(
        err instanceof Error
          ? err.message
          : 'Nem sikerült betölteni a Spotify listákat.'
      );
    } finally {
      setLoadingPlaylists(false);
    }
  }, [spotifyUser]);

  useEffect(() => {
    if (spotifyUser) {
      loadPlaylists();
    }
  }, [spotifyUser, loadPlaylists]);

  useEffect(() => {
    if (!spotifyUser || selectedPlaylistIds.length === 0) {
      setLoadedTracks([]);
      setDuplicatesRemoved(0);
      setTrackWarning(null);
      return;
    }

    let cancelled = false;
    setLoadingTracks(true);
    setTrackWarning(null);
    setPlaylistError(null);

    fetchTracksForPlaylists(selectedPlaylistIds, yearOverrides)
      .then((res) => {
        if (cancelled) return;
        setLoadedTracks(res.tracks);
        setDuplicatesRemoved(res.duplicatesRemoved);
        setTrackWarning(formatPlaylistFailureWarning(res));
      })
      .catch((err) => {
        if (cancelled) return;
        setPlaylistError(
          err instanceof Error ? err.message : 'Hiba a dalok betöltésekor.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingTracks(false);
      });

    return () => {
      cancelled = true;
    };
  }, [spotifyUser, selectedPlaylistIds, yearOverrides]);

  // Sync lobby config whenever settings or loaded tracks change
  useEffect(() => {
    const settings: GameSettings = {
      targetCards,
      enableTokens,
      startingTokens,
      refundTokenOnSuccessfulSteal,
      allowEveryoneGuess: enableTokens && allowEveryoneGuess,
      everyoneGuessWinnerLimit:
        enableTokens && allowEveryoneGuess ? everyoneGuessWinnerLimit : null,
      allowHalfTokensForPartialGuess:
        enableTokens && allowHalfTokensForPartialGuess,
      allowBuyCardWithTokens: enableTokens && allowBuyCardWithTokens,
      assignRandomNames,
      startAtMiddle,
      playlistIds: selectedPlaylistIds,
      playlistNames: playlists
        .filter((p) => selectedPlaylistIds.includes(p.id))
        .map((p) => p.name),
      isDemoMode: false,
      theme: roomPrefs.theme,
      allowGuestCustomTheme: roomPrefs.allowGuestCustomTheme,
      allowGuestThemeStealText: roomPrefs.allowGuestThemeStealText,
      stealBannerText: resolveStealBannerText(roomPrefs.stealBannerText),
      keepPlayingOnReveal: roomPrefs.keepPlayingOnReveal,
      turnTimerSeconds: roomPrefs.turnTimerSeconds,
      stealTimerSeconds: roomPrefs.stealTimerSeconds,
    };
    onUpdateConfig(settings, loadedTracks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    targetCards,
    enableTokens,
    startingTokens,
    refundTokenOnSuccessfulSteal,
    allowEveryoneGuess,
    everyoneGuessWinnerLimit,
    allowHalfTokensForPartialGuess,
    allowBuyCardWithTokens,
    assignRandomNames,
    startAtMiddle,
    selectedPlaylistIds,
    loadedTracks,
    roomPrefs.theme,
    roomPrefs.allowGuestCustomTheme,
    roomPrefs.allowGuestThemeStealText,
    roomPrefs.stealBannerText,
    roomPrefs.keepPlayingOnReveal,
    roomPrefs.turnTimerSeconds,
    roomPrefs.stealTimerSeconds,
  ]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleCopyInviteUrl = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleAddPlaylistByUrl = async () => {
    setPlaylistError(null);
    const id = extractPlaylistId(playlistInput);
    if (!id) {
      setPlaylistError('Érvénytelen Spotify lista link vagy azonosító.');
      return;
    }
    if (!spotifyUser) {
      onOpenSpotifyModal();
      return;
    }
    try {
      const existing = playlists.find((p) => p.id === id);
      if (!existing) {
        const summary = await fetchPlaylistSummaryById(id, spotifyUser.id);
        setPlaylists((prev) => [summary, ...prev]);
      }
      saveSharedPlaylistId(id);
      setSelectedPlaylistIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      setPlaylistInput('');
    } catch (err) {
      setPlaylistError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni a listát.'
      );
    }
  };

  const playingCount =
    lobby?.members.filter((m) => m.isPlaying).length ?? 1;

  const handleLaunch = () => {
    setStartError(null);
    if (isInvalidPlayerName(hostName)) {
      setStartError('Adj meg magadnak egy valódi nevet (min. 2 karakter, nem lehet „Játékos”)!');
      return;
    }
    if (!spotifyUser) {
      setStartError('Lépj be a Spotify fiókoddal a játék indításához!');
      return;
    }
    if (playingCount < 2) {
      setStartError('Legalább 2 játékos kell a többtelefonos játékhoz!');
      return;
    }
    if (playingCount > MAX_PLAYERS) {
      setStartError(`Legfeljebb ${MAX_PLAYERS} játékos játszhat egyszerre!`);
      return;
    }
    const minRequired = playingCount + 5;
    if (loadedTracks.length < minRequired) {
      setStartError(
        `Legalább ${minRequired} dal szükséges ${playingCount} játékoshoz (most ${loadedTracks.length} van betöltve).`
      );
      return;
    }
    onStartGame();
  };

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-screen w-full max-w-md flex-col px-4 py-4">
      <div className="flex items-center justify-between pb-3">
        <button
          type="button"
          onClick={onMinimizeToHome}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Főmenü
        </button>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00E5FF]/15 px-3 py-1 text-xs font-extrabold text-[#00E5FF]">
            <Wifi className="h-3.5 w-3.5" />
            Házigazda
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 active:scale-95"
            aria-label="Beállítások és témák"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCloseRoom}
            className="rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200"
          >
            Bezárás
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto pb-28">
        {/* Room Code & QR Card */}
        <section className="rounded-3xl border border-[#00E5FF]/40 bg-gradient-to-br from-[#1C1438] to-[#0F1B33] p-4 shadow-xl">
          <div className="flex items-center justify-between gap-4">
            <div className="flex-1">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
                Szobakód a többieknek
              </p>
              <button
                type="button"
                onClick={handleCopyCode}
                className="mt-1 inline-flex items-center gap-2.5 rounded-2xl border border-white/15 bg-[#0E0A1A]/80 px-4 py-2 text-left active:scale-95"
              >
                <span className="font-mono text-3xl font-black tracking-[0.22em] text-white">
                  {roomCode}
                </span>
                {copied ? (
                  <Check className="h-5 w-5 text-[#1DB954]" />
                ) : (
                  <Copy className="h-4 w-4 text-white/50" />
                )}
              </button>
              <p className="mt-2 text-[11px] text-white/65">
                A többiek olvassák be a QR-t (iPhone Safari / Android), vagy lépjenek be a kóddal!
              </p>
              <button
                type="button"
                onClick={handleCopyInviteUrl}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[#00E5FF]/35 bg-[#00E5FF]/15 px-3 py-1.5 text-[11px] font-bold text-cyan-200 active:scale-95"
              >
                {copiedUrl ? (
                  <Check className="h-3.5 w-3.5 text-[#1DB954]" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                {copiedUrl ? 'Meghívó link másolva!' : 'Meghívó link másolása'}
              </button>
            </div>
            {qrDataUrl && (
              <div className="shrink-0 overflow-hidden rounded-2xl border-2 border-white bg-white p-1.5 shadow-lg">
                <img
                  src={qrDataUrl}
                  alt={`QR kód: ${roomCode}`}
                  className="h-24 w-24"
                />
              </div>
            )}
          </div>

          {onChangeConnectionMode && (
            <div className="mt-3.5 border-t border-white/10 pt-3">
              <ConnectionModePicker
                mode={connectionMode}
                onChange={onChangeConnectionMode}
                status={transportStatus}
                cloudflareConfigured={cloudflareConfigured}
                compact
              />
            </div>
          )}
        </section>

        {/* Joined Members */}
        <section className="rounded-3xl border border-white/10 bg-[#1A1230] p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-white/85">
              <Users className="h-4 w-4 text-[#FF2E93]" />
              Játékosok ({playingCount}/{MAX_PLAYERS} játszik)
            </h3>
          </div>

          <div className="mt-3 space-y-2">
            {lobby?.members.map((member) => (
              <div
                key={member.clientId}
                className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0E0A1A]/75 px-3 py-2.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {member.isHost ? (
                    <button
                      type="button"
                      onClick={() => setShowHostEmojiPicker(true)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg ring-1 ring-white/15 active:scale-90"
                      style={{ backgroundColor: `${member.color}25` }}
                      aria-label="Házigazda ikon választása"
                    >
                      {member.emoji}
                    </button>
                  ) : (
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg"
                      style={{ backgroundColor: `${member.color}25` }}
                    >
                      {member.emoji}
                    </div>
                  )}

                  {member.isHost ? (
                    <input
                      type="text"
                      value={hostName}
                      maxLength={18}
                      onChange={(e) => {
                        setHostName(e.target.value);
                        onUpdateHostProfile({ name: e.target.value });
                      }}
                      className="min-w-0 flex-1 bg-transparent text-sm font-bold text-white focus:outline-none"
                    />
                  ) : (
                    <span className="truncate text-sm font-bold text-white">
                      {member.name}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      member.connected ? 'bg-[#1DB954]' : 'bg-amber-400'
                    }`}
                  />
                  {member.isHost ? (
                    <span className="rounded-full bg-[#00E5FF]/20 px-2 py-0.5 text-[10px] font-bold text-[#00E5FF]">
                      {member.isPlaying ? 'Házigazda' : 'Csak DJ'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemoveMember(member.clientId)}
                      className="rounded-lg p-1.5 text-white/40 hover:text-red-300"
                      aria-label="Eltávolítás"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
            <div>
              <p className="text-xs font-bold text-white">A Házigazda is játszik</p>
              <p className="text-[11px] text-white/55">
                Kikapcsolva csak DJ / játékvezető módban vezeted a kört
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSetHostPlaying(!(hostMember?.isPlaying ?? true))}
              className={`h-7 w-12 rounded-full p-1 transition ${
                (hostMember?.isPlaying ?? true) ? 'bg-[#1DB954]' : 'bg-white/20'
              }`}
            >
              <div
                className={`h-5 w-5 rounded-full bg-white transition ${
                  (hostMember?.isPlaying ?? true) ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="mt-3 space-y-2.5 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Dices className="h-3.5 w-3.5 text-[#FFB800]" />
                  Random nevek osztása
                </p>
                <p className="text-[11px] text-white/55">
                  Minden új belépő automatikusan vicces random nevet kap (utána átírhatják)
                </p>
              </div>
              <button
                type="button"
                aria-label="Random nevek osztása"
                onClick={() => setAssignRandomNames((v) => !v)}
                className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${
                  assignRandomNames ? 'bg-[#FFB800]' : 'bg-white/20'
                }`}
              >
                <div
                  className={`h-5 w-5 rounded-full bg-white transition ${
                    assignRandomNames ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            {onAssignRandomNamesNow && guestMemberCount > 0 && (
              <button
                type="button"
                onClick={onAssignRandomNamesNow}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#FFB800]/35 bg-[#FFB800]/10 py-2 text-[11px] font-extrabold text-[#FFB800] active:scale-[0.98]"
              >
                <Dices className="h-3.5 w-3.5" />
                Új random nevek osztása a vendégeknek
              </button>
            )}
          </div>
        </section>

        {/* Music Source */}
        <section className="rounded-3xl border border-white/10 bg-[#1A1230] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-white/85">
              <Music2 className="h-4 w-4 text-[#1DB954]" />
              Spotify listák (keverhető)
            </h3>
            {loadedTracks.length > 0 && (
              <div className="flex flex-wrap items-center justify-end gap-1">
                <span className="rounded-full bg-[#1DB954]/20 px-2.5 py-0.5 text-xs font-bold text-[#1DB954]">
                  {loadedTracks.length} dal kész
                </span>
                {duplicatesRemoved > 0 && (
                  <span className="rounded-full bg-[#00E5FF]/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                    −{duplicatesRemoved} duplikátum
                  </span>
                )}
              </div>
            )}
          </div>

          {!spotifyUser ? (
            <div className="mt-3 rounded-2xl border border-[#1DB954]/35 bg-[#1DB954]/10 p-4 text-center">
              <p className="text-xs font-semibold text-white/80">
                A zenék lejátszásához csak a Házigazdának kell Spotify fiók! Lépj be, és válassz egy vagy több listát (akár megosztott közös listát is).
              </p>
              <button
                type="button"
                onClick={onOpenSpotifyModal}
                className="mt-3 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1DB954] px-5 py-2.5 text-xs font-black text-black shadow-lg active:scale-95"
              >
                <Music2 className="h-4 w-4" />
                Bejelentkezés Spotify-jal
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Link2 className="absolute left-3 top-2.5 h-4 w-4 text-white/40" />
                  <input
                    type="text"
                    value={playlistInput}
                    onChange={(e) => setPlaylistInput(e.target.value)}
                    placeholder="Saját vagy megosztott lista link..."
                    className="w-full rounded-xl border border-white/15 bg-[#0E0A1A] py-2 pl-9 pr-3 text-xs text-white placeholder:text-white/35 focus:border-[#1DB954] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddPlaylistByUrl}
                  className="rounded-xl bg-white/10 px-3 text-xs font-bold text-white"
                >
                  Hozzáad
                </button>
              </div>
              <p className="text-[11px] text-white/50">
                Több listát is kijelölhetsz egyszerre; az ismétlődő daloknál a régebbi év marad meg. Másik családtag listáját „Közös lista / Invite collaborators” módban érdemes megosztani.
              </p>

              {playlistError && (
                <div className="rounded-xl bg-red-500/15 p-2.5 text-xs text-red-100">
                  {playlistError}
                </div>
              )}
              {trackWarning && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-500/15 p-2.5 text-xs text-amber-100">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <span>{trackWarning}</span>
                </div>
              )}

              {loadingPlaylists ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-white/60">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Listák betöltése...
                </div>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {playlists.map((pl) => {
                    const selected = selectedPlaylistIds.includes(pl.id);
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() =>
                          setSelectedPlaylistIds((prev) =>
                            prev.includes(pl.id)
                              ? prev.filter((x) => x !== pl.id)
                              : [...prev, pl.id]
                          )
                        }
                        className={`flex w-full items-center justify-between gap-2.5 rounded-2xl border p-2 text-left transition ${
                          selected
                            ? 'border-[#1DB954] bg-[#1DB954]/15'
                            : 'border-white/10 bg-white/[0.03]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-white">
                            {pl.name}
                          </p>
                          <p className="text-[11px] text-white/55">
                            {pl.trackCount} dal • {pl.ownerName}
                            {pl.collaborative ? (
                              <span className="ml-1.5 rounded bg-[#00E5FF]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#00E5FF]">
                                Közös lista
                              </span>
                            ) : !pl.isOwnedOrCollaborative ? (
                              <span className="ml-1.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                                Külső
                              </span>
                            ) : (
                              <span className="ml-1.5 rounded bg-[#1DB954]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#1DB954]">
                                Saját
                              </span>
                            )}
                          </p>
                        </div>
                        <div
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? 'border-[#1DB954] bg-[#1DB954] text-black'
                              : 'border-white/25'
                          }`}
                        >
                          {selected && <Check className="h-3 w-3 stroke-[3]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {loadedTracks.length > 0 && (
            <button
              type="button"
              onClick={() => setShowYearEditor(true)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 py-2 text-xs font-bold text-white/85"
            >
              <CalendarCog className="h-4 w-4 text-[#FFB800]" />
              Évszámok ellenőrzése (Spoiler!)
            </button>
          )}
        </section>

        {/* Rules */}
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1230] p-4">
          <div>
            <p className="mb-2 text-xs font-semibold text-white/65">Győzelmi cél</p>
            <TargetCardsPicker
              value={targetCards}
              onChange={setTargetCards}
              variant="lobby"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">
              Zsetonok és Lopás
            </span>
            <button
              type="button"
              onClick={() => setEnableTokens((v) => !v)}
              className={`h-7 w-12 rounded-full p-1 transition ${
                enableTokens ? 'bg-[#1DB954]' : 'bg-white/20'
              }`}
            >
              <div
                className={`h-5 w-5 rounded-full bg-white transition ${
                  enableTokens ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {enableTokens && (
            <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0E0A1A]/75 p-3">
              <div>
                <p className="mb-1.5 text-[11px] font-bold text-white/75">
                  Kezdő zsetonszám (🪙)
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {[2, 3, 4, 5].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setStartingTokens(count)}
                      className={`rounded-xl border py-1 text-xs font-black transition ${
                        startingTokens === count
                          ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                          : 'border-white/15 bg-white/5 text-white/70'
                      }`}
                    >
                      {count} 🪙
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-white">
                  Sikeres lopásnál visszajár az 1 🪙
                </span>
                <button
                  type="button"
                  onClick={() => setRefundTokenOnSuccessfulSteal((v) => !v)}
                  className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition ${
                    refundTokenOnSuccessfulSteal ? 'bg-[#00E5FF]' : 'bg-white/20'
                  }`}
                >
                  <div
                    className={`h-5 w-5 rounded-full bg-white transition ${
                      refundTokenOnSuccessfulSteal
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                <div>
                  <p className="text-[11px] font-bold text-white">
                    ½ Fél zseton részeredményért
                  </p>
                  <p className="text-[10px] text-white/55">
                    Csak előadó vagy csak cím: +0,5 🪙 (kettőből 1 egész lesz).
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Fél zseton részeredményért"
                  onClick={() => setAllowHalfTokensForPartialGuess((v) => !v)}
                  className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition ${
                    allowHalfTokensForPartialGuess
                      ? 'bg-[#FFB800]'
                      : 'bg-white/20'
                  }`}
                >
                  <div
                    className={`h-5 w-5 rounded-full bg-white transition ${
                      allowHalfTokensForPartialGuess
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                <div>
                  <p className="text-[11px] font-bold text-white">
                    🃏 Kártya vásárlása 3 zsetonért
                  </p>
                  <p className="text-[10px] text-white/55">
                    Alapból kikapcsolva. Bekapcsolva 3 🪙-ért kártya vehető.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Kártya vásárlása 3 zsetonért"
                  onClick={() => setAllowBuyCardWithTokens((v) => !v)}
                  className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition ${
                    allowBuyCardWithTokens ? 'bg-[#00E5FF]' : 'bg-white/20'
                  }`}
                >
                  <div
                    className={`h-5 w-5 rounded-full bg-white transition ${
                      allowBuyCardWithTokens
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold text-white">
                      ✍️ Mindenki tippelhet egyszerre
                    </p>
                    <p className="text-[10px] text-white/55">
                      Mindenki beírhatja az előadót és címet; nincs 5 zseton korlát!
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Mindenki tippelhet egyszerre"
                    onClick={() => setAllowEveryoneGuess((v) => !v)}
                    className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition ${
                      allowEveryoneGuess ? 'bg-[#1DB954]' : 'bg-white/20'
                    }`}
                  >
                    <div
                      className={`h-5 w-5 rounded-full bg-white transition ${
                        allowEveryoneGuess ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {allowEveryoneGuess && (
                  <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEveryoneGuessWinnerLimit(null)}
                        className={`rounded-lg border py-1.5 text-[11px] font-extrabold transition ${
                          everyoneGuessWinnerLimit === null
                            ? 'border-[#1DB954] bg-[#1DB954]/20 text-[#1DB954]'
                            : 'border-white/15 bg-white/5 text-white/70'
                        }`}
                      >
                        ♾️ Limit nélküli
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEveryoneGuessWinnerLimit((prev) => prev ?? 3)
                        }
                        className={`rounded-lg border py-1.5 text-[11px] font-extrabold transition ${
                          everyoneGuessWinnerLimit !== null
                            ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                            : 'border-white/15 bg-white/5 text-white/70'
                        }`}
                      >
                        ⚡ Első N leggyorsabb
                      </button>
                    </div>
                    {everyoneGuessWinnerLimit !== null && (
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-white/75">
                          Hány leggyorsabb kapjon +1 🪙-t:
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setEveryoneGuessWinnerLimit((prev) =>
                                Math.max(1, (prev ?? 3) - 1)
                              )
                            }
                            className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 font-black text-white"
                          >
                            −
                          </button>
                          <span className="w-6 text-center text-xs font-black text-[#FFB800]">
                            {everyoneGuessWinnerLimit}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setEveryoneGuessWinnerLimit((prev) =>
                                Math.min(10, (prev ?? 3) + 1)
                              )
                            }
                            className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 font-black text-white"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E0A1A]/75 p-3">
            <p className="text-[11px] font-bold text-white/75">
              Visszaszámláló kör / lopás
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {([0, 30, 45, 60] as TurnTimerSeconds[]).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onUpdateRoomPrefs({ turnTimerSeconds: sec })}
                  className={`rounded-xl border py-1 text-[11px] font-extrabold transition ${
                    roomPrefs.turnTimerSeconds === sec
                      ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                      : 'border-white/15 bg-white/5 text-white/70'
                  }`}
                >
                  {sec === 0 ? 'Ki' : `${sec} mp`}
                </button>
              ))}
            </div>
            {enableTokens && (
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {([0, 15, 25] as StealTimerSeconds[]).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onUpdateRoomPrefs({ stealTimerSeconds: sec })}
                    className={`rounded-xl border py-1 text-[11px] font-extrabold transition ${
                      roomPrefs.stealTimerSeconds === sec
                        ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF]'
                        : 'border-white/15 bg-white/5 text-white/70'
                    }`}
                  >
                    {sec === 0 ? 'Lopás: Ki' : `Lopás: ${sec} mp`}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">
              Dal indítása 30 mp-től
            </span>
            <button
              type="button"
              onClick={() => setStartAtMiddle((v) => !v)}
              className={`h-7 w-12 rounded-full p-1 transition ${
                startAtMiddle ? 'bg-[#FF2E93]' : 'bg-white/20'
              }`}
            >
              <div
                className={`h-5 w-5 rounded-full bg-white transition ${
                  startAtMiddle ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {enableTokens && (
            <div className="space-y-2 border-t border-white/10 pt-3">
              <label className="block">
                <span className="text-xs font-bold text-white/85">
                  Lopás felirat szövege (pl. CSÓRÁS TIME!)
                </span>
                <input
                  type="text"
                  value={roomPrefs.stealBannerText}
                  maxLength={32}
                  onChange={(e) =>
                    onUpdateRoomPrefs({ stealBannerText: e.target.value })
                  }
                  placeholder="LOPÁS IDŐ!"
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs font-black uppercase tracking-wide text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                />
              </label>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 py-2 text-xs font-bold text-white/85 hover:bg-white/10"
          >
            <Palette className="h-4 w-4 text-[#FFB800]" />
            Téma & vendég téma-engedély ({roomPrefs.theme.toUpperCase()})
          </button>
        </section>

        {startError && (
          <div className="rounded-2xl border border-red-400/40 bg-red-500/15 p-3 text-xs font-semibold text-red-100">
            {startError}
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md bg-gradient-to-t from-[#0E0A1A] via-[#0E0A1A]/95 to-transparent px-4 pb-5 pt-6">
        <button
          type="button"
          disabled={loadingTracks}
          onClick={handleLaunch}
          className="glow-pink flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-base font-black text-white shadow-2xl transition active:scale-[0.98] disabled:opacity-50"
        >
          {loadingTracks && <Loader2 className="h-5 w-5 animate-spin" />}
          Játék indítása! 🎉 ({playingCount} fő)
        </button>
      </div>

      <YearEditorModal
        isOpen={showYearEditor}
        tracks={loadedTracks}
        yearOverrides={yearOverrides}
        onChangeYear={(tid, y) => setYearOverridesState(setYearOverride(tid, y))}
        onResetYear={(tid) => setYearOverridesState(removeYearOverride(tid))}
        onClose={() => setShowYearEditor(false)}
      />

      <EmojiPickerModal
        isOpen={showHostEmojiPicker}
        selectedEmoji={hostMember?.emoji || '🦊'}
        takenEmojis={hostTakenEmojis}
        onSelect={(nextEmoji) => onUpdateHostProfile({ emoji: nextEmoji })}
        onClose={() => setShowHostEmojiPicker(false)}
      />
    </div>
  );
}

function GuestLobbyView({
  initialRoomCode = '',
  initialAssignRandomNames = false,
  myClientId,
  initialProfile,
  lobby,
  connectionStatus,
  connectionMode = 'auto',
  transportStatus = null,
  cloudflareConfigured = false,
  onChangeConnectionMode,
  pendingApprovalMessage,
  errorMessage,
  onMinimizeToHome,
  onLeaveRoom,
  onOpenSettings,
  onJoinRoom,
  onUpdateGuestProfile,
  onReconnect,
}: GuestLobbyProps) {
  const [codeInput, setCodeInput] = useState(initialRoomCode.toUpperCase());
  const [name, setName] = useState(
    isInvalidPlayerName(initialProfile.name) ? '' : initialProfile.name
  );
  const [emoji, setEmoji] = useState(() =>
    pickFirstAvailableEmoji([], initialProfile.emoji)
  );
  const [color] = useState(
    initialProfile.color || COLOR_CHOICES[Math.floor(Math.random() * COLOR_CHOICES.length)]
  );
  const [submitted, setSubmitted] = useState(Boolean(lobby));
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameInputFocused, setNameInputFocused] = useState(false);

  const myMember = lobby?.members.find((m) => m.clientId === myClientId);
  const isInLobby = Boolean(myMember);
  const takenEmojis =
    lobby?.members
      .filter((m) => m.clientId !== myClientId)
      .map((m) => m.emoji) ?? [];

  useEffect(() => {
    if (!myMember) return;
    if (myMember.emoji && myMember.emoji !== emoji) {
      setEmoji(myMember.emoji);
    }
    if (!nameInputFocused && myMember.name && myMember.name !== name) {
      setName(myMember.name);
      setNameError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myMember?.name, myMember?.emoji, nameInputFocused]);

  const handleSubmitJoin = () => {
    const cleaned = codeInput.trim().toUpperCase();
    if (cleaned.length < 4) return;
    const trimmedName = name.trim();
    if (!initialAssignRandomNames && isInvalidPlayerName(trimmedName)) {
      setNameError(
        'Adj meg egy valódi nevet (min. 2 karakter, nem lehet „Játékos”)!'
      );
      return;
    }
    setNameError(null);
    setSubmitted(true);
    onJoinRoom(cleaned, {
      name: trimmedName,
      emoji,
      color,
    });
  };

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-screen w-full max-w-md flex-col px-4 py-4">
      <div className="flex items-center justify-between pb-4">
        <button
          type="button"
          onClick={submitted ? onMinimizeToHome : onLeaveRoom}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          {submitted ? 'Főmenü' : 'Vissza'}
        </button>
        <span className="text-sm font-black text-white">Csatlakozás szobához</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 active:scale-95"
            aria-label="Beállítások és témák"
          >
            <Settings className="h-4 w-4" />
          </button>
          {submitted && (
            <button
              type="button"
              onClick={onLeaveRoom}
              className="rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200"
            >
              Kilépés
            </button>
          )}
        </div>
      </div>

      {!submitted ? (
        <div className="flex flex-1 flex-col justify-between gap-5 pb-4">
          <div className="space-y-4 rounded-3xl border border-white/15 bg-[#1A1230] p-5 shadow-xl">
            <label className="block">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#00E5FF]">
                4 karakteres szobakód
              </span>
              <input
                type="text"
                value={codeInput}
                maxLength={6}
                autoCapitalize="characters"
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="pl. K7M4"
                className="mt-2 w-full rounded-2xl border border-white/20 bg-[#0E0A1A] py-4 text-center font-mono text-3xl font-black tracking-[0.25em] text-white placeholder:text-white/25 focus:border-[#00E5FF] focus:outline-none"
              />
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowEmojiPicker(true)}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-[#0E0A1A] text-3xl active:scale-90"
                title="Ikon választása"
                aria-label="Ikon választása"
              >
                {emoji}
              </button>
              <label className="min-w-0 flex-1">
                <span className="text-xs font-bold uppercase tracking-wider text-white/60">
                  {initialAssignRandomNames ? 'Neved (opcionális)' : 'Neved *'}
                </span>
                <input
                  type="text"
                  value={name}
                  maxLength={18}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  placeholder={
                    initialAssignRandomNames
                      ? 'Automatikus random név...'
                      : 'Add meg a neved...'
                  }
                  className="mt-1 w-full rounded-2xl border border-white/15 bg-[#0E0A1A] px-3.5 py-2.5 text-sm font-bold text-white focus:border-[#FF2E93] focus:outline-none"
                />
              </label>
            </div>

            {initialAssignRandomNames && (
              <p className="rounded-xl border border-[#FFB800]/35 bg-[#FFB800]/10 px-3 py-2 text-[11px] font-semibold text-amber-100">
                🎲 A Házigazda random nevet oszt csatlakozáskor — belépés után a váróteremben átírhatod!
              </p>
            )}

            {nameError && (
              <p className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-100">
                {nameError}
              </p>
            )}

            {onChangeConnectionMode && (
              <div className="border-t border-white/10 pt-3">
                <ConnectionModePicker
                  mode={connectionMode}
                  onChange={onChangeConnectionMode}
                  cloudflareConfigured={cloudflareConfigured}
                />
              </div>
            )}
          </div>

          {errorMessage && (
            <div className="rounded-2xl border border-red-400/40 bg-red-500/15 p-3 text-xs text-red-100">
              {errorMessage}
            </div>
          )}

          <button
            type="button"
            disabled={codeInput.trim().length < 4}
            onClick={handleSubmitJoin}
            className="glow-cyan flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#00E5FF] to-[#3B82F6] py-4 text-base font-black text-[#0E0A1A] shadow-xl transition active:scale-[0.98] disabled:opacity-40"
          >
            Csatlakozás a szobához 🚀
          </button>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-4">
          {/* Connection status */}
          <div
            className={`flex items-center justify-between rounded-2xl border p-3.5 text-xs font-bold ${
              isInLobby && connectionStatus === 'connected'
                ? 'border-[#1DB954]/50 bg-[#1DB954]/15 text-[#1DB954]'
                : 'border-amber-400/40 bg-amber-500/15 text-amber-100'
            }`}
          >
            <div className="flex items-center gap-2">
              {isInLobby && connectionStatus === 'connected' ? (
                <>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#1DB954]" />
                  <span>Csatlakozva a(z) {codeInput} szobához</span>
                </>
              ) : (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Kapcsolódás a Házigazdához ({codeInput})...</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onReconnect}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1 text-[11px] text-white"
            >
              <RefreshCw className="h-3 w-3" />
              Újra
            </button>
          </div>

          {onChangeConnectionMode && (
            <div className="rounded-2xl border border-white/10 bg-[#1A1230]/80 p-3">
              <ConnectionModePicker
                mode={connectionMode}
                onChange={onChangeConnectionMode}
                status={transportStatus}
                cloudflareConfigured={cloudflareConfigured}
                compact
              />
            </div>
          )}

          {errorMessage && (
            <div className="rounded-2xl border border-red-400/40 bg-red-500/15 p-3 text-xs text-red-100">
              {errorMessage}
            </div>
          )}

          {/* Profile tweak in lobby */}
          <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#1A1230] p-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowEmojiPicker(true)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0E0A1A] text-2xl ring-1 ring-white/15 active:scale-90"
                aria-label="Ikon választása"
              >
                {emoji}
              </button>
              <input
                type="text"
                value={name}
                maxLength={18}
                onFocus={() => setNameInputFocused(true)}
                onBlur={() => setNameInputFocused(false)}
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  if (isInvalidPlayerName(val)) {
                    setNameError(
                      'A név legalább 2 karakter legyen, és nem lehet „Játékos”!'
                    );
                  } else {
                    setNameError(null);
                    onUpdateGuestProfile({ name: val.trim() });
                  }
                }}
                placeholder="Neved..."
                className="min-w-0 flex-1 bg-transparent text-sm font-bold text-white focus:outline-none"
              />
            </div>
            {nameError && (
              <p className="text-[11px] font-semibold text-rose-200">
                {nameError}
              </p>
            )}
          </div>

          {lobby && (
            <>
              <div className="rounded-3xl border border-white/10 bg-[#1A1230] p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-white/60">
                  Bent lévő játékosok ({lobby.members.filter((m) => m.isPlaying).length})
                </p>
                <div className="mt-3 space-y-2">
                  {lobby.members.map((m) => (
                    <div
                      key={m.clientId}
                      className="flex items-center justify-between rounded-2xl bg-[#0E0A1A]/70 px-3 py-2 text-sm font-bold"
                    >
                      <div className="flex items-center gap-2">
                        <span>{m.emoji}</span>
                        <span>{m.name}</span>
                        {m.clientId === myClientId && (
                          <span className="rounded-full bg-[#FF2E93]/25 px-2 py-0.5 text-[10px] text-pink-200">
                            Te
                          </span>
                        )}
                      </div>
                      <span
                        className={`h-2 w-2 rounded-full ${
                          m.connected ? 'bg-[#1DB954]' : 'bg-amber-400'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-white/75 space-y-1">
                <p>
                  🎵 <strong>Lista:</strong>{' '}
                  {lobby.settings.playlistNames.join(', ') || 'Kiválasztás alatt...'} ({lobby.trackCount} dal)
                </p>
                <p>
                  🏆 <strong>Cél:</strong> {lobby.settings.targetCards} kártya •{' '}
                  {lobby.settings.enableTokens
                    ? `${lobby.settings.startingTokens} kezdő 🪙${
                        lobby.settings.refundTokenOnSuccessfulSteal
                          ? ' (sikeres lopás visszajár)'
                          : ''
                      }`
                    : 'Zsetonok KI'}
                </p>
                {lobby.settings.allowEveryoneGuess && (
                  <p>
                    ✍️ <strong>Mindenki tippelhet:</strong>{' '}
                    {lobby.settings.everyoneGuessWinnerLimit
                      ? `Első ${lobby.settings.everyoneGuessWinnerLimit} leggyorsabb kap +1 🪙-t`
                      : 'Limit nélküli (+1 🪙 mindenkinek, aki eltalálja)'}
                    {lobby.settings.allowHalfTokensForPartialGuess
                      ? ' • fél zseton (+0,5 🪙) BE'
                      : ''}
                    {' '}• nincs 5 zseton korlát
                  </p>
                )}
                {!lobby.settings.allowEveryoneGuess &&
                  lobby.settings.allowHalfTokensForPartialGuess && (
                    <p>
                      ½ <strong>Fél zseton:</strong> csak előadó vagy csak cím = +0,5 🪙
                    </p>
                  )}
                {lobby.settings.enableTokens && (
                  <p>
                    🃏 <strong>Kártyavásárlás (3 🪙):</strong>{' '}
                    {lobby.settings.allowBuyCardWithTokens ? 'BE' : 'KI'}
                  </p>
                )}
                {((lobby.settings.turnTimerSeconds ?? 0) > 0 ||
                  (lobby.settings.stealTimerSeconds ?? 0) > 0) && (
                  <p>
                    ⏱️ <strong>Időzítő:</strong>{' '}
                    {(lobby.settings.turnTimerSeconds ?? 0) > 0
                      ? `${lobby.settings.turnTimerSeconds} mp tipp`
                      : 'Nincs tipp limit'}{' '}
                    •{' '}
                    {(lobby.settings.stealTimerSeconds ?? 0) > 0
                      ? `${lobby.settings.stealTimerSeconds} mp lopás`
                      : 'Nincs lopás limit'}
                  </p>
                )}
              </div>
            </>
          )}

          {pendingApprovalMessage ? (
            <div className="rounded-3xl border border-[#00E5FF]/45 bg-[#00E5FF]/10 p-5 text-center shadow-lg">
              <Clock className="mx-auto h-8 w-8 animate-pulse text-[#00E5FF]" />
              <p className="mt-2.5 text-sm font-black text-white">
                Menetközbeni csatlakozás folyamatban
              </p>
              <p className="mt-1 text-xs leading-relaxed text-cyan-100">
                {pendingApprovalMessage}
              </p>
              <p className="mt-2 text-[11px] text-white/60">
                A Házigazda most választja ki, hány kezdőkártyával szállsz be. Amint elfogad, automatikusan belépsz a játékba!
              </p>
            </div>
          ) : (
            <div className="mt-auto rounded-2xl border border-dashed border-white/15 p-4 text-center text-xs text-white/60">
              Várakozás, amíg a Házigazda elindítja a játékot...
            </div>
          )}
        </div>
      )}

      <EmojiPickerModal
        isOpen={showEmojiPicker}
        selectedEmoji={emoji}
        takenEmojis={takenEmojis}
        onSelect={(nextEmoji) => {
          setEmoji(nextEmoji);
          if (submitted) {
            onUpdateGuestProfile({ emoji: nextEmoji });
          }
        }}
        onClose={() => setShowEmojiPicker(false)}
      />
    </div>
  );
}
