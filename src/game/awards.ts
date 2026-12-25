import type { Player, RoundHistoryEntry } from '../types/game';
import { formatTokenCount, normalizeTokenCount } from './engine';

export interface PlayerMatchStats {
  playerId: string;
  correctPlacements: number;
  turnsTaken: number;
  stealsWon: number;
  stealsAttempted: number;
  timesStolenFrom: number;
  bonusGuesses: number;
  bestStreak: number;
}

export interface PartyAward {
  id: string;
  emoji: string;
  title: string;
  subtitle: string;
  player: Player;
  accentColor: string;
}

function pickTopPlayer<T extends PlayerMatchStats>(
  statsList: T[],
  scoreFn: (s: T) => number,
  minScore: number
): { stat: T; score: number } | null {
  let bestStat: T | null = null;
  let bestScore = minScore - 1;
  for (const stat of statsList) {
    const score = scoreFn(stat);
    if (score >= minScore && score > bestScore) {
      bestScore = score;
      bestStat = stat;
    }
  }
  return bestStat ? { stat: bestStat, score: bestScore } : null;
}

/**
 * Computes per-player match statistics and awards fun party titles
 * from the recorded round history.
 */
export function computeMatchStatsAndAwards(
  players: Player[],
  roundHistory: RoundHistoryEntry[] = []
): {
  statsByPlayerId: Record<string, PlayerMatchStats>;
  awards: PartyAward[];
} {
  const statsByPlayerId: Record<string, PlayerMatchStats> = {};
  const currentStreaks: Record<string, number> = {};

  for (const player of players) {
    statsByPlayerId[player.id] = {
      playerId: player.id,
      correctPlacements: 0,
      turnsTaken: 0,
      stealsWon: 0,
      stealsAttempted: 0,
      timesStolenFrom: 0,
      bonusGuesses: 0,
      bestStreak: 0,
    };
    currentStreaks[player.id] = 0;
  }

  for (const round of roundHistory) {
    const activeStats = statsByPlayerId[round.activePlayerId];
    if (activeStats) {
      activeStats.turnsTaken += 1;
      if (round.activePlayerCorrect) {
        activeStats.correctPlacements += 1;
        currentStreaks[round.activePlayerId] =
          (currentStreaks[round.activePlayerId] ?? 0) + 1;
        activeStats.bestStreak = Math.max(
          activeStats.bestStreak,
          currentStreaks[round.activePlayerId]
        );
      } else {
        currentStreaks[round.activePlayerId] = 0;
        if (round.stealerPlayerId) {
          activeStats.timesStolenFrom += 1;
        }
      }

      if (
        !round.bonusPointsByPlayerId &&
        !Array.isArray(round.bonusWinnerIds) &&
        (round.bonusTokenAwarded || round.artistTitleMatched)
      ) {
        activeStats.bonusGuesses += 1;
      }
    }

    if (round.bonusPointsByPlayerId) {
      for (const [winnerId, pts] of Object.entries(round.bonusPointsByPlayerId)) {
        if (statsByPlayerId[winnerId] && pts > 0) {
          statsByPlayerId[winnerId].bonusGuesses = normalizeTokenCount(
            statsByPlayerId[winnerId].bonusGuesses + pts
          );
        }
      }
    } else if (Array.isArray(round.bonusWinnerIds)) {
      for (const winnerId of new Set(round.bonusWinnerIds)) {
        if (statsByPlayerId[winnerId]) {
          statsByPlayerId[winnerId].bonusGuesses += 1;
        }
      }
    }

    for (const challengerId of round.attemptedStealerIds) {
      const challengerStats = statsByPlayerId[challengerId];
      if (challengerStats) {
        challengerStats.stealsAttempted += 1;
      }
    }

    if (round.stealerPlayerId && statsByPlayerId[round.stealerPlayerId]) {
      statsByPlayerId[round.stealerPlayerId].stealsWon += 1;
    }
  }

  const statsList = Object.values(statsByPlayerId);
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const awards: PartyAward[] = [];

  const topThief = pickTopPlayer(statsList, (s) => s.stealsWon, 1);
  if (topThief) {
    const player = playerMap.get(topThief.stat.playerId);
    if (player) {
      awards.push({
        id: 'master-thief',
        emoji: '🕵️',
        title: 'Mestertolvaj',
        subtitle: `${topThief.score} sikeres lopás`,
        player,
        accentColor: '#00E5FF',
      });
    }
  }

  const topLexicon = pickTopPlayer(statsList, (s) => s.bonusGuesses, 0.5);
  if (topLexicon) {
    const player = playerMap.get(topLexicon.stat.playerId);
    if (player) {
      awards.push({
        id: 'music-lexicon',
        emoji: '🧠',
        title: 'Élő Zenelexikon',
        subtitle: `${formatTokenCount(topLexicon.score)} pontnyi eltalált előadó / cím`,
        player,
        accentColor: '#FFB800',
      });
    }
  }

  const topVictim = pickTopPlayer(statsList, (s) => s.timesStolenFrom, 1);
  if (topVictim) {
    const player = playerMap.get(topVictim.stat.playerId);
    if (player) {
      awards.push({
        id: 'prime-victim',
        emoji: '😭',
        title: 'Elsőszámú Áldozat',
        subtitle: `${topVictim.score} kártyát loptak el tőle`,
        player,
        accentColor: '#F43F5E',
      });
    }
  }

  const topStreak = pickTopPlayer(statsList, (s) => s.bestStreak, 2);
  if (topStreak) {
    const player = playerMap.get(topStreak.stat.playerId);
    if (player) {
      awards.push({
        id: 'flawless-streak',
        emoji: '🔥',
        title: 'Hibátlan Széria',
        subtitle: `Zsinórban ${topStreak.score} hibátlan évszám`,
        player,
        accentColor: '#FF7A00',
      });
    }
  }

  if (awards.length < 2) {
    const topYearMaster = pickTopPlayer(
      statsList,
      (s) => s.correctPlacements,
      1
    );
    if (topYearMaster) {
      const player = playerMap.get(topYearMaster.stat.playerId);
      if (player) {
        awards.push({
          id: 'year-master',
          emoji: '🎯',
          title: 'Évszám-mester',
          subtitle: `${topYearMaster.score} pontos évszám-találat`,
          player,
          accentColor: '#22C55E',
        });
      }
    }

    const recklessRobber = pickTopPlayer(
      statsList,
      (s) => (s.stealsWon === 0 ? s.stealsAttempted : 0),
      1
    );
    if (recklessRobber) {
      const player = playerMap.get(recklessRobber.stat.playerId);
      if (player) {
        awards.push({
          id: 'reckless-robber',
          emoji: '🎲',
          title: 'Vakmerő Rabló',
          subtitle: `${recklessRobber.score} merész lopási kísérlet`,
          player,
          accentColor: '#A855F7',
        });
      }
    }
  }

  return {
    statsByPlayerId,
    awards: awards.slice(0, 4),
  };
}
