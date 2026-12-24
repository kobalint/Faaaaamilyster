import { Lock, X } from 'lucide-react';
import { PLAYER_EMOJIS } from '../utils/playerIdentity';

interface EmojiPickerModalProps {
  isOpen: boolean;
  selectedEmoji: string;
  takenEmojis: string[];
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export function EmojiPickerModal({
  isOpen,
  selectedEmoji,
  takenEmojis,
  onSelect,
  onClose,
}: EmojiPickerModalProps) {
  if (!isOpen) return null;

  const takenSet = new Set(takenEmojis.filter((e) => e !== selectedEmoji));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-4 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#18112C] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-white">
              Válassz egyedi ikont ({PLAYER_EMOJIS.length})
            </h3>
            <p className="text-[11px] text-white/55">
              A lakatolt ikonokat már más játékos használja
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-white/70 hover:text-white"
            aria-label="Ikonválasztó bezárása"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid max-h-72 grid-cols-6 gap-2 overflow-y-auto pr-1">
          {PLAYER_EMOJIS.map((emoji) => {
            const isSelected = emoji === selectedEmoji;
            const isTaken = takenSet.has(emoji);
            return (
              <button
                key={emoji}
                type="button"
                disabled={isTaken}
                onClick={() => {
                  if (isTaken) return;
                  onSelect(emoji);
                  onClose();
                }}
                aria-label={isTaken ? `${emoji} foglalt` : `Ikon: ${emoji}`}
                className={`relative flex h-12 w-full items-center justify-center rounded-2xl border text-2xl transition ${
                  isSelected
                    ? 'border-[#FFB800] bg-[#FFB800]/25 ring-2 ring-[#FFB800]/50'
                    : isTaken
                      ? 'cursor-not-allowed border-white/5 bg-white/[0.03] opacity-25'
                      : 'border-white/10 bg-[#0E0A1A]/75 hover:border-white/30 active:scale-90'
                }`}
              >
                <span>{emoji}</span>
                {isTaken && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/80 text-white/80">
                    <Lock className="h-2.5 w-2.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
