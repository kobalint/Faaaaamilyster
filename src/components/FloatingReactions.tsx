import { REACTION_EMOJIS, type ReactionEvent } from '../multiplayer/protocol';

export function FloatingReactionsOverlay({
  reactions,
}: {
  reactions: ReactionEvent[];
}) {
  if (reactions.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      aria-hidden="true"
    >
      {reactions.map((rx, idx) => {
        const hash = rx.id
          .split('')
          .reduce((acc, ch) => acc + ch.charCodeAt(0), idx * 17);
        const leftPct = 10 + (hash % 74);

        return (
          <div
            key={rx.id}
            style={{ left: `${leftPct}%`, bottom: '14%' }}
            className="animate-reaction-float-up absolute flex -translate-x-1/2 flex-col items-center gap-0.5"
          >
            <span className="text-4xl drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]">
              {rx.emoji}
            </span>
            <span className="whitespace-nowrap rounded-full border border-white/20 bg-black/75 px-2 py-0.5 text-[10px] font-extrabold text-white shadow">
              {rx.senderEmoji} {rx.senderName}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function ReactionPickerBar({
  onSend,
}: {
  onSend: (emoji: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-1 rounded-2xl border border-white/10 bg-[#1A1230]/85 px-2.5 py-1.5">
      <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/50">
        Reakció
      </span>
      <div className="flex items-center gap-1">
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onSend(emoji)}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/5 text-lg transition hover:bg-white/15 active:scale-125"
            aria-label={`Reakció: ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
