import { useState } from 'react';
import { Check, Minus, Pencil, Plus } from 'lucide-react';

interface TargetCardsPickerProps {
  value: number;
  onChange: (next: number) => void;
  variant?: 'setup' | 'lobby';
}

const PRESETS = [
  { count: 7, setupLabel: '7 (Gyors)', lobbyLabel: '7 kártya' },
  { count: 10, setupLabel: '10 (Normál)', lobbyLabel: '10 kártya' },
  { count: 12, setupLabel: '12 (Hosszú)', lobbyLabel: '12 kártya' },
] as const;

const MIN_CUSTOM = 2;
const MAX_CUSTOM = 11;

function clampCustom(n: number): number {
  return Math.max(MIN_CUSTOM, Math.min(MAX_CUSTOM, Math.round(n)));
}

export function TargetCardsPicker({
  value,
  onChange,
  variant = 'lobby',
}: TargetCardsPickerProps) {
  const isCustom = !PRESETS.some((p) => p.count === value);
  const [editingCustom, setEditingCustom] = useState(false);
  const [draft, setDraft] = useState(() => String(clampCustom(value)));

  const openOrToggleCustom = () => {
    if (editingCustom) {
      commitDraft();
      setEditingCustom(false);
      return;
    }
    const startVal = isCustom ? clampCustom(value) : Math.min(MAX_CUSTOM, value);
    setDraft(String(startVal));
    if (!isCustom) {
      onChange(startVal);
    }
    setEditingCustom(true);
  };

  const commitDraft = () => {
    const parsed = Number.parseInt(draft, 10);
    const next = Number.isNaN(parsed)
      ? clampCustom(value)
      : clampCustom(parsed);
    onChange(next);
    setDraft(String(next));
  };

  const stepCustom = (delta: number) => {
    const base = isCustom ? value : clampCustom(value);
    const next = clampCustom(base + delta);
    onChange(next);
    setDraft(String(next));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-stretch gap-1.5">
        {PRESETS.map((opt) => {
          const active = value === opt.count && !editingCustom;
          return (
            <button
              key={opt.count}
              type="button"
              onClick={() => {
                onChange(opt.count);
                setEditingCustom(false);
              }}
              className={`flex-1 rounded-xl border py-2 text-xs font-extrabold transition ${
                active
                  ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
                  : 'border-white/10 bg-white/5 text-white/70 hover:text-white'
              }`}
            >
              {variant === 'setup' ? opt.setupLabel : opt.lobbyLabel}
            </button>
          );
        })}

        <button
          type="button"
          onClick={openOrToggleCustom}
          aria-label="Egyedi cél kártyaszám"
          title="Egyedi cél kártyaszám (12 alatt)"
          className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-extrabold transition active:scale-95 ${
            isCustom || editingCustom
              ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFB800]'
              : 'border-white/10 bg-white/5 text-white/70 hover:text-white'
          }`}
        >
          <Pencil className="h-3.5 w-3.5" />
          {isCustom && <span>{value}</span>}
        </button>
      </div>

      {editingCustom && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#FFB800]/40 bg-[#0E0A1A]/85 px-3 py-2">
          <span className="text-[11px] font-bold text-white/75">
            Egyedi cél (2–11):
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepCustom(-1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-white active:scale-90"
              aria-label="Kevesebb célkártya"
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
              aria-label="Egyedi cél kártyaszám bevitele"
              className="w-12 rounded-lg border border-white/20 bg-[#1A1230] py-1 text-center text-sm font-black text-[#FFB800] focus:border-[#FFB800] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => stepCustom(1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-white active:scale-90"
              aria-label="Több célkártya"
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
              aria-label="Egyedi cél mentése"
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
