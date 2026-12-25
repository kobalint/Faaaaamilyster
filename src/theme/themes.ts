import type { AppThemeId } from '../types/game';

export type { AppThemeId };

export type ThemeCategoryId = 'classic' | 'movies' | 'games' | 'marvel' | 'dc';

export interface ThemeCategoryMeta {
  id: ThemeCategoryId;
  name: string;
  emoji: string;
  description: string;
  isFolder?: boolean;
}

export const THEME_CATEGORIES: ThemeCategoryMeta[] = [
  {
    id: 'classic',
    name: 'Ünnepek',
    emoji: '🎉',
    description: 'Neon buli, karácsony, Halloween és húsvét',
  },
  {
    id: 'movies',
    name: 'Filmek',
    emoji: '🎬',
    description: 'Kultikus filmek és sorozatvilágok',
  },
  {
    id: 'games',
    name: 'Játékok',
    emoji: '🎮',
    description: 'Videójátékok és asztali szerepjátékok',
  },
  {
    id: 'marvel',
    name: 'Marvel',
    emoji: '🦸',
    description: 'MCU & Bosszúállók mappa',
    isFolder: true,
  },
  {
    id: 'dc',
    name: 'DC',
    emoji: '🦇',
    description: 'DC Universe & hősök mappa',
    isFolder: true,
  },
];

export const DEFAULT_STEAL_BANNER_TEXT = 'LOPÁS IDŐ!';

export const STEAL_TEXT_PRESETS = [
  'LOPÁS IDŐ!',
  'CSÓRÁS TIME!',
  'NYÚLJÁTOK LE!',
  'A GRINCH VISZI!',
] as const;

export interface ThemePalette {
  bgDeep: string;
  bgCard: string;
  bgModal: string;
  bgGradient: string;
  glow1: string;
  glow2: string;
  accentPrimary: string;
  accentSecondary: string;
  accentTertiary: string;
  cardSurface: string;
  cardBorder: string;
  revealSurface: string;
  revealBorder: string;
  scrollThumb: string;
}

export interface ThemeVinylStyle {
  rimColor: string;
  discBg: string;
  grooveColor: string;
  glowColor: string;
  labelBg: string;
  eqColors: [string, string, string, string];
}

export interface ThemeMeta {
  id: AppThemeId;
  category: ThemeCategoryId;
  name: string;
  emoji: string;
  description: string;
  defaultStealText: string;
  themeColorHex: string;
  swatchGradient: string;
  stealEmojis: string;
  stealBadgeClass: string;
  stealCardStyle: {
    borderColor: string;
    background: string;
    boxShadow: string;
  };
  palette: ThemePalette;
  vinyl: ThemeVinylStyle;
  ambientParticles: Array<{
    char: string;
    leftPct: number;
    delaySec: number;
    durationSec: number;
    sizeClass: string;
  }>;
}

interface ThemeSeed {
  id: AppThemeId;
  category: ThemeCategoryId;
  name: string;
  emoji: string;
  description: string;
  defaultStealText: string;
  bgDeep: string;
  bgCard: string;
  accent1: string;
  accent2: string;
  accent3: string;
  stealEmojis: string;
  particles: string[];
  discBg?: string;
}

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return '255, 255, 255';
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `${r}, ${g}, ${b}`;
}

function rgba(hex: string, alpha: number): string {
  return `rgba(${hexToRgb(hex)}, ${alpha})`;
}

function buildParticles(chars: string[]): ThemeMeta['ambientParticles'] {
  if (chars.length === 0) return [];
  const slots = [
    { leftPct: 8, delaySec: 0, durationSec: 11, sizeClass: 'text-base' },
    { leftPct: 24, delaySec: 2.1, durationSec: 13, sizeClass: 'text-sm' },
    { leftPct: 48, delaySec: 1.0, durationSec: 14, sizeClass: 'text-base' },
    { leftPct: 71, delaySec: 3.2, durationSec: 12, sizeClass: 'text-sm' },
    { leftPct: 89, delaySec: 0.6, durationSec: 10, sizeClass: 'text-lg' },
  ];
  return slots.map((slot, idx) => ({
    ...slot,
    char: chars[idx % chars.length],
  }));
}

