export function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

const COMPILATION_REGEX =
  /remaster|greatest|best of|collection|anthology|essential|anniversary|deluxe|válogatás|aranyalbum|platinum|hits\b/i;

export function looksLikeCompilationOrRemaster(albumName: string): boolean {
  return COMPILATION_REGEX.test(albumName);
}
