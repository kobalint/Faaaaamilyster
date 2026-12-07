import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import type { Track } from '../types/game';
import { looksLikeCompilationOrRemaster } from '../utils/shuffle';

interface RevealCardProps {
  track: Track;
  flippedInitially?: boolean;
}

export function RevealCard({ track, flippedInitially = true }: RevealCardProps) {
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
        <div className="flip-card-face absolute inset-0 flex flex-col items-center justify-center rounded-3xl border border-[#FF2E93]/40 bg-gradient-to-br from-[#231645] to-[#130C24] p-6 shadow-2xl">
          <Disc3 className="h-16 w-16 animate-spin text-[#FF2E93]" />
          <p className="mt-3 text-sm font-semibold text-white/75">Felfedés...</p>
        </div>

        {/* Back (Revealed track info) */}
        <div className="flip-card-face flip-card-back flex flex-col items-center rounded-3xl border border-white/15 bg-gradient-to-b from-[#251A44] to-[#140E26] p-5 text-center shadow-2xl">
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
