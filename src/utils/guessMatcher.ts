import type { AutoGuessResult, Track, TrackGuess } from '../types/game';

const NOISE_BRACKET_RE =
  /(\(|\[)[^)\]]*(remaster|radio edit|live|version|feat\.?|ft\.?|original mix|mono|stereo|deluxe|bonus|from )[^)\]]*(\)|\])/gi;
const TRAILING_DASH_VERSION_RE =
  /\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|live|radio edit|version|mono|stereo|deluxe|original mix).*$/i;

/**
 * Normalizes a song title or artist name by removing diacritics, remaster/version
 * suffixes, and punctuation so fuzzy comparisons tolerate casual player typing.
 */
export function normalizeGuessText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(TRAILING_DASH_VERSION_RE, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, idx) => idx);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j];
    }
  }

  return prev[b.length];
}

function stripLeadingThe(text: string): string {
  return text.startsWith('the ') ? text.slice(4).trim() : text;
}

export function isFuzzyTokenMatch(
  guessNorm: string,
  targetNorm: string
): boolean {
  if (guessNorm.length < 2 || targetNorm.length < 2) return false;

  const g = stripLeadingThe(guessNorm);
  const t = stripLeadingThe(targetNorm);
  if (!g || !t) return false;

  if (g === t) return true;

  if (g.length >= 4 && t.includes(g) && g.length / t.length >= 0.65) {
    return true;
  }
  if (t.length >= 4 && g.includes(t) && t.length / g.length >= 0.65) {
    return true;
  }

  const maxLen = Math.max(g.length, t.length);
  const dist = levenshteinDistance(g, t);
  const similarity = 1 - dist / maxLen;
  return similarity >= 0.78;
}

/**
 * Evaluates a player's artist + title guess against a track using accent-insensitive,
 * remaster-tolerant fuzzy matching.
 */
export function evaluateTrackGuess(
  guess: TrackGuess | null | undefined,
  track: Pick<Track, 'artists' | 'title'>
): AutoGuessResult {
  if (!guess) {
    return { artistMatched: false, titleMatched: false, bothMatched: false };
  }

  const normArtistGuess = normalizeGuessText(guess.artist);
  const normTitleGuess = normalizeGuessText(guess.title);

  const artistCandidates = [
    track.artists,
    ...track.artists.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b)\s*/i),
  ]
    .map((part) => normalizeGuessText(part))
    .filter((part) => part.length >= 2);

  const artistMatched =
    normArtistGuess.length >= 2 &&
    artistCandidates.some((candidate) =>
      isFuzzyTokenMatch(normArtistGuess, candidate)
    );

  const coreTitle = track.title.split(' - ')[0] || track.title;
  const titleCandidates = [track.title, coreTitle]
    .map((part) => normalizeGuessText(part))
    .filter((part) => part.length >= 2);

  const titleMatched =
    normTitleGuess.length >= 2 &&
    titleCandidates.some((candidate) =>
      isFuzzyTokenMatch(normTitleGuess, candidate)
    );

  return {
    artistMatched,
    titleMatched,
    bothMatched: artistMatched && titleMatched,
  };
}
