import { AlertCircle, Pause, Play, RefreshCw, RotateCcw, RotateCw, Smartphone } from 'lucide-react';
import type { AppThemeId } from '../types/game';
import { getThemeMeta } from '../theme/themes';
import { VinylSkinArt } from './VinylSkinArt';

interface VinylPlayerProps {
  isPlaying: boolean;
  isLoading: boolean;
  isDemoMode: boolean;
  themeId?: AppThemeId;
  errorMessage: string | null;
  isPhoneMode?: boolean;
  phoneActivating?: boolean;
  onActivatePhonePlayback?: () => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeekDelta: (deltaMs: number) => void;
  onOpenDevicePicker?: () => void;
}

export function VinylPlayer({
  isPlaying,
  isLoading,
  isDemoMode,
  themeId = 'neon',
  errorMessage,
  isPhoneMode = false,
  phoneActivating = false,
  onActivatePhonePlayback,
  onTogglePlay,
  onRestart,
  onSeekDelta,
  onOpenDevicePicker,
}: VinylPlayerProps) {
  const theme = getThemeMeta(themeId);
  const { vinyl } = theme;

  return (
    <div className="flex flex-col items-center gap-4 rounded-3xl border border-white/10 bg-[#1A1230]/90 p-5 shadow-2xl backdrop-blur-md">
      {/* Spinning Vinyl Picture Disc - 100% spoiler-free, themed full-disc skin */}
      <div className="relative flex items-center justify-center py-1">
        <div className="relative h-44 w-44 sm:h-48 sm:w-48">
          <div
            data-vinyl-theme={theme.id}
            className={`relative flex h-full w-full items-center justify-center rounded-full border-4 ${
              isPlaying ? 'animate-vinyl-spin' : 'animate-vinyl-paused'
            }`}
            style={{
              borderColor: vinyl.rimColor,
              background: vinyl.discBg,
              boxShadow: `0 0 38px ${vinyl.glowColor}`,
            }}
          >
            {/* Full-disc themed artwork */}
            <div className="relative z-10 h-[92%] w-[92%] overflow-hidden rounded-full shadow-inner">
              <VinylSkinArt themeId={theme.id} loading="eager" />
            </div>

            {/* Subtle translucent vinyl micro-grooves */}
            <div
              className="pointer-events-none absolute inset-0 z-20 rounded-full"
              style={{
                background:
                  'repeating-radial-gradient(circle at center, transparent 0px, transparent 5px, rgba(255,255,255,0.065) 5.5px, transparent 6px)',
              }}
            />

            {/* Compact spindle hole */}
            <div className="pointer-events-none absolute z-30 h-2.5 w-2.5 rounded-full bg-[#0E0A1A]/85 shadow ring-1 ring-white/75" />
          </div>

          {/* Stationary glossy specular vinyl sheen */}
          <div
            className="pointer-events-none absolute inset-0 z-20 rounded-full"
            style={{
              background:
                'conic-gradient(from 40deg, rgba(255,255,255,0.16) 0deg, transparent 55deg, transparent 175deg, rgba(255,255,255,0.12) 225deg, transparent 285deg, rgba(255,255,255,0.16) 360deg)',
            }}
          />
        </div>

        {/* Animated Equalizer badge */}
        <div className="absolute -bottom-2 z-40 flex items-end gap-1 rounded-full border border-white/15 bg-[#0E0A1A]/95 px-3 py-1.5 shadow-lg">
          <span
            className={`h-3.5 w-1 origin-bottom rounded-full ${
              isPlaying ? 'animate-eq-1' : 'scale-y-25 opacity-40'
            }`}
            style={{ backgroundColor: vinyl.eqColors[0] }}
          />
          <span
            className={`h-4 w-1 origin-bottom rounded-full ${
              isPlaying ? 'animate-eq-2' : 'scale-y-25 opacity-40'
            }`}
            style={{ backgroundColor: vinyl.eqColors[1] }}
          />
          <span
            className={`h-3 w-1 origin-bottom rounded-full ${
              isPlaying ? 'animate-eq-3' : 'scale-y-25 opacity-40'
            }`}
            style={{ backgroundColor: vinyl.eqColors[2] }}
          />
          <span
            className={`h-4 w-1 origin-bottom rounded-full ${
              isPlaying ? 'animate-eq-4' : 'scale-y-25 opacity-40'
            }`}
            style={{ backgroundColor: vinyl.eqColors[3] }}
          />
          <span className="ml-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/80">
            {isLoading
              ? 'Indítás...'
              : isPlaying
                ? isDemoMode
                  ? 'Próbazene szól'
                  : 'Szól a dal'
                : 'Szünet'}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={onRestart}
          disabled={isLoading}
          className="flex h-11 items-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white/85 transition active:scale-95 disabled:opacity-40"
          title="Elejéről"
        >
          <RotateCcw className="h-4 w-4" />
          Elejéről
        </button>

        {!isDemoMode && (
          <button
            type="button"
            onClick={() => onSeekDelta(-10000)}
            disabled={isLoading}
            className="flex h-11 items-center gap-1 rounded-2xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white/85 transition active:scale-95 disabled:opacity-40"
          >
            -10 mp
          </button>
        )}

        <button
          type="button"
          onClick={onTogglePlay}
          disabled={isLoading}
          className="glow-pink flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition active:scale-95 disabled:opacity-50"
          style={{ background: vinyl.labelBg }}
          aria-label={isPlaying ? 'Szünet' : 'Lejátszás'}
        >
          {isPlaying ? (
            <Pause className="h-6 w-6 fill-current" />
          ) : (
            <Play className="h-6 w-6 translate-x-0.5 fill-current" />
          )}
        </button>

        {!isDemoMode && (
          <button
            type="button"
            onClick={() => onSeekDelta(15000)}
            disabled={isLoading}
            className="flex h-11 items-center gap-1 rounded-2xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white/85 transition active:scale-95 disabled:opacity-40"
          >
            +15 mp
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {!isDemoMode && onActivatePhonePlayback && (
        <button
          type="button"
          disabled={phoneActivating}
          onClick={onActivatePhonePlayback}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[11px] font-extrabold transition active:scale-95 disabled:opacity-55 ${
            isPhoneMode
              ? 'border-[#1DB954]/60 bg-[#1DB954]/15 text-emerald-200'
              : 'border-white/15 bg-white/5 text-white/85 hover:bg-white/10'
          }`}
        >
          {phoneActivating ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#1DB954]" />
          ) : (
            <Smartphone className="h-3.5 w-3.5 text-[#1DB954]" />
          )}
          {phoneActivating
            ? 'Telefon ébresztése...'
            : isPhoneMode
              ? 'Saját telefon (aktív) • Újraébresztés'
              : 'Saját telefonon lejátszás'}
        </button>
      )}

      {errorMessage && (
        <div className="w-full rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3 text-left text-xs text-amber-100">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="flex-1 space-y-2">
              <p className="leading-relaxed">{errorMessage}</p>
              <div className="flex flex-wrap gap-2">
                {onActivatePhonePlayback && (
                  <button
                    type="button"
                    disabled={phoneActivating}
                    onClick={onActivatePhonePlayback}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1DB954] px-3 py-1.5 text-xs font-bold text-[#0E0A1A] active:scale-95 disabled:opacity-55"
                  >
                    {phoneActivating ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Smartphone className="h-3.5 w-3.5" />
                    )}
                    Saját telefon ébresztése
                  </button>
                )}
                {onOpenDevicePicker && (
                  <button
                    type="button"
                    onClick={onOpenDevicePicker}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#0E0A1A] active:scale-95"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Eszköz kiválasztása
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
