import { useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw, Search, X } from 'lucide-react';
import type { Track } from '../types/game';
import { looksLikeCompilationOrRemaster } from '../utils/shuffle';

interface YearEditorModalProps {
  isOpen: boolean;
  tracks: Track[];
  yearOverrides: Record<string, number>;
  onChangeYear: (trackId: string, year: number) => void;
  onResetYear: (trackId: string) => void;
  onClose: () => void;
}

export function YearEditorModal({
  isOpen,
  tracks,
  yearOverrides,
  onChangeYear,
  onResetYear,
  onClose,
}: YearEditorModalProps) {
  const [query, setQuery] = useState('');
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tracks.filter((t) => {
      const flagged = looksLikeCompilationOrRemaster(t.albumName);
      if (onlyFlagged && !flagged) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artists.toLowerCase().includes(q) ||
        t.albumName.toLowerCase().includes(q)
      );
    });
  }, [tracks, query, onlyFlagged]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-sm sm:items-center">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-3xl border border-white/15 bg-[#18112C] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-extrabold text-white">
              Évszámok ellenőrzése
            </h3>
            <p className="text-xs text-amber-300">
              ⚠️ Spoilerveszély! Itt látszanak a dalok címei és évei.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-white/70 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-white/40" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Keresés dalra vagy előadóra..."
              className="w-full rounded-xl border border-white/15 bg-white/5 py-2 pl-9 pr-3 text-sm text-white placeholder:text-white/40 focus:border-[#FF2E93] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyFlagged((v) => !v)}
            className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              onlyFlagged
                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                : 'border-white/15 bg-white/5 text-white/70'
            }`}
          >
            Csak gyanúsak
          </button>
        </div>

        <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
          {filtered.map((track) => {
            const currentYear = yearOverrides[track.id] ?? track.originalYear;
            const isModified = currentYear !== track.originalYear;
            const flagged = looksLikeCompilationOrRemaster(track.albumName);

            return (
              <div
                key={track.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">
                    {track.title}
                  </p>
                  <p className="truncate text-xs text-white/65">
                    {track.artists}
                  </p>
                  {flagged && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                      <AlertTriangle className="h-3 w-3" />
                      {track.albumName}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1920}
                    max={2030}
                    value={currentYear}
                    onChange={(e) => {
                      const val = Number.parseInt(e.target.value, 10);
                      if (!Number.isNaN(val) && val >= 1900 && val <= 2030) {
                        onChangeYear(track.id, val);
                      }
                    }}
                    className={`w-20 rounded-xl border px-2.5 py-1.5 text-center text-sm font-extrabold focus:outline-none ${
                      isModified
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                        : 'border-white/20 bg-[#0E0A1A] text-[#FFB800]'
                    }`}
                  />
                  {isModified && (
                    <button
                      type="button"
                      onClick={() => onResetYear(track.id)}
                      className="rounded-xl bg-white/10 p-1.5 text-white/70 hover:text-white"
                      title="Visszaállítás"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-2xl bg-gradient-to-r from-[#FF2E93] to-[#FF7A00] py-3 text-sm font-extrabold text-white"
        >
          Kész ({tracks.length} dal)
        </button>
      </div>
    </div>
  );
}
