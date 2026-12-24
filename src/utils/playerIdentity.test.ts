import { describe, expect, it } from 'vitest';
import {
  FUNNY_RANDOM_NAMES,
  isInvalidPlayerName,
  pickFirstAvailableEmoji,
  pickUniqueRandomName,
  PLAYER_EMOJIS,
} from './playerIdentity';

describe('playerIdentity utilities', () => {
  it('provides 48 unique emojis', () => {
    expect(PLAYER_EMOJIS.length).toBe(48);
    expect(new Set(PLAYER_EMOJIS).size).toBe(48);
  });

  it('rejects empty, single-char, and generic Játékos/Player names', () => {
    expect(isInvalidPlayerName('')).toBe(true);
    expect(isInvalidPlayerName('   ')).toBe(true);
    expect(isInvalidPlayerName('A')).toBe(true);
    expect(isInvalidPlayerName('Játékos')).toBe(true);
    expect(isInvalidPlayerName('jatekos')).toBe(true);
    expect(isInvalidPlayerName('  JÁTÉKOS ')).toBe(true);
    expect(isInvalidPlayerName('Player')).toBe(true);
    expect(isInvalidPlayerName('2. játékos')).toBe(true);
    expect(isInvalidPlayerName('3. player')).toBe(true);

    expect(isInvalidPlayerName('Bálint')).toBe(false);
    expect(isInvalidPlayerName('Anya')).toBe(false);
    expect(isInvalidPlayerName('Bakelit Betyár')).toBe(false);
  });

  it('picks unique funny random names avoiding already used names', () => {
    const used = FUNNY_RANDOM_NAMES.slice(0, FUNNY_RANDOM_NAMES.length - 1);
    const picked = pickUniqueRandomName(used, () => 0);
    expect(picked).toBe(FUNNY_RANDOM_NAMES[FUNNY_RANDOM_NAMES.length - 1]);

    // When all base names are taken, adds numeric suffix cleanly
    const suffixed = pickUniqueRandomName([...FUNNY_RANDOM_NAMES], () => 0);
    expect(suffixed).toBe(`${FUNNY_RANDOM_NAMES[0]} 2`);
  });

  it('picks preferred emoji when free or first available when taken', () => {
    expect(pickFirstAvailableEmoji(['🦊', '🐻'], '🚀')).toBe('🚀');
    expect(pickFirstAvailableEmoji(['🦊', '🐻'], '🦊')).toBe('🐸');
  });
});