function makeTheme(seed: ThemeSeed): ThemeMeta {
  const { bgDeep, bgCard, accent1, accent2, accent3 } = seed;
  const bgModal = bgCard;
  const discBg =
    seed.discBg ??
    `radial-gradient(circle at 35% 30%, ${bgCard} 0%, #09090d 62%, ${bgDeep} 100%)`;

  return {
    id: seed.id,
    category: seed.category,
    name: seed.name,
    emoji: seed.emoji,
    description: seed.description,
    defaultStealText: seed.defaultStealText,
    themeColorHex: bgDeep,
    swatchGradient: `from-[${accent1}] via-[${accent2}] to-[${accent3}]`,
    stealEmojis: seed.stealEmojis,
    stealBadgeClass: `from-[${accent1}] via-[${accent2}] to-[${accent3}]`,
    stealCardStyle: {
      borderColor: accent1,
      background: `linear-gradient(145deg, ${rgba(accent1, 0.96)}, ${rgba(bgCard, 0.97)} 55%, ${rgba(accent2, 0.96)})`,
      boxShadow: `0 0 42px ${rgba(accent1, 0.65)}`,
    },
    palette: {
      bgDeep,
      bgCard,
      bgModal,
      bgGradient: `radial-gradient(circle at 18% 12%, ${rgba(accent1, 0.24)}, transparent 44%), radial-gradient(circle at 84% 88%, ${rgba(accent2, 0.2)}, transparent 44%), linear-gradient(180deg, ${bgDeep} 0%, ${bgCard} 54%, ${bgDeep} 100%)`,
      glow1: rgba(accent1, 0.2),
      glow2: rgba(accent2, 0.18),
      accentPrimary: accent1,
      accentSecondary: accent2,
      accentTertiary: accent3,
      cardSurface: `linear-gradient(180deg, ${rgba(bgCard, 0.96)} 0%, ${rgba(bgDeep, 0.96)} 100%)`,
      cardBorder: rgba(accent1, 0.3),
      revealSurface: `linear-gradient(180deg, ${rgba(bgCard, 0.98)} 0%, ${rgba(bgDeep, 0.98)} 100%)`,
      revealBorder: rgba(accent1, 0.38),
      scrollThumb: rgba(accent1, 0.5),
    },
    vinyl: {
      rimColor: rgba(accent1, 0.85),
      discBg,
      grooveColor: rgba(accent3, 0.18),
      glowColor: rgba(accent1, 0.36),
      labelBg: `linear-gradient(135deg, ${accent1}, ${accent2})`,
      eqColors: [accent1, accent2, accent3, accent1],
    },
    ambientParticles: buildParticles(seed.particles),
  };
}

