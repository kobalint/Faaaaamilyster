import { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Folder,
  Lock,
  Music2,
  Palette,
  Timer,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { AppThemeId, StealTimerSeconds, TurnTimerSeconds } from '../types/game';
import {
  normalizeCloudflareWsUrl,
  toHealthCheckHttpUrl,
} from '../multiplayer/cloudflareTransport';
import { getConfiguredCloudflareUrl } from '../multiplayer/transport';
import type { ConnectionMode } from '../services/storage';
import {
  STEAL_TEXT_PRESETS,
  THEME_CATEGORIES,
  getThemeMeta,
  getThemesByCategory,
  type ThemeCategoryId,
} from '../theme/themes';
import { ConnectionModePicker } from './ConnectionModePicker';
import { VinylSkinArt } from './VinylSkinArt';

interface SettingsModalProps {
  isOpen: boolean;
  localTheme: AppThemeId;
  effectiveTheme: AppThemeId;
  allowGuestCustomTheme: boolean;
  allowGuestThemeStealText?: boolean;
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
  roomAllowsGuestThemeStealText?: boolean;
  onSelectTheme: (theme: AppThemeId) => void;
  onToggleAllowGuestTheme: (allow: boolean) => void;
  onToggleAllowGuestThemeStealText?: (allow: boolean) => void;
  onChangeStealBannerText: (text: string) => void;
  onToggleKeepPlayingOnReveal: (keepPlaying: boolean) => void;
  onChangeTurnTimerSeconds: (sec: TurnTimerSeconds) => void;
  onChangeStealTimerSeconds: (sec: StealTimerSeconds) => void;
  onChangeConnectionMode?: (mode: ConnectionMode) => void;
  onChangeCustomCloudflareUrl?: (url: string) => void;
  onToggleSfx: () => void;
  onClose: () => void;
}

export function SettingsModal({
  isOpen,
  localTheme,
  effectiveTheme,
  allowGuestCustomTheme,
  allowGuestThemeStealText = false,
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
  roomAllowsGuestThemeStealText,
  onSelectTheme,
  onToggleAllowGuestTheme,
  onToggleAllowGuestThemeStealText,
  onChangeStealBannerText,
  onToggleKeepPlayingOnReveal,
  onChangeTurnTimerSeconds,
  onChangeStealTimerSeconds,
  onChangeConnectionMode,
  onChangeCustomCloudflareUrl,
  onToggleSfx,
  onClose,
}: SettingsModalProps) {
  const [activeCategory, setActiveCategory] = useState<ThemeCategoryId>(
    () => getThemeMeta(localTheme).category
  );
  const [healthCheckState, setHealthCheckState] = useState<{
    status: 'idle' | 'checking' | 'ok' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  useEffect(() => {
    if (isOpen) {
      setActiveCategory(getThemeMeta(localTheme).category);
    }
  }, [isOpen, localTheme]);

  if (!isOpen) return null;

  const hostThemeMeta = roomHostThemeId ? getThemeMeta(roomHostThemeId) : null;
  const localThemeMeta = getThemeMeta(localTheme);
  const guestLockedByHost = isGuestInRoom && !roomAllowsGuestTheme;
  const effectiveCfDefault = getConfiguredCloudflareUrl();
  const visibleThemes = getThemesByCategory(activeCategory);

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
                Témák, lemez-skinek, lopás felirat és hang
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

        {/* 1. Theme selector with category folders */}
        <section className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-white/75">
              Kinézet & Lemezjátszó-skin
            </p>
            {isGuestInRoom && hostThemeMeta && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-white/75">
                {guestLockedByHost ? (
                  <>
                    <Lock className="h-3 w-3 text-amber-300" />
                    Házigazda: {hostThemeMeta.emoji} {hostThemeMeta.name}
                  </>
                ) : roomAllowsGuestThemeStealText ? (
                  <>Saját téma + lopás felirat ✓</>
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
              témát mutatja. Ha engedélyezi az egyéni témát, az alább választott témád aktiválódik!
            </p>
          )}

          {/* Category / Folder Tabs (Marvel & DC are dedicated folders) */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {THEME_CATEGORIES.map((cat) => {
              const isActive = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-extrabold transition active:scale-95 ${
                    isActive
                      ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                      : 'border-white/15 bg-white/5 text-white/70 hover:text-white'
                  }`}
                >
                  {cat.isFolder && <Folder className="h-3 w-3" />}
                  <span>{cat.emoji}</span>
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </div>

          {/* 2-column compact theme grid */}
          <div className="grid grid-cols-2 gap-2">
            {visibleThemes.map((meta) => {
              const isSelected = localTheme === meta.id;
              const isCurrentlyShown = effectiveTheme === meta.id;
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => onSelectTheme(meta.id)}
                  className={`flex flex-col justify-between gap-2 rounded-2xl border p-2.5 text-left transition active:scale-[0.98] ${
                    isSelected
                      ? 'border-[#FFB800] bg-white/10 shadow-lg ring-1 ring-[#FFB800]/40'
                      : 'border-white/10 bg-[#0E0A1A]/70 hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div
                      className="relative h-11 w-11 shrink-0 rounded-full border-2 p-0.5 shadow-md"
                      style={{
                        borderColor: meta.vinyl.rimColor,
                        background: meta.vinyl.discBg,
                      }}
                    >
                      <div className="h-full w-full overflow-hidden rounded-full">
                        <VinylSkinArt themeId={meta.id} loading="lazy" />
                      </div>
                      <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-white/20 bg-[#18112C] text-[10px] shadow">
                        {meta.emoji}
                      </span>
                    </div>
                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        isSelected
                          ? 'border-[#FFB800] bg-[#FFB800] text-[#0E0A1A]'
                          : 'border-white/25'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="break-words text-xs font-black leading-tight text-white">
                      {meta.name}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] font-semibold text-white/55">
                      {meta.defaultStealText}
                    </p>
                    {isCurrentlyShown && isGuestInRoom && !isSelected && (
                      <span className="mt-1 inline-block rounded bg-white/15 px-1.5 py-0.5 text-[9px] font-bold text-white/80">
                        Szobában aktív
                      </span>
                    )}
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
                  Kikapcsolva minden telefonon a te témád jelenik meg.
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

            {allowGuestCustomTheme && onToggleAllowGuestThemeStealText && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold text-white">
                    Vendégek saját témájuk lopás-szövegét lássák
                  </p>
                  <p className="mt-0.5 text-[10px] text-white/55">
                    Bekapcsolva mindenkinél a saját témájához tartozó lopás felirat ugrik be.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Vendégek saját témájuk lopás-szövegét lássák"
                  aria-checked={allowGuestThemeStealText}
                  onClick={() =>
                    onToggleAllowGuestThemeStealText(!allowGuestThemeStealText)
                  }
                  className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition ${
                    allowGuestThemeStealText ? 'bg-[#00E5FF]' : 'bg-white/20'
                  }`}
                >
                  <div
                    className={`h-5 w-5 rounded-full bg-white transition ${
                      allowGuestThemeStealText
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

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
                  placeholder={localThemeMeta.defaultStealText}
                  className="mt-2 w-full rounded-xl border border-white/15 bg-[#1A1230] px-3.5 py-2.5 text-sm font-black uppercase tracking-wide text-white placeholder:text-white/35 focus:border-[#FFB800] focus:outline-none"
                />
              </label>

              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeStealBannerText(localThemeMeta.defaultStealText)
                  }
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-extrabold transition ${
                    stealBannerText.trim().toUpperCase() ===
                    localThemeMeta.defaultStealText.toUpperCase()
                      ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-cyan-200'
                      : 'border-[#00E5FF]/40 bg-[#00E5FF]/10 text-cyan-200'
                  }`}
                >
                  {localThemeMeta.emoji} {localThemeMeta.defaultStealText}
                </button>
                {STEAL_TEXT_PRESETS.filter(
                  (preset) =>
                    preset.toUpperCase() !==
                    localThemeMeta.defaultStealText.toUpperCase()
                ).map((preset) => (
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
