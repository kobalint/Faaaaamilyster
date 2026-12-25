import { useState } from 'react';
import { Check, Minus, Pencil, Plus } from 'lucide-react';

interface StartingTokensPickerProps {
  value: number;
  onChange: (next: number) => void;
}

const PRESETS = [0, 2, 5] as const;
const MIN_CUSTOM = 0;
const MAX_CUSTOM = 10;

function clampCustom(n: number): number {
  return Math.max(MIN_CUSTOM, Math.min(MAX_CUSTOM, Math.round(n)));
}

export function StartingTokensPicker({
  value,
  onChange,
}: StartingTokensPickerProps) {
  const isCustom = !(PRESETS as readonly number[]).includes(value);
  const [editingCustom, setEditingCustom] = useState(false);
  const [draft, setDraft] = useState(() => String(clampCustom(value)));

  const commitDraft = () => {
    const parsed = Number.parseInt(draft, 10);
    const next = Number.isNaN(parsed)
      ? clampCustom(value)
      : clampCustom(parsed);
    onChange(next);
    setDraft(String(next));
  };

  const openOrToggleCustom = () => {
    if (editingCustom) {
      commitDraft();
      setEditingCustom(false);
      return;
    }
    const startVal = isCustom ? clampCustom(value) : clampCustom(value);
    setDraft(String(startVal));
    setEditingCustom(true);
  };

  const stepCustom = (delta: number) => {
    const base = clampCustom(value);
    const next = clampCustom(base + delta);
    onChange(next);
    setDraft(String(next));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-stretch gap-1.5">
        {PRESETS.map((count) => {
          const active = value === count && !editingCustom;
          return (
            <button
              key={count}
              type="button"
              onClick={() => {
                onChange(count);
                setEditingCustom(false);
              }}
              className={`flex-1 rounded-xl border py-1.5 text-xs font-black transition ${
                active
                  ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                  : 'border-white/15 bg-white/5 text-white/70 hover:text-white'
              }`}
            >
              {count} 🪙
            </button>
          );
        })}

        <button
          type="button"
          onClick={openOrToggleCustom}
          aria-label="Egyedi kezdő zsetonszám"
          title="Egyedi kezdő zsetonszám (0–10)"
          className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-black transition active:scale-95 ${
            isCustom || editingCustom
              ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
              : 'border-white/15 bg-white/5 text-white/70 hover:text-white'
          }`}
        >
          <Pencil className="h-3.5 w-3.5" />
          {isCustom && <span>{value}</span>}
        </button>
      </div>

      {editingCustom && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#FFB800]/40 bg-[#0E0A1A]/85 px-3 py-2">
          <span className="text-[11px] font-bold text-white/75">
            Egyedi kezdő (0–10):
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepCustom(-1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-white active:scale-90"
              aria-label="Kevesebb kezdő zseton"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <input
              type="number"
              inputMode="numeric"
              min={MIN_CUSTOM}
              max={MAX_CUSTOM}
              value={draft}
              onChange={(e) => {
                const raw = e.target.value;
                setDraft(raw);
                const parsed = Number.parseInt(raw, 10);
                if (
                  !Number.isNaN(parsed) &&
                  parsed >= MIN_CUSTOM &&
                  parsed <= MAX_CUSTOM
                ) {
                  onChange(parsed);
                }
              }}
              onBlur={commitDraft}
              aria-label="Egyedi kezdő zsetonszám bevitele"
              className="w-12 rounded-lg border border-white/20 bg-[#1A1230] py-1 text-center text-sm font-black text-[#FFB800] focus:border-[#FFB800] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => stepCustom(1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-white active:scale-90"
              aria-label="Több kezdő zseton"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                commitDraft();
                setEditingCustom(false);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1DB954] text-black active:scale-90"
              aria-label="Egyedi kezdő zsetonszám mentése"
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
