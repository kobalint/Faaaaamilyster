import { AlertCircle, Pause, Play, RotateCcw, RotateCw, Smartphone } from 'lucide-react';

interface VinylPlayerProps {
  isPlaying: boolean;
  isLoading: boolean;
  isDemoMode: boolean;
  errorMessage: string | null;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeekDelta: (deltaMs: number) => void;
  onOpenDevicePicker?: () => void;
}

export function VinylPlayer({
  isPlaying,
  isLoading,
  isDemoMode,
  errorMessage,
  onTogglePlay,
  onRestart,
  onSeekDelta,
  onOpenDevicePicker,
}: VinylPlayerProps) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-3xl border border-white/10 bg-[#1A1230]/90 p-5 shadow-2xl backdrop-blur-md">
      {/* Spinning Vinyl Disc - 100% spoiler-free */}
      <div className="relative flex items-center justify-center py-1">
        <div
          className={`relative flex h-40 w-40 items-center justify-center rounded-full border-4 border-[#FF2E93]/70 bg-gradient-to-br from-[#1B1333] via-[#0B0815] to-[#1F1638] shadow-[0_0_36px_rgba(255,46,147,0.28)] ${
            isPlaying ? 'animate-vinyl-spin' : 'animate-vinyl-paused'
          }`}
        >
          {/* Grooves */}
          <div className="absolute inset-3 rounded-full border border-white/10" />
          <div className="absolute inset-6 rounded-full border border-white/5" />
          <div className="absolute inset-9 rounded-full border border-white/10" />
          <div className="absolute inset-12 rounded-full border border-white/5" />

          {/* Center mystery label */}
          <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full bg-gradient-to-br from-[#FF2E93] to-[#FF7A00] shadow-inner">
            <span className="text-xl font-black tracking-tight text-white">?</span>
          </div>
          <div className="absolute h-3 w-3 rounded-full bg-[#0E0A1A] ring-2 ring-white/80" />
        </div>

        {/* Animated Equalizer badge */}
        <div className="absolute -bottom-2 flex items-end gap-1 rounded-full border border-white/15 bg-[#0E0A1A]/95 px-3 py-1.5 shadow-lg">
          <span
            className={`h-3.5 w-1 rounded-full bg-[#FF2E93] origin-bottom ${
              isPlaying ? 'animate-eq-1' : 'scale-y-25 opacity-40'
            }`}
          />
          <span
            className={`h-4 w-1 rounded-full bg-[#FFB800] origin-bottom ${
              isPlaying ? 'animate-eq-2' : 'scale-y-25 opacity-40'
            }`}
          />
          <span
            className={`h-3 w-1 rounded-full bg-[#00E5FF] origin-bottom ${
              isPlaying ? 'animate-eq-3' : 'scale-y-25 opacity-40'
            }`}
          />
          <span
            className={`h-4 w-1 rounded-full bg-[#FF2E93] origin-bottom ${
              isPlaying ? 'animate-eq-4' : 'scale-y-25 opacity-40'
            }`}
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
          className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#FF2E93] to-[#FF7A00] text-white shadow-lg glow-pink transition active:scale-95 disabled:opacity-50"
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

      {errorMessage && (
        <div className="w-full rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3 text-left text-xs text-amber-100">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="flex-1 space-y-2">
              <p className="leading-relaxed">{errorMessage}</p>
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
      )}
    </div>
  );
}
