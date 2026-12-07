import type { AppThemeId } from '../types/game';

export type { AppThemeId };

export const DEFAULT_STEAL_BANNER_TEXT = 'LOPÁS IDŐ!';

export const STEAL_TEXT_PRESETS = [
  'LOPÁS IDŐ!',
  'CSÓRÁS TIME!',
  'NYÚLJÁTOK LE!',
  'A GRINCH VISZI!',
] as const;

export interface ThemeMeta {
  id: AppThemeId;
  name: string;
  emoji: string;
  description: string;
  themeColorHex: string;
  swatchGradient: string;
  stealEmojis: string;
  stealBadgeClass: string;
  stealCardStyle: {
    borderColor: string;
    background: string;
    boxShadow: string;
  };
  ambientParticles: Array<{
    char: string;
    leftPct: number;
    delaySec: number;
    durationSec: number;
    sizeClass: string;
  }>;
}

export const THEMES: Record<AppThemeId, ThemeMeta> = {
  neon: {
    id: 'neon',
    name: 'Neon Party',
    emoji: '🎵',
    description: 'Klasszikus lila-pink-cián bulihangulat',
    themeColorHex: '#0E0A1A',
    swatchGradient: 'from-[#FF2E93] via-[#A855F7] to-[#00E5FF]',
    stealEmojis: '🚨⚡🦝',
    stealBadgeClass: 'from-[#00E5FF] via-[#FF2E93] to-[#FFB800]',
    stealCardStyle: {
      borderColor: '#00E5FF',
      background:
        'linear-gradient(145deg, rgba(0, 229, 255, 0.96), rgba(37, 99, 235, 0.96) 55%, rgba(255, 46, 147, 0.96))',
      boxShadow: '0 0 42px rgba(0, 229, 255, 0.65)',
    },
    ambientParticles: [],
  },
  grinch: {
    id: 'grinch',
    name: 'Grinch',
    emoji: '😈',
    description: 'Méregzöld fenyőfény & karácsonyi csínytevés',
    themeColorHex: '#071F12',
    swatchGradient: 'from-[#76FF03] via-[#16A34A] to-[#EF4444]',
    stealEmojis: '💚😈🎄',
    stealBadgeClass: 'from-[#76FF03] via-[#22C55E] to-[#EF4444]',
    stealCardStyle: {
      borderColor: '#76FF03',
      background:
        'linear-gradient(145deg, rgba(118, 255, 3, 0.96), rgba(21, 128, 61, 0.97) 58%, rgba(220, 38, 38, 0.96))',
      boxShadow: '0 0 44px rgba(118, 255, 3, 0.7)',
    },
    ambientParticles: [
      { char: '❄️', leftPct: 8, delaySec: 0, durationSec: 11, sizeClass: 'text-base' },
      { char: '💚', leftPct: 22, delaySec: 2.2, durationSec: 13, sizeClass: 'text-sm' },
      { char: '🎄', leftPct: 44, delaySec: 1.1, durationSec: 14, sizeClass: 'text-base' },
      { char: '😈', leftPct: 68, delaySec: 3.5, durationSec: 12, sizeClass: 'text-sm' },
      { char: '❄️', leftPct: 87, delaySec: 0.7, durationSec: 10, sizeClass: 'text-lg' },
    ],
  },
  santa: {
    id: 'santa',
    name: 'Télapó',
    emoji: '🎅',
    description: 'Ünnepi mikuláspiros, arany csillogás & hóesés',
    themeColorHex: '#240710',
    swatchGradient: 'from-[#EF4444] via-[#F59E0B] to-[#FFFBEB]',
    stealEmojis: '🎅🎁❄️',
    stealBadgeClass: 'from-[#EF4444] via-[#FACC15] to-[#F8FAFC]',
    stealCardStyle: {
      borderColor: '#FACC15',
      background:
        'linear-gradient(145deg, rgba(220, 38, 38, 0.97), rgba(180, 25, 35, 0.97) 55%, rgba(234, 179, 8, 0.96))',
      boxShadow: '0 0 44px rgba(250, 204, 21, 0.65)',
    },
    ambientParticles: [
      { char: '❄️', leftPct: 10, delaySec: 0, durationSec: 10, sizeClass: 'text-base' },
      { char: '🎁', leftPct: 28, delaySec: 2.6, durationSec: 14, sizeClass: 'text-sm' },
      { char: '✨', leftPct: 50, delaySec: 1.2, durationSec: 11, sizeClass: 'text-sm' },
      { char: '🎅', leftPct: 72, delaySec: 3.1, durationSec: 15, sizeClass: 'text-base' },
      { char: '❄️', leftPct: 90, delaySec: 0.9, durationSec: 9.5, sizeClass: 'text-lg' },
    ],
  },
};

export function normalizeThemeId(value?: string | null): AppThemeId {
  if (value === 'grinch' || value === 'santa' || value === 'neon') {
    return value;
  }
  return 'neon';
}

export function getThemeMeta(value?: string | null): ThemeMeta {
  return THEMES[normalizeThemeId(value)];
}

export function resolveStealBannerText(customText?: string | null): string {
  const trimmed = customText?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_STEAL_BANNER_TEXT;
}