export const THEMES: Record<AppThemeId, ThemeMeta> = {
  // === Classic & Holidays ===
  neon: makeTheme({
    id: 'neon',
    category: 'classic',
    name: 'Neon Party',
    emoji: '🎵',
    description: 'Klasszikus lila-pink-cián bulihangulat',
    defaultStealText: 'LOPÁS IDŐ!',
    bgDeep: '#0E0A1A',
    bgCard: '#1A1230',
    accent1: '#FF2E93',
    accent2: '#00E5FF',
    accent3: '#FFB800',
    stealEmojis: '🚨⚡🦝',
    particles: [],
  }),
  grinch: makeTheme({
    id: 'grinch',
    category: 'classic',
    name: 'Grinch',
    emoji: '😈',
    description: 'Méregzöld fenyőfény & karácsonyi csínytevés',
    defaultStealText: 'A GRINCH VISZI!',
    bgDeep: '#071F12',
    bgCard: '#0F3620',
    accent1: '#76FF03',
    accent2: '#EF4444',
    accent3: '#22C55E',
    stealEmojis: '💚😈🎄',
    particles: ['❄️', '💚', '🎄', '😈', '❄️'],
  }),
  santa: makeTheme({
    id: 'santa',
    category: 'classic',
    name: 'Télapó',
    emoji: '🎅',
    description: 'Ünnepi mikuláspiros, arany & hóesés',
    defaultStealText: 'HO-HO-HÓ, ENYÉM!',
    bgDeep: '#240710',
    bgCard: '#3D101D',
    accent1: '#EF4444',
    accent2: '#FACC15',
    accent3: '#F8FAFC',
    stealEmojis: '🎅🎁❄️',
    particles: ['❄️', '🎁', '✨', '🎅', '❄️'],
  }),
  halloween: makeTheme({
    id: 'halloween',
    category: 'classic',
    name: 'Halloween',
    emoji: '🎃',
    description: 'Töklámpás-narancs, lila köd & kísértetek',
    defaultStealText: 'CSOKIT VAGY CSÍNYT!',
    bgDeep: '#12081B',
    bgCard: '#261036',
    accent1: '#FF7518',
    accent2: '#A855F7',
    accent3: '#FACC15',
    stealEmojis: '🎃👻🦇',
    particles: ['🎃', '🦇', '👻', '🕸️', '✨'],
  }),
  easter: makeTheme({
    id: 'easter',
    category: 'classic',
    name: 'Húsvét',
    emoji: '🐰',
    description: 'Tavaszi pasztell, nyuszifül & hímes tojás',
    defaultStealText: 'LOCSOLÁS & LOPÁS!',
    bgDeep: '#112224',
    bgCard: '#1B3A3D',
    accent1: '#F472B6',
    accent2: '#FDE047',
    accent3: '#6EE7B7',
    stealEmojis: '🐰🥚🌷',
    particles: ['🥚', '🌷', '🐰', '🌼', '🦋'],
  }),

  // === Movies & Series ===
  zombie: makeTheme({
    id: 'zombie',
    category: 'movies',
    name: 'Zombi',
    emoji: '🧟',
    description: 'Bioveszélyes zöld & posztapokaliptikus köd',
    defaultStealText: 'AGYYYY-LOPÁS!',
    bgDeep: '#0D140C',
    bgCard: '#1D2B1B',
    accent1: '#84CC16',
    accent2: '#DC2626',
    accent3: '#A3E635',
    stealEmojis: '🧟☣️🩸',
    particles: ['☣️', '🧟', '🩸', '🦴', '🌫️'],
  }),
  'harry-potter': makeTheme({
    id: 'harry-potter',
    category: 'movies',
    name: 'Harry Potter',
    emoji: '⚡',
    description: 'Roxfort bordó-arany & varázspálcák',
    defaultStealText: 'EXPELLIARMUS!',
    bgDeep: '#1A0B10',
    bgCard: '#38121B',
    accent1: '#F59E0B',
    accent2: '#DC2626',
    accent3: '#FDE68A',
    stealEmojis: '⚡🦉🪄',
    particles: ['⚡', '✨', '🦉', '🪄', '⭐'],
  }),
  lotr: makeTheme({
    id: 'lotr',
    category: 'movies',
    name: 'Gyűrűk Ura',
    emoji: '💍',
    description: 'Egy Gyűrű tüze & Középfölde aranya',
    defaultStealText: 'DRÁGASZÁGOM!',
    bgDeep: '#140C07',
    bgCard: '#2B180B',
    accent1: '#F59E0B',
    accent2: '#EA580C',
    accent3: '#FEF08A',
    stealEmojis: '💍🔥🌋',
    particles: ['🔥', '💍', '✨', '🗡️', '🌋'],
  }),
  hobbit: makeTheme({
    id: 'hobbit',
    category: 'movies',
    name: 'Hobbit',
    emoji: '🏡',
    description: 'Megyebéli zöld, kerek ajtó & sárkányarany',
    defaultStealText: 'BETÖRŐ MÓD!',
    bgDeep: '#0D1C10',
    bgCard: '#19351E',
    accent1: '#65A30D',
    accent2: '#F59E0B',
    accent3: '#D9F99D',
    stealEmojis: '🏡🪙🐉',
    particles: ['🍃', '🪙', '✨', '🐉', '🍀'],
  }),
  'star-wars': makeTheme({
    id: 'star-wars',
    category: 'movies',
    name: 'Star Wars',
    emoji: '🌌',
    description: 'Fénykard-kékség, Sith vörös & űr-csillagok',
    defaultStealText: 'AZ ERŐ VELEM VAN!',
    bgDeep: '#060811',
    bgCard: '#11182C',
    accent1: '#38BDF8',
    accent2: '#EF4444',
    accent3: '#FACC15',
    stealEmojis: '⚔️🌌✨',
    particles: ['⭐', '✨', '🚀', '⚡', '🌌'],
  }),
  dune: makeTheme({
    id: 'dune',
    category: 'movies',
    name: 'Dűne',
    emoji: '🏜️',
    description: 'Arrakis homokaranya & mély fűszer-kék',
    defaultStealText: 'A FŰSZER FOLYJON!',
    bgDeep: '#1A1108',
    bgCard: '#38220D',
    accent1: '#F59E0B',
    accent2: '#0EA5E9',
    accent3: '#FCD34D',
    stealEmojis: '🏜️💙🐛',
    particles: ['✨', '🏜️', '💨', '💎', '☀️'],
  }),
  'hunger-games': makeTheme({
    id: 'hunger-games',
    category: 'movies',
    name: 'Éhezők Viadala',
    emoji: '🔥',
    description: 'Fecsegőposzáta aranya & lángoló aréna',
    defaultStealText: 'SZERENCSE VELETEK!',
    bgDeep: '#140B07',
    bgCard: '#2E160D',
    accent1: '#F97316',
    accent2: '#FACC15',
    accent3: '#FB7185',
    stealEmojis: '🔥🏹🕊️',
    particles: ['🔥', '✨', '🏹', '🕊️', '🔥'],
  }),
  barbie: makeTheme({
    id: 'barbie',
    category: 'movies',
    name: 'Barbie',
    emoji: '💖',
    description: 'Rágógumi-rózsaszín, csillám & glamúr',
    defaultStealText: 'HI BARBIE, LOPOK!',
    bgDeep: '#2A071E',
    bgCard: '#4F0E37',
    accent1: '#FF3EA5',
    accent2: '#F9A8D4',
    accent3: '#38BDF8',
    stealEmojis: '💖👑✨',
    particles: ['💖', '✨', '💎', '👠', '🎀'],
  }),
  'die-hard': makeTheme({
    id: 'die-hard',
    category: 'movies',
    name: 'Die Hard',
    emoji: '💥',
    description: 'Nakatomi Plaza, acél & karácsonyi akció',
    defaultStealText: 'YIPPEE-KI-YAY!',
    bgDeep: '#140E0C',
    bgCard: '#291B17',
    accent1: '#F97316',
    accent2: '#EF4444',
    accent3: '#94A3B8',
    stealEmojis: '💥🔫🏢',
    particles: ['💥', '🔥', '❄️', '⚡', '✨'],
  }),
  'james-bond': makeTheme({
    id: 'james-bond',
    category: 'movies',
    name: 'James Bond',
    emoji: '🕶️',
    description: '007 elegáns fekete-arany & szmoking',
    defaultStealText: 'FELRÁZVA, NEM KEVERVE!',
    bgDeep: '#09090B',
    bgCard: '#1C1B1E',
    accent1: '#EAB308',
    accent2: '#DC2626',
    accent3: '#E5E7EB',
    stealEmojis: '🕶️🍸🎯',
    particles: ['✨', '🍸', '🎯', '💎', '🕶️'],
  }),

  // === Games & RPG ===
  'tomb-raider': makeTheme({
    id: 'tomb-raider',
    category: 'games',
    name: 'Tomb Raider',
    emoji: '🏺',
    description: 'Ősi romok, arany ereklyék & kaland',
    defaultStealText: 'EREKLYE RABLÁS!',
    bgDeep: '#0E1716',
    bgCard: '#1B2D2B',
    accent1: '#14B8A6',
    accent2: '#F59E0B',
    accent3: '#D97706',
    stealEmojis: '🏺🏹🧭',
    particles: ['✨', '🧭', '🏺', '💎', '🔥'],
  }),
  warcraft: makeTheme({
    id: 'warcraft',
    category: 'games',
    name: 'Warcraft',
    emoji: '⚔️',
    description: 'Azeroth hősei, Horda & Szövetség',
    defaultStealText: 'LOK\'TAR OGAR!',
    bgDeep: '#100C18',
    bgCard: '#231730',
    accent1: '#F59E0B',
    accent2: '#DC2626',
    accent3: '#3B82F6',
    stealEmojis: '⚔️🛡️🔥',
    particles: ['⚔️', '🔥', '🛡️', '✨', '⚡'],
  }),
  dnd: makeTheme({
    id: 'dnd',
    category: 'games',
    name: 'D&D',
    emoji: '🎲',
    description: 'Húszoldalú kocka, sárkányok & kazamaták',
    defaultStealText: 'KRITIKUS LOPÁS! (NAT 20)',
    bgDeep: '#1A080A',
    bgCard: '#361116',
    accent1: '#EF4444',
    accent2: '#F59E0B',
    accent3: '#FDE68A',
    stealEmojis: '🎲🐉⚔️',
    particles: ['🎲', '🐉', '🔥', '⚔️', '✨'],
  }),
  magus: makeTheme({
    id: 'magus',
    category: 'games',
    name: 'M.A.G.U.S.',
    emoji: '🔮',
    description: 'Ynev legendái, rúnák & sötét pergamen',
    defaultStealText: 'MANAPONT RABLÁS!',
    bgDeep: '#160E09',
    bgCard: '#2E1C11',
    accent1: '#D97706',
    accent2: '#A855F7',
    accent3: '#FDE68A',
    stealEmojis: '🔮🗡️📜',
    particles: ['✨', '🔮', '📜', '🔥', '⭐'],
  }),
  bg3: makeTheme({
    id: 'bg3',
    category: 'games',
    name: "Baldur's Gate 3",
    emoji: '🐙',
    description: 'Illithid lila, pokoli tűz & dobás-varázs',
    defaultStealText: 'D20: SIKERES LOPÁS!',
    bgDeep: '#120819',
    bgCard: '#261136',
    accent1: '#C084FC',
    accent2: '#F97316',
    accent3: '#FACC15',
    stealEmojis: '🐙🎲🔥',
    particles: ['🎲', '🔥', '✨', '💜', '⚔️'],
  }),
  dos2: makeTheme({
    id: 'dos2',
    category: 'games',
    name: 'Divinity: Original Sin 2',
    emoji: '👑',
    description: 'Forrás-energia, arany rúnák & Rivellon',
    defaultStealText: 'FORRÁS ELRABLÁSA!',
    bgDeep: '#0B141A',
    bgCard: '#152A36',
    accent1: '#38BDF8',
    accent2: '#FACC15',
    accent3: '#A855F7',
    stealEmojis: '👑⚡✨',
    particles: ['✨', '⚡', '👑', '💎', '🔥'],
  }),
  gta6: makeTheme({
    id: 'gta6',
    category: 'games',
    name: 'GTA VI',
    emoji: '🌴',
    description: 'Vice City neon-naplemente & pálmafák',
    defaultStealText: 'GRAND THEFT CARD!',
    bgDeep: '#1B0B24',
    bgCard: '#38123D',
    accent1: '#FF4FD8',
    accent2: '#FF9E2C',
    accent3: '#22D3EE',
    stealEmojis: '🌴🚗🚨',
    particles: ['🌴', '✨', '💎', '🌅', '⭐'],
  }),
  gw2: makeTheme({
    id: 'gw2',
    category: 'games',
    name: 'Guild Wars 2',
    emoji: '🐉',
    description: 'Tyria vörös ecsetsárkánya & arany csata',
    defaultStealText: 'CÉH-RAJD: LOPÁS!',
    bgDeep: '#1A0808',
    bgCard: '#361111',
    accent1: '#EF4444',
    accent2: '#F8FAFC',
    accent3: '#F59E0B',
    stealEmojis: '🐉⚔️🛡️',
    particles: ['🔥', '⚔️', '✨', '🐉', '⭐'],
  }),
  cyberpunk: makeTheme({
    id: 'cyberpunk',
    category: 'games',
    name: 'Cyberpunk 2077',
    emoji: '🤖',
    description: 'Night City sárga-cián & króm-glitch',
    defaultStealText: 'NETRUNNER HACK!',
    bgDeep: '#0A0D12',
    bgCard: '#181E29',
    accent1: '#FCEE09',
    accent2: '#00F0FF',
    accent3: '#FF003C',
    stealEmojis: '🤖⚡💾',
    particles: ['⚡', '💾', '✨', '🔥', '🔹'],
  }),
  witcher3: makeTheme({
    id: 'witcher3',
    category: 'games',
    name: 'Witcher 3',
    emoji: '🐺',
    description: 'Fehér Farkas, acél-ezüst & Gwent',
    defaultStealText: 'VAJÁK SZERZŐDÉS!',
    bgDeep: '#0E1014',
    bgCard: '#1E232B',
    accent1: '#EAB308',
    accent2: '#38BDF8',
    accent3: '#DC2626',
    stealEmojis: '🐺⚔️🧪',
    particles: ['🐺', '❄️', '✨', '🔥', '⚔️'],
  }),

  // === Marvel Cinematic Universe Folder ===
  mcu: makeTheme({
    id: 'mcu',
    category: 'marvel',
    name: 'Bosszúállók',
    emoji: '🦸',
    description: 'MCU Bosszúállók — egyesüljetek!',
    defaultStealText: 'BOSSZÚÁLLÓK, LOPÁS!',
    bgDeep: '#100A1C',
    bgCard: '#23143D',
    accent1: '#EF4444',
    accent2: '#3B82F6',
    accent3: '#FACC15',
    stealEmojis: '🦸⚡🛡️',
    particles: ['⚡', '✨', '🛡️', '💥', '⭐'],
  }),
  'mcu-ironman': makeTheme({
    id: 'mcu-ironman',
    category: 'marvel',
    name: 'Vasember',
    emoji: '🤖',
    description: 'Piros-arany páncél & Arc-reaktor fény',
    defaultStealText: 'JARVIS, LOPD EL!',
    bgDeep: '#1F0707',
    bgCard: '#421010',
    accent1: '#FACC15',
    accent2: '#EF4444',
    accent3: '#38BDF8',
    stealEmojis: '💥🤖⚡',
    particles: ['⚡', '🔥', '✨', '💎', '💥'],
  }),
  'mcu-spiderman': makeTheme({
    id: 'mcu-spiderman',
    category: 'marvel',
    name: 'Pókember',
    emoji: '🕷️',
    description: 'Pókháló-piros & kék akrobata hangulat',
    defaultStealText: 'HÁLÓBA AKADT!',
    bgDeep: '#1E080F',
    bgCard: '#3B1020',
    accent1: '#EF4444',
    accent2: '#3B82F6',
    accent3: '#F8FAFC',
    stealEmojis: '🕷️🕸️💥',
    particles: ['🕸️', '🕷️', '💥', '✨', '⭐'],
  }),
  'mcu-thor': makeTheme({
    id: 'mcu-thor',
    category: 'marvel',
    name: 'Thor',
    emoji: '🔨',
    description: 'Asgard viharfénye, villámok & Mjölnir',
    defaultStealText: 'ASGARD NEVÉBEN!',
    bgDeep: '#07121F',
    bgCard: '#122640',
    accent1: '#38BDF8',
    accent2: '#FACC15',
    accent3: '#EF4444',
    stealEmojis: '⚡🔨🌩️',
    particles: ['⚡', '🌩️', '✨', '❄️', '⭐'],
  }),
  'mcu-captain': makeTheme({
    id: 'mcu-captain',
    category: 'marvel',
    name: 'Amerika Kapitány',
    emoji: '🛡️',
    description: 'Vibránium pajzs: kék, piros & ezüst',
    defaultStealText: 'EGÉSZ NAP BÍRNÁM!',
    bgDeep: '#081226',
    bgCard: '#12264F',
    accent1: '#EF4444',
    accent2: '#3B82F6',
    accent3: '#F8FAFC',
    stealEmojis: '🛡️⭐💥',
    particles: ['⭐', '🛡️', '✨', '💥', '🔹'],
  }),
  'mcu-deadpool': makeTheme({
    id: 'mcu-deadpool',
    category: 'marvel',
    name: 'Deadpool',
    emoji: '🗡️',
    description: 'Maximális káosz, piros-fekete & humor',
    defaultStealText: 'MAXIMÁLIS LOPÁS!',
    bgDeep: '#1A0608',
    bgCard: '#380C12',
    accent1: '#EF4444',
    accent2: '#F43F5E',
    accent3: '#F8FAFC',
    stealEmojis: '🗡️🌮💥',
    particles: ['🌮', '💥', '❤️', '🗡️', '✨'],
  }),
  'mcu-hulk': makeTheme({
    id: 'mcu-hulk',
    category: 'marvel',
    name: 'Hulk',
    emoji: '💪',
    description: 'Gamma-zöld erő & lila tombolás',
    defaultStealText: 'HULK LOP!',
    bgDeep: '#0A1C0A',
    bgCard: '#163B18',
    accent1: '#4ADE80',
    accent2: '#A855F7',
    accent3: '#BEF264',
    stealEmojis: '💪💚💥',
    particles: ['💥', '💚', '⚡', '🟣', '✨'],
  }),

  // === DC Universe Folder ===
  dc: makeTheme({
    id: 'dc',
    category: 'dc',
    name: 'Igazság Ligája',
    emoji: '🌟',
    description: 'DC Universe — éjszakai acélkék & arany',
    defaultStealText: 'IGAZSÁG LOPÁSA!',
    bgDeep: '#08111F',
    bgCard: '#122442',
    accent1: '#38BDF8',
    accent2: '#FACC15',
    accent3: '#F8FAFC',
    stealEmojis: '🌟⚡🦇',
    particles: ['⚡', '⭐', '✨', '🛡️', '🔹'],
  }),
  'dc-batman': makeTheme({
    id: 'dc-batman',
    category: 'dc',
    name: 'Batman',
    emoji: '🦇',
    description: 'Gotham éjfekete árnyéka & arany jelvény',
    defaultStealText: 'GOTHAMI RAJTAÜTÉS!',
    bgDeep: '#08090C',
    bgCard: '#171A21',
    accent1: '#FACC15',
    accent2: '#94A3B8',
    accent3: '#38BDF8',
    stealEmojis: '🦇🌙⚡',
    particles: ['🦇', '🌙', '✨', '⚡', '⭐'],
  }),
  'dc-superman': makeTheme({
    id: 'dc-superman',
    category: 'dc',
    name: 'Superman',
    emoji: '🦸‍♂️',
    description: 'Kryptoni kék, acélpiros & remény-arany',
    defaultStealText: 'ACÉLEMBERTEMPÓ!',
    bgDeep: '#08142B',
    bgCard: '#122B59',
    accent1: '#EF4444',
    accent2: '#FACC15',
    accent3: '#38BDF8',
    stealEmojis: '💥🦸‍♂️⭐',
    particles: ['⭐', '💥', '✨', '⚡', '🔹'],
  }),
  'dc-wonderwoman': makeTheme({
    id: 'dc-wonderwoman',
    category: 'dc',
    name: 'Wonder Woman',
    emoji: '👑',
    description: 'Themyscira aranya, királykék & igazság',
    defaultStealText: 'IGAZSÁG LASSZÓJA!',
    bgDeep: '#1E0910',
    bgCard: '#3E1220',
    accent1: '#FACC15',
    accent2: '#EF4444',
    accent3: '#3B82F6',
    stealEmojis: '👑⭐⚔️',
    particles: ['⭐', '✨', '👑', '⚡', '🔥'],
  }),
  'dc-flash': makeTheme({
    id: 'dc-flash',
    category: 'dc',
    name: 'Flash',
    emoji: '⚡',
    description: 'Villámgyors vörös & Speed Force arany',
    defaultStealText: 'VILLÁMLOPÁS!',
    bgDeep: '#210606',
    bgCard: '#450D0D',
    accent1: '#FACC15',
    accent2: '#EF4444',
    accent3: '#FDE047',
    stealEmojis: '⚡🔥💨',
    particles: ['⚡', '🔥', '💨', '✨', '⭐'],
  }),
  'dc-joker': makeTheme({
    id: 'dc-joker',
    category: 'dc',
    name: 'Joker',
    emoji: '🃏',
    description: 'Lila öltöny, savzöld haj & őrült mosoly',
    defaultStealText: 'WHY SO SERIOUS?!',
    bgDeep: '#140821',
    bgCard: '#2B1145',
    accent1: '#4ADE80',
    accent2: '#A855F7',
    accent3: '#EF4444',
    stealEmojis: '🃏🤡💚',
    particles: ['🃏', '💚', '💜', '✨', '😄'],
  }),
  'dc-aquaman': makeTheme({
    id: 'dc-aquaman',
    category: 'dc',
    name: 'Aquaman',
    emoji: '🔱',
    description: 'Atlantisz türkiz hullámai & arany szigony',
    defaultStealText: 'ATLANTISZ LECSAP!',
    bgDeep: '#041A1C',
    bgCard: '#0A3538',
    accent1: '#14B8A6',
    accent2: '#FACC15',
    accent3: '#38BDF8',
    stealEmojis: '🔱🌊🐠',
    particles: ['🌊', '🔱', '✨', '💧', '🐠'],
  }),
};

