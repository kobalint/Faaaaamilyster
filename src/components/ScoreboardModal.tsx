import { Trophy, X } from 'lucide-react';
import type { Player } from '../types/game';
import { Timeline } from './Timeline';

interface ScoreboardModalProps {
  isOpen: boolean;
  players: Player[];
  currentPlayerId: string;
  targetCards: number;
  enableTokens: boolean;
  onClose: () => void;
}

export function ScoreboardModal({
  isOpen,
  players,
  currentPlayerId,
  targetCards,
  enableTokens,
  onClose,
}: ScoreboardModalProps) {
  if (!isOpen) return null;

  const sorted = [...players].sort(
    (a, b) => b.timeline.length - a.timeline.length
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-3xl border border-white/15 bg-[#18112C] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[#FFB800]" />
            <h3 className="text-lg font-extrabold text-white">
              Állás & Idővonalak
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-white/70 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-xs text-white/55">
          Cél: {targetCards} kártya összegyűjtése
        </p>

        <div className="mt-4 space-y-3 overflow-y-auto pr-1">
          {sorted.map((player) => {
            const isCurrent = player.id === currentPlayerId;
            return (
              <div
                key={player.id}
                className={`rounded-2xl border p-3.5 ${
                  isCurrent
                    ? 'border-[#FF2E93]/60 bg-[#FF2E93]/10'
                    : 'border-white/10 bg-white/5'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl">{player.emoji}</span>
                    <div>
                      <p className="text-sm font-extrabold text-white">
                        {player.name}
                        {isCurrent && (
                          <span className="ml-2 rounded-full bg-[#FF2E93] px-2 py-0.5 text-[10px] font-bold">
                            Most jön
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-white/60">
                        {player.timeline.length} / {targetCards} kártya
                      </p>
                    </div>
                  </div>
                  {enableTokens && (
                    <span className="rounded-full bg-[#FFB800]/20 px-3 py-1 text-xs font-extrabold text-[#FFB800]">
                      🪙 {player.tokens}
                    </span>
                  )}
                </div>
                <div className="mt-2">
                  <Timeline
                    timeline={player.timeline}
                    mode="preview"
                    selectedSlotIndex={null}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
