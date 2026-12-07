import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  LogOut,
  Music2,
  X,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import type { SpotifyUser } from '../types/game';
import {
  NATIVE_REDIRECT_URI,
  getRedirectUri,
  logoutSpotify,
  startSpotifyLogin,
} from '../services/spotifyAuth';
import { getSpotifyClientId, setSpotifyClientId } from '../services/storage';

interface SpotifySetupModalProps {
  isOpen: boolean;
  user: SpotifyUser | null;
  authError: string | null;
  onUserChanged: (user: SpotifyUser | null) => void;
  onClose: () => void;
}

export function SpotifySetupModal({
  isOpen,
  user,
  authError,
  onUserChanged,
  onClose,
}: SpotifySetupModalProps) {
  const initialClientId = getSpotifyClientId();
  const [clientId, setClientId] = useState(() => initialClientId);
  const [showAdvanced, setShowAdvanced] = useState(() => !initialClientId);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!isOpen) return null;

  const isNative = Capacitor.isNativePlatform();
  const isWebLocalhost = !isNative && window.location.hostname === 'localhost';
  const publicWebRedirectUri = (
    import.meta.env.VITE_PUBLIC_APP_URL as string | undefined
  )?.trim();
  const webRedirectUri = !isNative
    ? getRedirectUri()
    : publicWebRedirectUri && /^https?:\/\//i.test(publicWebRedirectUri)
      ? publicWebRedirectUri.endsWith('/')
        ? publicWebRedirectUri
        : `${publicWebRedirectUri}/`
      : null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard may be blocked on insecure origins
    }
  };

  const handleConnect = async () => {
    setLocalError(null);
    const trimmed = clientId.trim();
    if (!trimmed) {
      setShowAdvanced(true);
      setLocalError('Kérlek add meg a Spotify Client ID-t a haladó beállításoknál!');
      return;
    }
    setSpotifyClientId(trimmed);
    setBusy(true);
    try {
      await startSpotifyLogin(trimmed);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Nem sikerült elindítani a belépést.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    logoutSpotify();
    onUserChanged(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-sm sm:items-center">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/15 bg-[#18112C] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1DB954]/20 text-[#1DB954]">
              <Music2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-white">
                Spotify fiók
              </h3>
              <p className="text-xs text-white/60">
                {clientId.trim()
                  ? 'Lépj be a saját Spotify Premium fiókoddal'
                  : 'Egyszeri családi beállítás (kb. 1 perc)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-white/70 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {(authError || localError) && (
          <div className="mt-4 rounded-2xl border border-red-400/40 bg-red-500/15 p-3 text-xs text-red-100">
            {localError || authError}
          </div>
        )}

        {user && (
          <div className="mt-4 space-y-3 rounded-2xl border border-[#1DB954]/40 bg-[#1DB954]/10 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#1DB954]">
                  Csatlakoztatva
                </p>
                <p className="text-base font-extrabold text-white">
                  {user.display_name}
                </p>
                <p className="text-xs text-white/65">
                  Csomag:{' '}
                  {user.product === 'premium'
                    ? 'Spotify Premium ✅'
                    : user.product || 'Ismeretlen'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/15"
              >
                <LogOut className="h-4 w-4" />
                Kilépés
              </button>
            </div>

            {user.product && user.product !== 'premium' && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-500/20 p-2.5 text-xs text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  A Spotify 2026-os szabályai szerint a teljes dalok lejátszásához Spotify Premium fiók szükséges.
                </span>
              </div>
            )}
          </div>
        )}

        {/* One-Tap Primary Login CTA when Client ID is already configured */}
        {clientId.trim() && (
          <div className="mt-4 space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleConnect}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1DB954] py-4 text-sm font-black text-black shadow-lg transition active:scale-[0.98] disabled:opacity-50"
            >
              <Music2 className="h-5 w-5" />
              {busy
                ? 'Átirányítás a Spotify-ra...'
                : user
                  ? 'Másik Spotify fiókkal belépés'
                  : 'Bejelentkezés Spotify-jal'}
            </button>
            <p className="text-center text-[11px] text-white/55">
              Többtelefonos Wi-Fi játékban elég, ha csak a Házigazda lép be!
            </p>
          </div>
        )}

        {/* Collapsible Advanced Settings (Client ID & Dashboard Guide) */}
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-bold text-white/75 hover:bg-white/10"
          >
            <span>Haladó beállítások (Client ID / Dashboard)</span>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-4">
              <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs leading-relaxed text-white/80">
                <p className="font-bold text-white">
                  Így kösd össze a saját Spotify-oddal:
                </p>
                <ol className="list-decimal space-y-2 pl-4">
                  <li>
                    Nyisd meg a{' '}
                    <a
                      href="https://developer.spotify.com/dashboard"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-[#1DB954] underline"
                    >
                      Spotify Developer Dashboard
                      <ExternalLink className="h-3 w-3" />
                    </a>{' '}
                    oldalt és kattints a <strong>Create app</strong> gombra.
                  </li>
                  <li>
                    A <strong>Redirect URIs</strong> mezőhöz ezt add hozzá (kattints a másoláshoz):
                    <div className="mt-1.5 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => copyText('native', NATIVE_REDIRECT_URI)}
                        className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#0E0A1A] px-3 py-2 font-mono text-[11px] text-cyan-300"
                      >
                        <span>{NATIVE_REDIRECT_URI}</span>
                        {copiedKey === 'native' ? (
                          <Check className="h-3.5 w-3.5 text-[#1DB954]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-white/50" />
                        )}
                      </button>

                      {webRedirectUri && (
                        <button
                          type="button"
                          onClick={() => copyText('web', webRedirectUri)}
                          className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#0E0A1A] px-3 py-2 font-mono text-[11px] text-pink-300"
                        >
                          <span className="truncate">{webRedirectUri}</span>
                          {copiedKey === 'web' ? (
                            <Check className="h-3.5 w-3.5 text-[#1DB954]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-white/50" />
                          )}
                        </button>
                      )}
                    </div>
                    {isWebLocalhost && (
                      <p className="mt-1.5 rounded-lg bg-amber-500/15 p-2 text-[11px] text-amber-200">
                        ⚠️ A Spotify tiltja a <code>localhost</code> nevet! Nyisd meg a böngészőt{' '}
                        <code>http://127.0.0.1:5173</code> címen, és azt add meg a Dashboardon.
                      </p>
                    )}
                    <span className="mt-1 block text-[11px] text-white/55">
                      Pipáld be a <strong>Web API</strong> (és Android/iOS) opciókat!
                    </span>
                  </li>
                  <li>
                    Ha más családtag is a <strong>saját</strong> Spotify fiókjával lépne be, add hozzá az e-mail címét a{' '}
                    <strong>User Management</strong> fülön (max. 5 fő).
                  </li>
                  <li>
                    Másold ide az app <strong>Client ID</strong> azonosítóját:
                  </li>
                </ol>
              </div>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-white/65">
                  Spotify Client ID
                </span>
                <input
                  type="text"
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    setSpotifyClientId(e.target.value);
                  }}
                  placeholder="pl. 8a4c2e1f9b0d4c3e..."
                  className="mt-1.5 w-full rounded-2xl border border-white/15 bg-[#0E0A1A] px-4 py-3 font-mono text-sm text-white placeholder:text-white/30 focus:border-[#1DB954] focus:outline-none"
                />
              </label>

              {!clientId.trim() && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConnect}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1DB954] py-3.5 text-sm font-extrabold text-black shadow-lg transition active:scale-[0.98] disabled:opacity-50"
                >
                  <Music2 className="h-5 w-5" />
                  {busy ? 'Átirányítás...' : 'Csatlakozás Spotify-hoz'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
