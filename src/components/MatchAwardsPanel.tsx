import { Award } from 'lucide-react';
import { computeMatchStatsAndAwards } from '../game/awards';
import type { Player, RoundHistoryEntry } from '../types/game';

interface MatchAwardsPanelProps {
  players: Player[];
  roundHistory?: RoundHistoryEntry[];
}

export function MatchAwardsPanel({
  players,
  roundHistory = [],
}: MatchAwardsPanelProps) {
  const { awards, statsByPlayerId } = computeMatchStatsAndAwards(
    players,
    roundHistory
  );

  if (roundHistory.length === 0) return null;

  return (
    <div className="space-y-3">
      {awards.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#FFB800]">
            <Award className="h-3.5 w-3.5" />
            Különdíjak
          </p>
          <div className="grid grid-cols-2 gap-2">
            {awards.map((award) => (
              <div
                key={award.id}
                className="rounded-2xl border border-white/15 bg-[#1A1230]/90 p-2.5 shadow"
                style={{ borderColor: `${award.accentColor}55` }}
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-xl">{award.emoji}</span>
                  <span className="truncate text-xs font-black text-white">
                    {award.title}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs font-extrabold text-white/90">
                  {award.player.emoji} {award.player.name}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold text-white/60">
                  {award.subtitle}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {players.map((p) => {
          const st = statsByPlayerId[p.id];
          if (!st) return null;
          return (
            <div
              key={`stat-${p.id}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-white/80"
            >
              <span>
                {p.emoji} {p.name}:
              </span>
              <span>🎯{st.correctPlacements}</span>
              <span>⚡{st.stealsWon}</span>
              <span>🧠{st.bonusGuesses}</span>
              {st.bestStreak >= 2 && <span>🔥{st.bestStreak}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
