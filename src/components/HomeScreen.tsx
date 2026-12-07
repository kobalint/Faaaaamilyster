import { useState } from 'react';
import {
  HelpCircle,
  Music2,
  Play,
  Radio,
  Settings,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import type { GameState, SpotifyUser } from '../types/game';

export interface ActiveRoomSummary {
  roomCode: string;
  role: 'host' | 'guest';
  inGame: boolean;
}

interface HomeScreenProps {
  spotifyUser: SpotifyUser | null;
  savedGame: GameState | null;
  activeRoom: ActiveRoomSummary | null;
  sfxMuted: boolean;
  onToggleSfx: () => void;
  onOpenSpotifyModal: () => void;
  onOpenSettings: () => void;
  onResumeGame: () => void;
  onDiscardSavedGame: () => void;
  onResumeActiveRoom: () => void;
  onLeaveActiveRoom: () => void;
  onStartSetup: (mode: 'board' | 'dj') => void;
  onStartMultiplayerHost: () => void;
  onJoinMultiplayerGuest: () => void;
}

export function HomeScreen({
  spotifyUser,
  savedGame,
  activeRoom,
  sfxMuted,
  onToggleSfx,
  onOpenSpotifyModal,
  onOpenSettings,
  onResumeGame,
  onDiscardSavedGame,
  onResumeActiveRoom,
  onLeaveActiveRoom,
  onStartSetup,
  onStartMultiplayerHost,
  onJoinMultiplayerGuest,
}: HomeScreenProps) {
  const [showRules, setShowRules] = useState(false);

  return (
    <div className="pt-safe pb-safe relative mx-auto flex min-h-screen w-full max-w-md flex-col justify-between px-5 py-6">
      {/* Top bar */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onOpenSpotifyModal}
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
            spotifyUser
              ? 'border-[#1DB954]/50 bg-[#1DB954]/15 text-[#1DB954]'
              : 'border-white/15 bg-white/5 text-white/85'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              spotifyUser ? 'bg-[#1DB954]' : 'bg-amber-400'
            }`}
          />
          {spotifyUser ? spotifyUser.display_name : 'Spotify csatlakoztatása'}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSfx}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 active:scale-95"
            aria-label={sfxMuted ? 'Hangok bekapcsolása' : 'Hangok némítása'}
            title={sfxMuted ? 'Hanghatások kikapcsolva' : 'Hanghatások bekapcsolva'}
          >
            {sfxMuted ? (
              <VolumeX className="h-4 w-4 text-white/50" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#00E5FF]" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 active:scale-95"
            aria-label="Beállítások és témák"
            title="Beállítások és témák"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 active:scale-95"
            aria-label="Játékszabályok"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Hero Logo */}
      <div className="my-6 flex flex-col items-center text-center">
        <div className="relative mb-5 flex h-32 w-32 items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-[#FF2E93] via-[#FFB800] to-[#00E5FF] opacity-35 blur-xl" />
          <div className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-3xl border-2 border-white/80 bg-white p-2.5 shadow-2xl">
            <img
              src={`${import.meta.env.BASE_URL}icons/logo.png`}
              alt="Faaaaamilyster logó"
              className="h-full w-full object-contain"
            />
          </div>
        </div>

        <h1 className="bg-gradient-to-r from-[#FF2E93] via-[#FFB800] to-[#00E5FF] bg-clip-text text-4xl font-black tracking-tight text-transparent">
          Faaaaamilyster
        </h1>
        <p className="mt-1.5 text-sm font-medium text-white/65">
          Családi zenei időutazás a saját Spotify listáidból
        </p>
      </div>

      {/* Active Wi-Fi Room Resume Card */}
      {activeRoom && (
        <div className="mb-4 rounded-3xl border border-[#00E5FF]/55 bg-gradient-to-r from-[#00E5FF]/15 to-[#3B82F6]/15 p-4 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#00E5FF]">
                <Wifi className="h-3.5 w-3.5" />
                Aktív Wi-Fi szoba ({activeRoom.roomCode})
              </p>
              <p className="mt-0.5 text-sm font-bold text-white">
                {activeRoom.role === 'host' ? 'Házigazdaként' : 'Vendégként'} •{' '}
                {activeRoom.inGame ? 'Játék folyamatban' : 'Váróterem'}
              </p>
            </div>
            <button
              type="button"
              onClick={onLeaveActiveRoom}
              className="rounded-xl bg-white/10 p-2 text-white/60 hover:text-red-300"
              aria-label="Szoba elhagyása vagy bezárása"
              title="Szoba bezárása / elhagyása"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={onResumeActiveRoom}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#00E5FF] py-2.5 text-sm font-black text-[#0E0A1A] active:scale-[0.98]"
          >
            Visszalépés a szobába 🚪
          </button>
        </div>
      )}

      {/* Saved unfinished game card */}
      {savedGame && savedGame.turnPhase !== 'gameover' && (
        <div className="mb-4 rounded-3xl border border-[#FFB800]/45 bg-gradient-to-r from-[#FFB800]/15 to-[#FF2E93]/10 p-4 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#FFB800]">
                Félbehagyott játék
              </p>
              <p className="mt-0.5 text-sm font-bold text-white">
                {savedGame.roundNumber}. kör •{' '}
                {savedGame.players.map((p) => `${p.emoji} ${p.name}`).join(', ')}
              </p>
            </div>
            <button
              type="button"
              onClick={onDiscardSavedGame}
              className="rounded-xl bg-white/10 p-2 text-white/60 hover:text-red-300"
              aria-label="Félbehagyott játék törlése"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={onResumeGame}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#FFB800] py-2.5 text-sm font-extrabold text-[#0E0A1A] active:scale-[0.98]"
          >
            <Play className="h-4 w-4 fill-current" />
            Folytatás innen
          </button>
        </div>
      )}

      {/* Main actions */}
      <div className="space-y-3">
        {/* Multi-phone Wi-Fi mode */}
        <div className="rounded-3xl border border-[#00E5FF]/35 bg-gradient-to-br from-[#1C1438] via-[#1A1230] to-[#0F1B33] p-4 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-base font-black text-white">
                <Wifi className="h-4 w-4 text-[#00E5FF]" />
                Többtelefonos játék (Wi-Fi)
              </p>
              <p className="mt-0.5 text-[11px] text-white/65">
                Mindenki a saját telefonján látja a kártyáit • Csak 1 Spotify kell
              </p>
            </div>
            <Users className="h-5 w-5 shrink-0 text-[#00E5FF]" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onStartMultiplayerHost}
              className="rounded-2xl bg-gradient-to-r from-[#00E5FF] to-[#3B82F6] py-2.5 text-xs font-black text-[#0E0A1A] shadow transition active:scale-[0.98]"
            >
              Szoba indítása
            </button>
            <button
              type="button"
              onClick={onJoinMultiplayerGuest}
              className="rounded-2xl border border-[#00E5FF]/50 bg-[#00E5FF]/15 py-2.5 text-xs font-extrabold text-cyan-200 transition active:scale-[0.98]"
            >
              Csatlakozás kóddal
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onStartSetup('board')}
          className="glow-pink flex w-full items-center justify-between rounded-3xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] p-4 text-left shadow-xl transition active:scale-[0.98]"
        >
          <div>
            <p className="text-base font-black text-white">
              Egytelefonos társasjáték
            </p>
            <p className="mt-0.5 text-xs font-medium text-white/85">
              2–10 játékos egy készüléken • Idővonal & lopás
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20">
            <Play className="h-5 w-5 fill-current text-white" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onStartSetup('dj')}
          className="flex w-full items-center justify-between rounded-3xl border border-white/15 bg-[#1A1230] p-4 text-left transition hover:bg-[#231942] active:scale-[0.98]"
        >
          <div>
            <p className="text-base font-extrabold text-white">Egyszerű DJ mód</p>
            <p className="mt-0.5 text-xs text-white/60">
              Titkos zenelejátszó + évszám felfedés kártyákhoz
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#00E5FF]/15 text-[#00E5FF]">
            <Radio className="h-5 w-5" />
          </div>
        </button>

        {!spotifyUser && (
          <button
            type="button"
            onClick={onOpenSpotifyModal}
            className="flex w-full items-center justify-between rounded-3xl border border-[#1DB954]/40 bg-[#1DB954]/10 p-4 text-left transition active:scale-[0.98]"
          >
            <div>
              <p className="text-sm font-extrabold text-[#1DB954]">
                Spotify csatlakoztatása
              </p>
              <p className="text-xs text-white/65">
                Saját lejátszási listák lejátszása Premiummal
              </p>
            </div>
            <Music2 className="h-5 w-5 text-[#1DB954]" />
          </button>
        )}
      </div>

      {/* Footer */}
      <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-white/50">
        <button
          type="button"
          onClick={onOpenSpotifyModal}
          className="inline-flex items-center gap-1.5 font-semibold text-white/70 hover:text-white"
        >
          <Settings className="h-3.5 w-3.5" />
          Spotify beállítások
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 font-semibold text-white/70 hover:text-white"
        >
          Téma & hang
        </button>
      </div>

      {/* Rules Modal */}
      {showRules && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-4 backdrop-blur-sm sm:items-center">
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/15 bg-[#18112C] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">
                Hogyan játsszuk?
              </h3>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                className="rounded-full bg-white/10 p-2 text-white/70"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-white/80">
              <p>
                <strong>1. Kezdőkártya:</strong> Mindenki kap 1 véletlen dalt az idővonalára és 2 zsetont.
              </p>
              <p>
                <strong>2. Hallgatás & Tipp:</strong> Az aktív játékos elindítja a dalt, meghallgatja, majd betippeli, hogy az idővonalán melyik két évszám <em>közé</em> (vagy elé/mögé) illik. Azonos évszám bárhová jó mellé!
              </p>
              <p>
                <strong>3. Lopás (Zsetonnal):</strong> Ha más úgy látja, hogy az aktív játékos rontott, 1 zsetonért rátehet egy másik helyre. Ha az aktív játékos ront, a jó helyre tippelő lopó viszi a kártyát!
              </p>
              <p>
                <strong>4. Bónusz zseton:</strong> Ha az előadót ÉS a dal címét is eltaláltad, kapsz +1 zsetont (max. 5). 1 zsetonért dalt cserélhetsz, 3 zsetonért pedig vehetsz egy ingyen kártyát!
              </p>
              <p>
                <strong>5. Győzelem:</strong> Aki elsőként gyűjt össze 10 (vagy beállított számú) kártyát az idővonalán, megnyeri a játékot!
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
