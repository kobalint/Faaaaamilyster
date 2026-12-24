export const PLAYER_EMOJIS = [
  '🦊', '🐻', '🐸', '🦄', '🦁', '🐬',
  '🐼', '🐨', '🐯', '🐙', '🦖', '🐧',
  '🦉', '🐝', '🦋', '🦩', '🐺', '🦝',
  '🦥', '🐳', '🎸', '🎧', '🎤', '🎷',
  '🎺', '🥁', '🎹', '🪩', '🎵', '🎉',
  '🔥', '⚡', '👑', '💎', '🚀', '🌈',
  '👽', '🤖', '👻', '🧙', '🥷', '🧛',
  '🧜', '🤠', '🥳', '😎', '🎅', '🎄',
] as const;

export const FUNNY_RANDOM_NAMES = [
  'Bakelit Betyár',
  'Diszkó Róka',
  'Refrén Mester',
  'Kazettás Király',
  'Retro Rakéta',
  'Buli Bagoly',
  'Sláger Sárkány',
  'Basszus Borz',
  'Ütem Üstökös',
  'Vokál Varázsló',
  'Táncoló Tigris',
  'Popcorn Panda',
  'Neon Nyúl',
  'Gitár Gepárd',
  'Kórus Kenguru',
  'Füles Farkas',
  'Hangerő Hód',
  'Ritmus Rák',
  'Szinti Sün',
  'Klip Koala',
  'Dallam Dínó',
  'Stúdió Sas',
  'Csillag Csiga',
  'Mikrofon Medve',
  'Pörgős Pingvin',
  'Lázas Láma',
  'Bűvös Bálna',
  'Zúzó Zebra',
] as const;

function normalizeNameForCheck(raw: string): string {
  return raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Rejects empty names, single-character names, and generic placeholder names
 * such as "Játékos", "Player", or "2. játékos".
 */
export function isInvalidPlayerName(raw: string): boolean {
  const normalized = normalizeNameForCheck(raw);
  if (normalized.length < 2) return true;
  if (normalized === 'jatekos' || normalized === 'player') return true;
  if (/^\d+\.\s*(?:jatekos|player)$/.test(normalized)) return true;
  return false;
}

export function pickUniqueRandomName(
  usedNames: Iterable<string>,
  randomFn: () => number = Math.random
): string {
  const used = new Set(
    Array.from(usedNames).map((name) => normalizeNameForCheck(name))
  );
  const available = FUNNY_RANDOM_NAMES.filter(
    (name) => !used.has(normalizeNameForCheck(name))
  );

  if (available.length > 0) {
    const idx = Math.floor(randomFn() * available.length);
    return available[Math.min(available.length - 1, Math.max(0, idx))];
  }

  let suffix = 2;
  const base =
    FUNNY_RANDOM_NAMES[
      Math.floor(randomFn() * FUNNY_RANDOM_NAMES.length) %
        FUNNY_RANDOM_NAMES.length
    ];
  while (used.has(normalizeNameForCheck(`${base} ${suffix}`))) {
    suffix += 1;
  }
  return `${base} ${suffix}`;
}

export function pickFirstAvailableEmoji(
  takenEmojis: Iterable<string>,
  preferred?: string
): string {
  const taken = new Set(takenEmojis);
  if (preferred && !taken.has(preferred)) {
    return preferred;
  }
  const firstFree = PLAYER_EMOJIS.find((emoji) => !taken.has(emoji));
  return firstFree ?? PLAYER_EMOJIS[0];
}
