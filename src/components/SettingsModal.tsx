import { useState } from 'react';
import { Check, Cloud, Lock, Music2, Palette, Timer, Users, Volume2, VolumeX, X, Zap } from 'lucide-react';
import type { AppThemeId, StealTimerSeconds, TurnTimerSeconds } from '../types/game';
import {
  normalizeCloudflareWsUrl,
  toHealthCheckHttpUrl,
} from '../multiplayer/cloudflareTransport';
import { getConfiguredCloudflareUrl } from '../multiplayer/transport';
import type { ConnectionMode } from '../services/storage';
import {
  STEAL_TEXT_PRESETS,
  THEMES,
  getThemeMeta,
} from '../theme/themes';
import { ConnectionModePicker } from './ConnectionModePicker';

interface SettingsModalProps {
  isOpen: boolean;
  localTheme: AppThemeId;
  effectiveTheme: AppThemeId;
  allowGuestCustomTheme: boolean;
  stealBannerText: string;
  keepPlayingOnReveal: boolean;
  turnTimerSeconds: TurnTimerSeconds;
  stealTimerSeconds: StealTimerSeconds;
  connectionMode?: ConnectionMode;
  customCloudflareUrl?: string;
  cloudflareConfigured?: boolean;
  sfxMuted: boolean;
  isGuestInRoom: boolean;
  roomHostThemeId?: AppThemeId;
  roomAllowsGuestTheme?: boolean;
  onSelectTheme: (theme: AppThemeId) => void;
  onToggleAllowGuestTheme: (allow: boolean) => void;
  onChangeStealBannerText: (text: string) => void;
  onToggleKeepPlayingOnReveal: (keepPlaying: boolean) => void;
  onChangeTurnTimerSeconds: (sec: TurnTimerSeconds) => void;
  onChangeStealTimerSeconds: (sec: StealTimerSeconds) => void;
  onChangeConnectionMode?: (mode: ConnectionMode) => void;
  onChangeCustomCloudflareUrl?: (url: string) => void;
  onToggleSfx: () => void;
  onClose: () => void;
}

const THEME_ORDER: AppThemeId[] = ['neon', 'grinch', 'santa'];