export const ALL_THEME_IDS = Object.keys(THEMES) as AppThemeId[];

export function getThemesByCategory(category: ThemeCategoryId): ThemeMeta[] {
  return ALL_THEME_IDS.map((id) => THEMES[id]).filter(
    (meta) => meta.category === category
  );
}

export function normalizeThemeId(value?: string | null): AppThemeId {
  if (value && Object.prototype.hasOwnProperty.call(THEMES, value)) {
    return value as AppThemeId;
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

const PRESET_STEAL_TEXT_SET = new Set<string>([
  DEFAULT_STEAL_BANNER_TEXT.toUpperCase(),
  ...STEAL_TEXT_PRESETS.map((t) => t.toUpperCase()),
  ...ALL_THEME_IDS.map((id) => THEMES[id].defaultStealText.toUpperCase()),
]);

export function isPresetStealText(text?: string | null): boolean {
  const trimmed = text?.trim().toUpperCase() ?? '';
  if (!trimmed) return true;
  return PRESET_STEAL_TEXT_SET.has(trimmed);
}

export function resolveStealBannerTextForClient(opts: {
  hostStealText?: string | null;
  hostTheme?: AppThemeId;
  localTheme: AppThemeId;
  isGuestInRoom: boolean;
  allowGuestCustomTheme?: boolean;
  allowGuestThemeStealText?: boolean;
}): string {
  if (
    opts.isGuestInRoom &&
    opts.allowGuestCustomTheme &&
    opts.allowGuestThemeStealText
  ) {
    return getThemeMeta(opts.localTheme).defaultStealText;
  }
  const hostTrimmed = opts.hostStealText?.trim();
  if (hostTrimmed && hostTrimmed.length > 0) {
    return hostTrimmed;
  }
  if (opts.hostTheme) {
    return getThemeMeta(opts.hostTheme).defaultStealText;
  }
  return DEFAULT_STEAL_BANNER_TEXT;
}

export function applyThemeToDocument(themeId: AppThemeId): void {
  if (typeof document === 'undefined') return;
  const meta = getThemeMeta(themeId);
  const root = document.documentElement;
  root.dataset.theme = meta.id;

  const p = meta.palette;
  root.style.setProperty('--bg-deep', p.bgDeep);
  root.style.setProperty('--bg-card', p.bgCard);
  root.style.setProperty('--bg-modal', p.bgModal);
  root.style.setProperty('--theme-bg-gradient', p.bgGradient);
  root.style.setProperty('--theme-accent-1', p.accentPrimary);
  root.style.setProperty('--theme-accent-2', p.accentSecondary);
  root.style.setProperty('--theme-accent-3', p.accentTertiary);
  root.style.setProperty('--accent-pink', p.accentPrimary);
  root.style.setProperty('--accent-cyan', p.accentSecondary);
  root.style.setProperty('--accent-gold', p.accentTertiary);
  root.style.setProperty('--card-surface', p.cardSurface);
  root.style.setProperty('--card-border', p.cardBorder);
  root.style.setProperty('--reveal-surface', p.revealSurface);
  root.style.setProperty('--reveal-border', p.revealBorder);
  root.style.setProperty('--scroll-thumb', p.scrollThumb);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', meta.themeColorHex);
  }
}
