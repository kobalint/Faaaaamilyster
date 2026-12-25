import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarCog,
  Check,
  Link2,
  Loader2,
  Music2,
  Plus,
  Settings,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AppThemeId,
  GameSettings,
  PlayerSetupInput,
  PlaylistSummary,
  SpotifyUser,
  StealTimerSeconds,
  Track,
  TurnTimerSeconds,
} from '../types/game';
import { MAX_PLAYERS } from '../game/engine';
import { resolveStealBannerText } from '../theme/themes';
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
} from '../services/storage';
import {
  isInvalidPlayerName,
  pickFirstAvailableEmoji,
  pickUniqueRandomName,
} from '../utils/playerIdentity';
import { EmojiPickerModal } from './EmojiPickerModal';
import { TargetCardsPicker } from './TargetCardsPicker';
import { YearEditorModal } from './YearEditorModal';

const PLAYER_PRESETS = [
  { color: '#FF2E93', emoji: '🦊' },
  { color: '#00E5FF', emoji: '🐻' },
  { color: '#FFB800', emoji: '🚀' },
  { color: '#22C55E', emoji: '🐸' },
  { color: '#A855F7', emoji: '🦄' },
  { color: '#FF7A00', emoji: '🦁' },
  { color: '#EC4899', emoji: '🦋' },
  { color: '#38BDF8', emoji: '🐬' },
  { color: '#84CC16', emoji: '🎸' },
  { color: '#F43F5E', emoji: '🎧' },
];

interface GameSetupScreenProps {
  mode: 'board' | 'dj';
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
  onBack: () => void;
  onOpenSpotifyModal: () => void;
  onOpenSettings: () => void;
  onStartBoardGame: (
    players: PlayerSetupInput[],
    tracks: Track[],
    settings: GameSettings
  ) => void;
  onStartDjMode: (tracks: Track[], settings: GameSettings) => void;
}