export function SettingsModal({
  isOpen,
  localTheme,
  effectiveTheme,
  allowGuestCustomTheme,
  stealBannerText,
  keepPlayingOnReveal,
  turnTimerSeconds,
  stealTimerSeconds,
  connectionMode = 'auto',
  customCloudflareUrl = '',
  cloudflareConfigured = false,
  sfxMuted,
  isGuestInRoom,
  roomHostThemeId,
  roomAllowsGuestTheme,
  onSelectTheme,
  onToggleAllowGuestTheme,
  onChangeStealBannerText,
  onToggleKeepPlayingOnReveal,
  onChangeTurnTimerSeconds,
  onChangeStealTimerSeconds,
  onChangeConnectionMode,
  onChangeCustomCloudflareUrl,
  onToggleSfx,
  onClose,
}: SettingsModalProps) {
  const [healthCheckState, setHealthCheckState] = useState<{
    status: 'idle' | 'checking' | 'ok' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  if (!isOpen) return null;

  const hostThemeMeta = roomHostThemeId ? getThemeMeta(roomHostThemeId) : null;
  const guestLockedByHost = isGuestInRoom && !roomAllowsGuestTheme;
  const effectiveCfDefault = getConfiguredCloudflareUrl();

  const handleTestCloudflare = async () => {
    const candidate = normalizeCloudflareWsUrl(
      customCloudflareUrl || effectiveCfDefault || ''
    );
    if (!candidate) {
      setHealthCheckState({
        status: 'error',
        message: 'Adj meg egy érvényes wss:// vagy https:// címet!',
      });
      return;
    }
    setHealthCheckState({ status: 'checking', message: 'Ellenőrzés...' });
    try {
      const res = await fetch(toHealthCheckHttpUrl(candidate));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { ok?: boolean };
      if (!data?.ok) throw new Error('Hibás válasz');
      setHealthCheckState({
        status: 'ok',
        message: '✓ Cloudflare szoba-szerver elérhető és működik!',
      });
    } catch {
      setHealthCheckState({
        status: 'error',
        message: '✗ Nem érhető el a Worker (/health nem válaszolt).',
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-4 backdrop-blur-sm sm:items-center">
      <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/15 bg-[#18112C] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-[#FFB800]">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-white">Beállítások</h3>
              <p className="text-xs text-white/55">
                Téma, lopás felirat és hanghatások
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-white/70 hover:text-white"
            aria-label="Beállítások bezárása"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 1. Theme selector */}
        <section className="mt-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-extrabold uppercase tracking-wider text-white/75">
              Kinézet / Téma
            </p>
            {isGuestInRoom && hostThemeMeta && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-white/75">
                {guestLockedByHost ? (
                  <>
                    <Lock className="h-3 w-3 text-amber-300" />
                    Házigazda témája: {hostThemeMeta.emoji} {hostThemeMeta.name}
                  </>
                ) : (
                  <>Saját téma engedélyezve ✓</>
                )}
              </span>
            )}
          </div>

          {guestLockedByHost && (
            <p className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-100">
              A Házigazda most mindenkinél az egységes{' '}
              <strong>
                {hostThemeMeta?.emoji} {hostThemeMeta?.name}
              </strong>{' '}
              témát mutatja. Ha bekapcsolja a vendégeknek a saját témát, az alább választott témád aktiválódik!
            </p>
          )}

          <div className="space-y-2">
            {THEME_ORDER.map((id) => {
              const meta = THEMES[id];
              const isSelected = localTheme === id;
              const isCurrentlyShown = effectiveTheme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTheme(id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99] ${
                    isSelected
                      ? 'border-[#FFB800] bg-white/10 shadow-lg'
                      : 'border-white/10 bg-[#0E0A1A]/70 hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${meta.swatchGradient} text-2xl shadow-md`}
                    >
                      {meta.emoji}
                    </div>
                    <div>
                      <p className="flex items-center gap-2 text-sm font-black text-white">
                        {meta.name}
                        {isCurrentlyShown && isGuestInRoom && !isSelected && (
                          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white/80">
                            Szobában aktív
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-white/60">
                        {meta.description}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      isSelected
                        ? 'border-[#FFB800] bg-[#FFB800] text-[#0E0A1A]'
                        : 'border-white/25'
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Host / Game customization (hidden when joined as a Guest) */}
        {!isGuestInRoom && (
          <section className="mt-5 space-y-4 rounded-2xl border border-white/10 bg-[#0E0A1A]/75 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-white">
                  <Users className="h-3.5 w-3.5 text-[#00E5FF]" />
                  Vendégek használhatnak saját témát
                </p>
                <p className="mt-0.5 text-[11px] text-white/55">
                  Kikapcsolva minden telefonon a te témád jelenik meg (egységes hangulat).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={allowGuestCustomTheme}
                onClick={() => onToggleAllowGuestTheme(!allowGuestCustomTheme)}
                className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${
                  allowGuestCustomTheme ? 'bg-[#1DB954]' : 'bg-white/20'
                }`}
              >
                <div
                  className={`h-5 w-5 rounded-full bg-white transition ${
                    allowGuestCustomTheme ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="border-t border-white/10 pt-3">
              <label className="block">
                <span className="flex items-center gap-1.5 text-xs font-extrabold text-white">
                  <Zap className="h-3.5 w-3.5 text-[#FFB800]" />
                  Lopás felirat szövege (Házigazda)
                </span>
                <input
                  type="text"
                  value={stealBannerText}
                  maxLength={32}
                  onChange={(e) => onChangeStealBannerText(e.target.value)}
                  placeholder="LOPÁS IDŐ!"
                  className="mt-2 w-full rounded-xl border border-white/15 bg-[#1A1230] px-3.5 py-2.5 text-sm font-black uppercase tracking-wide text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                />
              </label>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {STEAL_TEXT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeStealBannerText(preset)}
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-extrabold transition ${
                      stealBannerText.trim().toUpperCase() === preset
                        ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                        : 'border-white/15 bg-white/5 text-white/70 hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-white">
                  <Music2 className="h-3.5 w-3.5 text-[#1DB954]" />
                  Zene szóljon tovább felfedéskor
                </p>
                <p className="mt-0.5 text-[11px] text-white/55">
                  Felfedés után is szól tovább a dal, amíg tovább nem léptek.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={keepPlayingOnReveal}
                onClick={() => onToggleKeepPlayingOnReveal(!keepPlayingOnReveal)}
                className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${
                  keepPlayingOnReveal ? 'bg-[#1DB954]' : 'bg-white/20'
                }`}
              >
                <div
                  className={`h-5 w-5 rounded-full bg-white transition ${
                    keepPlayingOnReveal ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-3">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-white">
                <Timer className="h-3.5 w-3.5 text-[#FFB800]" />
                Gondolkodási időzítő (Wi-Fi körben)
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {([0, 30, 45, 60] as TurnTimerSeconds[]).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onChangeTurnTimerSeconds(sec)}
                    className={`rounded-xl border py-1.5 text-[11px] font-extrabold transition ${
                      turnTimerSeconds === sec
                        ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                        : 'border-white/15 bg-white/5 text-white/70'
                    }`}
                  >
                    {sec === 0 ? 'Ki' : `${sec} mp`}
                  </button>
                ))}
              </div>

              <p className="pt-1 text-[11px] font-extrabold text-white/80">
                Lopási időzítő (Wi-Fi lopásnál)
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {([0, 15, 25] as StealTimerSeconds[]).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onChangeStealTimerSeconds(sec)}
                    className={`rounded-xl border py-1.5 text-[11px] font-extrabold transition ${
                      stealTimerSeconds === sec
                        ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF]'
                        : 'border-white/15 bg-white/5 text-white/70'
                    }`}
                  >
                    {sec === 0 ? 'Ki' : `${sec} mp`}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 3. Multiplayer Connection (Cloudflare / P2P) */}
        {onChangeConnectionMode && (
          <section className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-[#0E0A1A]/75 p-4">
            <p className="flex items-center gap-1.5 text-xs font-extrabold text-white">
              <Cloud className="h-3.5 w-3.5 text-[#00E5FF]" />
              Többtelefonos kapcsolat (Cloudflare / P2P)
            </p>
            <ConnectionModePicker
              mode={connectionMode}
              onChange={onChangeConnectionMode}
              cloudflareConfigured={cloudflareConfigured}
              compact
            />

            {onChangeCustomCloudflareUrl && (
              <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                <label className="block">
                  <span className="text-[11px] font-bold text-white/75">
                    Saját Cloudflare Worker URL (opcionális)
                  </span>
                  <input
                    type="url"
                    value={customCloudflareUrl}
                    onChange={(e) => {
                      setHealthCheckState({ status: 'idle', message: '' });
                      onChangeCustomCloudflareUrl(e.target.value);
                    }}
                    placeholder={
                      effectiveCfDefault ||
                      'wss://faaaaamilyster-relay.faaaaamilyster-relay.workers.dev'
                    }
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#1A1230] px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-[#00E5FF] focus:outline-none"
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleTestCloudflare}
                    disabled={healthCheckState.status === 'checking'}
                    className="rounded-xl border border-[#00E5FF]/40 bg-[#00E5FF]/15 px-3 py-1.5 text-[11px] font-extrabold text-cyan-200 active:scale-95 disabled:opacity-50"
                  >
                    {healthCheckState.status === 'checking'
                      ? 'Tesztelés...'
                      : 'Kapcsolat tesztelése'}
                  </button>
                  {healthCheckState.message && (
                    <span
                      className={`text-[11px] font-bold ${
                        healthCheckState.status === 'ok'
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {healthCheckState.message}
                    </span>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 4. Sound Effects */}
        <section className="mt-4 flex items-center justify-between rounded-2xl border border-white/10 bg-[#0E0A1A]/75 p-4">
          <div className="flex items-center gap-2.5">
            {sfxMuted ? (
              <VolumeX className="h-4 w-4 text-white/50" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#00E5FF]" />
            )}
            <div>
              <p className="text-xs font-extrabold text-white">Hanghatások</p>
              <p className="text-[11px] text-white/55">
                Körváltás csilingelés, kártyafordítás, taps
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!sfxMuted}
            onClick={onToggleSfx}
            className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${
              !sfxMuted ? 'bg-[#1DB954]' : 'bg-white/20'
            }`}
          >
            <div
              className={`h-5 w-5 rounded-full bg-white transition ${
                !sfxMuted ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </section>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-3.5 text-sm font-black text-white shadow-lg active:scale-[0.98]"
        >
          Kész
        </button>
      </div>
    </div>
  );
}
