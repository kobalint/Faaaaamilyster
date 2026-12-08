import { useEffect, useRef } from 'react';
import { Plus, Target, Zap } from 'lucide-react';
import type { Player, StealAttempt, Track } from '../types/game';

interface TimelineProps {
  timeline: Track[];
  mode: 'preview' | 'place' | 'steal';
  selectedSlotIndex: number | null;
  activePlayerName?: string;
  stealAttempts?: StealAttempt[];
  players?: Player[];
  activeChallengerId?: string | null;
  onSelectSlot?: (slotIndex: number) => void;
}

function getSlotLabel(timeline: Track[], slotIndex: number): string {
  if (timeline.length === 0) return 'Ide';
  if (slotIndex === 0) return `${timeline[0].year} előtt`;
  if (slotIndex === timeline.length) return `${timeline[timeline.length - 1].year} után`;
  const left = timeline[slotIndex - 1].year;
  const right = timeline[slotIndex].year;
  if (left === right) return `${left} közé`;
  return `${left}–${right}`;
}

export function Timeline({
  timeline,
  mode,
  selectedSlotIndex,
  activePlayerName,
  stealAttempts = [],
  players = [],
  activeChallengerId,
  onSelectSlot,
}: TimelineProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (container.scrollWidth <= container.clientWidth) return;

    if (selectedSlotIndex !== null) {
      const slotEl = slotRefs.current.get(selectedSlotIndex);
      if (slotEl) {
        const targetLeft =
          slotEl.offsetLeft - container.clientWidth / 2 + slotEl.clientWidth / 2;
        container.scrollTo({
          left: Math.max(0, targetLeft),
          behavior: 'smooth',
        });
        return;
      }
    }

    container.scrollTo({
      left: Math.max(0, (container.scrollWidth - container.clientWidth) / 2),
      behavior: 'smooth',
    });
  }, [selectedSlotIndex, timeline.length, mode]);

  if (mode === 'preview') {
    return (
      <div
        ref={containerRef}
        className="timeline-scroll flex items-center gap-2 overflow-x-auto pb-2 pt-1"
      >
        {timeline.map((track) => (
          <div
            key={track.id}
            className="timeline-card-surface flex w-24 shrink-0 flex-col items-center rounded-2xl border px-2.5 py-2.5 text-center shadow"
          >
            <span className="text-xl font-black text-[#FFB800]">{track.year}</span>
            <span className="mt-0.5 line-clamp-1 w-full text-[11px] font-semibold text-white/85">
              {track.title}
            </span>
            <span className="line-clamp-1 w-full text-[10px] text-white/50">
              {track.artists}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="timeline-scroll flex items-stretch gap-2 overflow-x-auto px-1 pb-3 pt-2"
    >
      {Array.from({ length: timeline.length + 1 }, (_, slotIdx) => {
        const isActivePick = selectedSlotIndex === slotIdx;
        const steal = stealAttempts.find((s) => s.slotIndex === slotIdx);
        const stealer = steal
          ? players.find((p) => p.id === steal.playerId)
          : undefined;

        const isDisabled =
          mode === 'steal' &&
          (isActivePick ||
            !activeChallengerId ||
            (Boolean(steal) && steal?.playerId !== activeChallengerId));

        const label = getSlotLabel(timeline, slotIdx);

        return (
          <div key={`slot-${slotIdx}`} className="flex items-stretch gap-2">
            {/* Slot button */}
            <button
              ref={(el) => {
                if (el) slotRefs.current.set(slotIdx, el);
                else slotRefs.current.delete(slotIdx);
              }}
              type="button"
              disabled={isDisabled}
              onClick={() => onSelectSlot?.(slotIdx)}
              className={`flex min-w-[78px] shrink-0 flex-col items-center justify-center rounded-2xl border-2 px-2.5 py-3 text-center transition active:scale-95 ${
                isActivePick
                  ? 'border-[#FF2E93] bg-[#FF2E93]/25 text-white glow-pink'
                  : steal
                    ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-white glow-cyan'
                    : isDisabled
                      ? 'border-white/5 bg-white/[0.02] text-white/25'
                      : 'border-dashed border-white/30 bg-white/5 text-white/85 hover:border-[#FFB800] hover:bg-[#FFB800]/10'
              }`}
            >
              {isActivePick ? (
                <>
                  <Target className="h-5 w-5 text-[#FF2E93]" />
                  <span className="mt-1 text-[10px] font-extrabold uppercase tracking-wide text-pink-200">
                    {mode === 'steal'
                      ? `${activePlayerName || 'Tipp'}`
                      : 'Kiválasztva'}
                  </span>
                </>
              ) : steal && stealer ? (
                <>
                  <span className="text-lg">{stealer.emoji}</span>
                  <span className="mt-0.5 flex items-center gap-0.5 text-[10px] font-extrabold text-[#00E5FF]">
                    <Zap className="h-3 w-3" />
                    {stealer.name}
                  </span>
                </>
              ) : (
                <>
                  <Plus className="h-5 w-5 text-[#FFB800]" />
                  <span className="mt-1 text-[11px] font-bold leading-tight">
                    {label}
                  </span>
                </>
              )}
            </button>

            {/* Existing card after this slot */}
            {slotIdx < timeline.length && (
              <div className="timeline-card-surface flex w-28 shrink-0 flex-col justify-between rounded-2xl border p-3 text-center shadow-lg">
                <span className="text-2xl font-black tracking-tight text-[#FFB800]">
                  {timeline[slotIdx].year}
                </span>
                <div className="mt-1.5">
                  <p className="line-clamp-2 text-xs font-bold leading-snug text-white">
                    {timeline[slotIdx].title}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-[10px] text-white/60">
                    {timeline[slotIdx].artists}
                  </p>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