export function GameSetupScreen({
  mode,
  spotifyUser,
  roomPrefs,
  onBack,
  onOpenSpotifyModal,
  onOpenSettings,
  onStartBoardGame,
  onStartDjMode,
}: GameSetupScreenProps) {
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [selectedPlaylistIds, setSelectedPlaylistIds] = useState<string[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [playlistInput, setPlaylistInput] = useState('');
  const [playlistError, setPlaylistError] = useState<string | null>(null);

  const [loadedTracks, setLoadedTracks] = useState<Track[]>([]);
  const [duplicatesRemoved, setDuplicatesRemoved] = useState(0);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [trackWarning, setTrackWarning] = useState<string | null>(null);
  const [yearOverrides, setYearOverridesState] = useState<Record<string, number>>(
    () => getYearOverrides()
  );
  const [showYearEditor, setShowYearEditor] = useState(false);

  const [players, setPlayers] = useState<PlayerSetupInput[]>([
    { id: 'p1', name: 'Anya', ...PLAYER_PRESETS[0] },
    { id: 'p2', name: 'Apa', ...PLAYER_PRESETS[1] },
    { id: 'p3', name: 'Gyerekek', ...PLAYER_PRESETS[2] },
  ]);

  const [targetCards, setTargetCards] = useState(10);
  const [enableTokens, setEnableTokens] = useState(true);
  const [startingTokens, setStartingTokens] = useState(2);
  const [refundTokenOnSuccessfulSteal, setRefundTokenOnSuccessfulSteal] =
    useState(false);
  const [allowEveryoneGuess, setAllowEveryoneGuess] = useState(false);
  const [allowHalfTokensForPartialGuess, setAllowHalfTokensForPartialGuess] =
    useState(false);
  const [allowBuyCardWithTokens, setAllowBuyCardWithTokens] = useState(false);
  const [emojiPickerPlayerId, setEmojiPickerPlayerId] = useState<string | null>(
    null
  );
  const [turnTimerSeconds, setTurnTimerSeconds] = useState<TurnTimerSeconds>(0);
  const [stealTimerSeconds, setStealTimerSeconds] =
    useState<StealTimerSeconds>(0);
  const [startAtMiddle, setStartAtMiddle] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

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
          : 'Nem sikerült betölteni a Spotify lejátszási listákat.'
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

  // Load tracks whenever selected playlists change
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
          err instanceof Error
            ? err.message
            : 'Hiba történt a dalok betöltésekor.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingTracks(false);
      });

    return () => {
      cancelled = true;
    };
  }, [spotifyUser, selectedPlaylistIds, yearOverrides]);

  const togglePlaylist = (id: string) => {
    setSelectedPlaylistIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAddPlaylistByUrl = async () => {
    setPlaylistError(null);
    const id = extractPlaylistId(playlistInput);
    if (!id) {
      setPlaylistError(
        'Érvénytelen Spotify lista link vagy azonosító. Pl.: https://open.spotify.com/playlist/...'
      );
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
        err instanceof Error
          ? err.message
          : 'Nem sikerült betölteni ezt a lejátszási listát.'
      );
    }
  };

  const handleAddPlayer = () => {
    if (players.length >= MAX_PLAYERS) return;
    setPlayers((prev) => {
      const preset = PLAYER_PRESETS[prev.length % PLAYER_PRESETS.length];
      const nextEmoji = pickFirstAvailableEmoji(
        prev.map((p) => p.emoji),
        preset.emoji
      );
      const nextName = pickUniqueRandomName(prev.map((p) => p.name));
      return [
        ...prev,
        {
          id: `p-${Date.now()}-${prev.length + 1}`,
          name: nextName,
          color: preset.color,
          emoji: nextEmoji,
        },
      ];
    });
  };

  const handleAssignRandomNames = () => {
    setPlayers((prev) => {
      const used = new Set<string>();
      return prev.map((p) => {
        const nextName = pickUniqueRandomName(used);
        used.add(nextName);
        return { ...p, name: nextName };
      });
    });
  };

  const handleRemovePlayer = (id: string) => {
    if (players.length <= 2) return;
    setPlayers((prev) => prev.filter((p) => p.id !== id));
  };

  const handleChangeYear = (trackId: string, year: number) => {
    const next = setYearOverride(trackId, year);
    setYearOverridesState(next);
  };

  const handleResetYear = (trackId: string) => {
    const next = removeYearOverride(trackId);
    setYearOverridesState(next);
  };

  const handleLaunch = () => {
    setStartError(null);
    const tracks = loadedTracks;

    if (tracks.length === 0) {
      setStartError('Válassz legalább egy lejátszási listát, amelyben vannak dalok!');
      return;
    }

    const settings: GameSettings = {
      targetCards,
      enableTokens,
      startingTokens,
      refundTokenOnSuccessfulSteal,
      allowEveryoneGuess,
      everyoneGuessWinnerLimit: null,
      allowHalfTokensForPartialGuess,
      allowBuyCardWithTokens,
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
      turnTimerSeconds,
      stealTimerSeconds,
    };

    if (mode === 'dj') {
      onStartDjMode(tracks, settings);
      return;
    }

    if (players.some((p) => isInvalidPlayerName(p.name))) {
      setStartError(
        'Minden játékosnak adj meg egy valódi nevet (nem lehet üres vagy „Játékos”)!'
      );
      return;
    }

    const minRequired = players.length + 5;
    if (tracks.length < minRequired) {
      setStartError(
        `Legalább ${minRequired} dal kell ${players.length} játékoshoz (most ${tracks.length} van betöltve).`
      );
      return;
    }

    onStartBoardGame(players, tracks, settings);
  };

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-screen w-full max-w-md flex-col px-4 py-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Vissza
        </button>
        <h2 className="text-base font-black tracking-tight text-white">
          {mode === 'dj' ? 'DJ mód beállítása' : 'Új játék beállítása'}
        </h2>
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 active:scale-95"
          aria-label="Beállítások és témák"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto pb-28">
        {/* 1. Music Source & Playlists */}
        <section className="rounded-3xl border border-white/10 bg-[#1A1230] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-white/85">
              <Music2 className="h-4 w-4 text-[#1DB954]" />
              1. Spotify listák (több is választható)
            </h3>
            {loadedTracks.length > 0 && (
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <span className="rounded-full bg-[#1DB954]/20 px-2.5 py-0.5 text-xs font-bold text-[#1DB954]">
                  {loadedTracks.length} egyedi dal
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
                A játékhoz válassz egy vagy több Spotify lejátszási listát (sajátot vagy közösen szerkesztett linket).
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
            <div className="mt-3 space-y-3">
              {/* Paste URL */}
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
                  className="rounded-xl bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/15"
                >
                  Hozzáad
                </button>
              </div>
              <p className="text-[11px] text-white/50">
                Tipp: több listát is kipipálhatsz egyszerre — az azonos számokat a régebbi évvel keverjük össze! Más listájánál kérd meg, hogy állítsa „Közös lista / Invite collaborators” módra.
              </p>

              {playlistError && (
                <div className="rounded-xl border border-red-400/35 bg-red-500/15 p-2.5 text-xs text-red-100">
                  {playlistError}
                </div>
              )}

              {trackWarning && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 p-2.5 text-xs text-amber-100">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <span>{trackWarning}</span>
                </div>
              )}

              {loadingPlaylists ? (
                <div className="flex items-center justify-center gap-2 py-6 text-xs text-white/60">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Lejátszási listák betöltése...
                </div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {playlists.map((pl) => {
                    const selected = selectedPlaylistIds.includes(pl.id);
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => togglePlaylist(pl.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-2.5 text-left transition ${
                          selected
                            ? 'border-[#1DB954] bg-[#1DB954]/15'
                            : 'border-white/10 bg-white/[0.03] hover:bg-white/5'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {pl.imageUrl ? (
                            <img
                              src={pl.imageUrl}
                              alt={pl.name}
                              className="h-10 w-10 shrink-0 rounded-xl object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10">
                              <Music2 className="h-4 w-4 text-white/50" />
                            </div>
                          )}
                          <div className="min-w-0">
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
                        </div>
                        <div
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? 'border-[#1DB954] bg-[#1DB954] text-black'
                              : 'border-white/25'
                          }`}
                        >
                          {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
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
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-white/85 hover:bg-white/10"
            >
              <CalendarCog className="h-4 w-4 text-[#FFB800]" />
              Évszámok ellenőrzése / javítása (Spoiler!)
            </button>
          )}
        </section>

        {/* 2. Players (only in Board mode) */}
        {mode === 'board' && (
          <section className="rounded-3xl border border-white/10 bg-[#1A1230] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-white/85">
                <Users className="h-4 w-4 text-[#FF2E93]" />
                2. Játékosok ({players.length}/{MAX_PLAYERS})
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAssignRandomNames}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#00E5FF]/35 bg-[#00E5FF]/15 px-2 py-1 text-[11px] font-bold text-cyan-200"
                  title="Vicces random nevek osztása"
                >
                  🎲 Random
                </button>
                {players.length < MAX_PLAYERS && (
                  <button
                    type="button"
                    onClick={handleAddPlayer}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#FF2E93]/20 px-2.5 py-1 text-xs font-bold text-[#FF2E93]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Új játékos
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {players.map((player) => (
                <div
                  key={player.id}
                  className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0E0A1A]/70 p-2"
                >
                  <button
                    type="button"
                    onClick={() => setEmojiPickerPlayerId(player.id)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl ring-1 ring-white/15 transition active:scale-90"
                    style={{ backgroundColor: `${player.color}25` }}
                    title="Egyedi ikon választása"
                  >
                    {player.emoji}
                  </button>
                  <input
                    type="text"
                    value={player.name}
                    maxLength={18}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPlayers((prev) =>
                        prev.map((p) =>
                          p.id === player.id ? { ...p, name: val } : p
                        )
                      );
                    }}
                    className="min-w-0 flex-1 bg-transparent px-1 text-sm font-bold text-white focus:outline-none"
                  />
                  {players.length > 2 && (
                    <button
                      type="button"
                      onClick={() => handleRemovePlayer(player.id)}
                      className="rounded-xl p-2 text-white/40 hover:text-red-300"
                      aria-label="Játékos törlése"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 3. Rules */}
        <section className="rounded-3xl border border-white/10 bg-[#1A1230] p-4 space-y-4">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-white/85">
            {mode === 'board' ? '3. Játékszabályok' : '2. Lejátszási opció'}
          </h3>

          {mode === 'board' && (
            <>
              <div>
                <p className="mb-2 text-xs font-semibold text-white/65">
                  Győzelmi cél (összegyűjtendő kártyák)
                </p>
                <TargetCardsPicker
                  value={targetCards}
                  onChange={setTargetCards}
                  variant="setup"
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-white">
                    Zsetonok és Lopás
                  </p>
                  <p className="text-xs text-white/55">
                    Kezdő zsetonok, dalcsere és lopás engedélyezve
                  </p>
                </div>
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
                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0E0A1A]/70 p-3">
                  <div>
                    <p className="mb-1.5 text-xs font-bold text-white/75">
                      Kezdő zsetonszám (🪙)
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[2, 3, 4, 5].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setStartingTokens(count)}
                          className={`rounded-xl border py-1.5 text-xs font-black transition ${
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

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-white">
                        Sikeres lopásnál visszajár a zseton
                      </p>
                      <p className="text-[11px] text-white/55">
                        Ha elviszed a lapot, visszakapod az elköltött 1 🪙-t.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setRefundTokenOnSuccessfulSteal((v) => !v)
                      }
                      className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${
                        refundTokenOnSuccessfulSteal
                          ? 'bg-[#00E5FF]'
                          : 'bg-white/20'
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

                  <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2.5">
                    <div>
                      <p className="text-xs font-bold text-white">
                        Mindenki szerezhet tipp-zsetont (+1 🪙)
                      </p>
                      <p className="text-[11px] text-white/55">
                        Felfedéskor mindenkinél adható +1 🪙 limit nélkül.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAllowEveryoneGuess((v) => !v)}
                      className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${
                        allowEveryoneGuess ? 'bg-[#FF2E93]' : 'bg-white/20'
                      }`}
                    >
                      <div
                        className={`h-5 w-5 rounded-full bg-white transition ${
                          allowEveryoneGuess ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2.5">
                    <div>
                      <p className="text-xs font-bold text-white">
                        ½ Fél zseton részeredményért
                      </p>
                      <p className="text-[11px] text-white/55">
                        Csak előadó vagy csak cím eltalálásakor +0,5 🪙 (kettőből 1 egész lesz).
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Fél zseton részeredményért"
                      onClick={() =>
                        setAllowHalfTokensForPartialGuess((v) => !v)
                      }
                      className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${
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

                  <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2.5">
                    <div>
                      <p className="text-xs font-bold text-white">
                        🃏 Kártya vásárlása 3 zsetonért
                      </p>
                      <p className="text-[11px] text-white/55">
                        Alapból kikapcsolva. Bekapcsolva 3 🪙-ért ingyen kártya vehető.
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Kártya vásárlása 3 zsetonért"
                      onClick={() => setAllowBuyCardWithTokens((v) => !v)}
                      className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${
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
                </div>
              )}

              <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E0A1A]/70 p-3">
                <p className="text-xs font-bold text-white/75">
                  Visszaszámláló tippeléshez
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {([0, 30, 45, 60] as TurnTimerSeconds[]).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTurnTimerSeconds(sec)}
                      className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                        turnTimerSeconds === sec
                          ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                          : 'border-white/15 bg-white/5 text-white/70'
                      }`}
                    >
                      {sec === 0 ? 'Nincs' : `${sec} mp`}
                    </button>
                  ))}
                </div>
                {enableTokens && (
                  <>
                    <p className="pt-1 text-xs font-bold text-white/75">
                      Lopási időkeret
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([0, 15, 25] as StealTimerSeconds[]).map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setStealTimerSeconds(sec)}
                          className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                            stealTimerSeconds === sec
                              ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF]'
                              : 'border-white/15 bg-white/5 text-white/70'
                          }`}
                        >
                          {sec === 0 ? 'Nincs' : `${sec} mp`}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-white">
                Indítás 30 mp-től (refrén közeléből)
              </p>
              <p className="text-xs text-white/55">
                Hosszú intrók átugrása Spotify lejátszásnál
              </p>
            </div>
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
        </section>

        {startError && (
          <div className="rounded-2xl border border-red-400/40 bg-red-500/15 p-3 text-xs font-semibold text-red-100">
            {startError}
          </div>
        )}
      </div>

      {/* Sticky Start CTA */}
      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md bg-gradient-to-t from-[#0E0A1A] via-[#0E0A1A]/95 to-transparent px-4 pb-5 pt-6">
        <button
          type="button"
          disabled={loadingTracks}
          onClick={handleLaunch}
          className="glow-pink flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-4 text-base font-black text-white shadow-2xl transition active:scale-[0.98] disabled:opacity-50"
        >
          {loadingTracks && <Loader2 className="h-5 w-5 animate-spin" />}
          {mode === 'dj' ? 'DJ mód indítása! 🎧' : 'Játék indítása! 🎉'}
        </button>
      </div>

      <YearEditorModal
        isOpen={showYearEditor}
        tracks={loadedTracks}
        yearOverrides={yearOverrides}
        onChangeYear={handleChangeYear}
        onResetYear={handleResetYear}
        onClose={() => setShowYearEditor(false)}
      />

      <EmojiPickerModal
        isOpen={emojiPickerPlayerId !== null}
        selectedEmoji={
          players.find((p) => p.id === emojiPickerPlayerId)?.emoji ?? '🦊'
        }
        takenEmojis={players
          .filter((p) => p.id !== emojiPickerPlayerId)
          .map((p) => p.emoji)}
        onSelect={(emoji) => {
          if (!emojiPickerPlayerId) return;
          setPlayers((prev) =>
            prev.map((p) =>
              p.id === emojiPickerPlayerId ? { ...p, emoji } : p
            )
          );
        }}
        onClose={() => setEmojiPickerPlayerId(null)}
      />
    </div>
  );
}
