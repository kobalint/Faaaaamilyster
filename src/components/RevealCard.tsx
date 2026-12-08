import { useEffect, useState } from 'react';
import { Disc3, Loader2, Pause, Play } from 'lucide-react';
import type { Track } from '../types/game';
import { looksLikeCompilationOrRemaster } from '../utils/shuffle';

interface RevealCardProps {
  track: Track;
  flippedInitially?: boolean;
  isPlaying?: boolean;
  isAudioLoading?: boolean;
  onTogglePlay?: () => void;
}

export function RevealCard({
  track,
  flippedInitially = true,
  isPlaying = false,
  isAudioLoading = false,
  onTogglePlay,
}: RevealCardProps) {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    if (!flippedInitially) {
      setFlipped(false);
      return;
    }
    const timer = window.setTimeout(() => setFlipped(true), 80);
    return () => window.clearTimeout(timer);
  }, [track.id, flippedInitially]);

  const compilationHint =
    track.year === track.originalYear &&
    looksLikeCompilationOrRemaster(track.albumName);

  return (
    <div className="flip-card mx-auto w-full max-w-sm">
      <div
        className={`flip-card-inner min-h-[250px] ${flipped ? 'is-flipped' : ''}`}
      >
        {/* Front (Mystery back of card) */}
        <div className="reveal-card-surface flip-card-face absolute inset-0 flex flex-col items-center justify-center rounded-3xl border p-6 shadow-2xl">
          <Disc3 className="h-16 w-16 animate-spin text-[#FF2E93]" />
          <p className="mt-3 text-sm font-semibold text-white/75">Felfedés...</p>
        </div>

        {/* Back (Revealed track info) */}
        <div className="reveal-card-surface flip-card-face flip-card-back flex flex-col items-center rounded-3xl border p-5 text-center shadow-2xl">
          <div className="flex w-full items-center gap-4 text-left">
            {track.albumArtUrl ? (
              <img
                src={track.albumArtUrl}
                alt={track.albumName || track.title}
                className="h-20 w-20 shrink-0 rounded-2xl border border-white/15 object-cover shadow-lg"
              />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF2E93] to-[#FFB800]">
                <Disc3 className="h-9 w-9 text-white" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-baseline gap-2">
                <span className="bg-gradient-to-r from-[#FFB800] via-[#FF7A00] to-[#FF2E93] bg-clip-text text-5xl font-black tracking-tight text-transparent">
                  {track.year}
                </span>
                {track.year !== track.originalYear && (
                  <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                    javítva ({track.originalYear})
                  </span>
                )}
              </div>
              <h3 className="mt-1 truncate text-lg font-extrabold text-white">
                {track.title}
              </h3>
              <p className="truncate text-sm font-medium text-white/75">
                {track.artists}
              </p>
              {track.albumName && (
                <p className="mt-0.5 truncate text-[11px] text-white/45">
                  {track.albumName}
                </p>
              )}
            </div>
          </div>

          {onTogglePlay && (
            <button
              type="button"
              disabled={isAudioLoading}
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
              className={`mt-3 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-extrabold transition active:scale-95 disabled:opacity-60 ${
                isPlaying
                  ? 'border-[#1DB954]/60 bg-[#1DB954]/20 text-[#1DB954]'
                  : 'border-white/20 bg-white/10 text-white'
              }`}
            >
              {isAudioLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              <span>{isPlaying ? 'Szünet' : 'Dal lejátszása'}</span>
              {isPlaying && (
                <span className="flex h-3 items-end gap-0.5">
                  <span className="animate-eq-1 h-full w-0.5 rounded-full bg-[#1DB954]" />
                  <span className="animate-eq-2 h-full w-0.5 rounded-full bg-[#1DB954]" />
                  <span className="animate-eq-3 h-full w-0.5 rounded-full bg-[#1DB954]" />
                </span>
              )}
            </button>
          )}

          {compilationHint && (
            <div className="mt-3 w-full rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
              ⚠️ Ez egy válogatás/remaster albumnak tűnik — az eredeti megjelenési év korábbi lehet!
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
