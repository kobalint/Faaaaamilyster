import { useEffect, useState } from 'react';
import type { AppThemeId } from '../types/game';
import { getThemeMeta } from '../theme/themes';

/**
 * Themes that currently have high-detail 512x512 WebP picture-disc illustrations
 * under `public/vinyl/<themeId>.webp`. Remaining themes fall back cleanly to
 * their crisp scalable inline SVG without triggering 404 requests.
 */
export const VINYL_WEBP_THEME_IDS: ReadonlySet<AppThemeId> = new Set<AppThemeId>([
  'neon',
  'santa',
  'halloween',
  'easter',
  'zombie',
  'star-wars',
  'dune',
  'hunger-games',
  'barbie',
  'die-hard',
  'james-bond',
  'tomb-raider',
  'warcraft',
  'dnd',
  'magus',
  'bg3',
  'dos2',
  'gta6',
  'gw2',
  'cyberpunk',
  'witcher3',
]);

export function hasVinylWebpArt(themeId: AppThemeId): boolean {
  return VINYL_WEBP_THEME_IDS.has(themeId);
}

export function getVinylArtSrc(themeId: AppThemeId): string {
  return `${import.meta.env.BASE_URL}vinyl/${themeId}.webp`;
}

interface VinylSkinArtProps {
  themeId: AppThemeId;
  className?: string;
  loading?: 'eager' | 'lazy';
}

/**
 * High-detail picture-disc artwork spinning on the vinyl record (with scalable
 * inline SVG fallback for themes still awaiting illustrated WebP art or offline
 * edge cases).
 */
export function VinylSkinArt({
  themeId,
  className,
  loading = 'eager',
}: VinylSkinArtProps) {
  const theme = getThemeMeta(themeId);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [theme.id]);

  if (hasVinylWebpArt(theme.id) && !imgError) {
    return (
      <img
        key={theme.id}
        src={getVinylArtSrc(theme.id)}
        alt={`${theme.name} lemez`}
        loading={loading}
        decoding="async"
        draggable={false}
        onError={() => setImgError(true)}
        className={`h-full w-full select-none rounded-full object-cover ${className ?? ''}`}
      />
    );
  }

  return <FallbackVinylSvg themeId={theme.id} />;
}

function FallbackVinylSvg({ themeId }: { themeId: AppThemeId }) {
  const theme = getThemeMeta(themeId);

  switch (theme.id) {
    case 'grinch':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Grinch lemez">
          <circle cx="40" cy="40" r="38" fill="#14532D" stroke="#76FF03" strokeWidth="3" />
          {/* Grinch fluffy face */}
          <path d="M18 46 Q18 22 40 20 Q62 22 62 46 Q60 66 40 66 Q20 66 18 46Z" fill="#76FF03" />
          {/* Santa hat */}
          <path d="M19 30 Q36 6 58 22 L62 32 L18 32Z" fill="#DC2626" />
          <rect x="16" y="27" width="46" height="8" rx="4" fill="#F8FAFC" />
          <circle cx="62" cy="24" r="5" fill="#F8FAFC" />
          {/* Mischievous yellow eyes & brows */}
          <path d="M25 38 L37 43" stroke="#14532D" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M55 38 L43 43" stroke="#14532D" strokeWidth="3.5" strokeLinecap="round" />
          <ellipse cx="32" cy="45" rx="4.2" ry="3.2" fill="#FEF08A" stroke="#14532D" strokeWidth="1.5" />
          <ellipse cx="48" cy="45" rx="4.2" ry="3.2" fill="#FEF08A" stroke="#14532D" strokeWidth="1.5" />
          <circle cx="33" cy="45" r="1.4" fill="#DC2626" />
          <circle cx="47" cy="45" r="1.4" fill="#DC2626" />
          {/* Huge cheeky smirk */}
          <path d="M26 53 Q40 64 56 50" fill="none" stroke="#14532D" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );

    case 'santa':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Télapó lemez">
          <circle cx="40" cy="40" r="38" fill="#7F1D1D" stroke="#FACC15" strokeWidth="3" />
          {/* Beard */}
          <path d="M18 42 Q18 68 40 69 Q62 68 62 42Z" fill="#F8FAFC" />
          {/* Face */}
          <circle cx="40" cy="39" r="16" fill="#FDE68A" />
          {/* Hat */}
          <path d="M18 32 Q38 4 62 24 L59 34 L20 34Z" fill="#DC2626" />
          <rect x="17" y="28" width="46" height="8" rx="4" fill="#F8FAFC" />
          <circle cx="62" cy="24" r="5" fill="#F8FAFC" />
          {/* Eyes, red nose, mustache */}
          <circle cx="34" cy="39" r="2.2" fill="#1F2937" />
          <circle cx="46" cy="39" r="2.2" fill="#1F2937" />
          <circle cx="40" cy="44" r="3.8" fill="#EF4444" />
          <path d="M25 49 Q34 45 40 50 Q46 45 55 49 Q49 55 40 52 Q31 55 25 49Z" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
        </svg>
      );

    case 'halloween':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Halloween lemez">
          <circle cx="40" cy="40" r="38" fill="#261036" stroke="#FF7518" strokeWidth="3" />
          <rect x="37" y="12" width="6" height="10" rx="2" fill="#22C55E" />
          <ellipse cx="40" cy="44" rx="24" ry="20" fill="#FF7518" />
          <ellipse cx="40" cy="44" rx="14" ry="20" fill="none" stroke="#C2410C" strokeWidth="2" />
          <polygon points="27,39 36,39 31,31" fill="#FEF08A" />
          <polygon points="44,39 53,39 49,31" fill="#FEF08A" />
          <polygon points="38,45 42,45 40,41" fill="#FEF08A" />
          <path d="M25 51 L31 56 L36 52 L40 56 L44 52 L49 56 L55 51 L51 59 L29 59Z" fill="#FEF08A" />
        </svg>
      );

    case 'easter':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Húsvét lemez">
          <circle cx="40" cy="40" r="38" fill="#1B3A3D" stroke="#F472B6" strokeWidth="3" />
          <ellipse cx="30" cy="24" rx="6" ry="15" transform="rotate(-10 30 24)" fill="#F8FAFC" />
          <ellipse cx="30" cy="24" rx="3" ry="10" transform="rotate(-10 30 24)" fill="#F472B6" />
          <ellipse cx="50" cy="24" rx="6" ry="15" transform="rotate(10 50 24)" fill="#F8FAFC" />
          <ellipse cx="50" cy="24" rx="3" ry="10" transform="rotate(10 50 24)" fill="#F472B6" />
          <circle cx="40" cy="48" r="18" fill="#F8FAFC" />
          <circle cx="34" cy="45" r="2.5" fill="#1E293B" />
          <circle cx="46" cy="45" r="2.5" fill="#1E293B" />
          <polygon points="37,51 43,51 40,54" fill="#F472B6" />
          <path d="M35 56 Q40 60 45 56" fill="none" stroke="#1E293B" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'zombie':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Zombi lemez">
          <circle cx="40" cy="40" r="38" fill="#1D2B1B" stroke="#84CC16" strokeWidth="3" />
          <circle cx="40" cy="42" r="22" fill="#65A30D" />
          <circle cx="31" cy="38" r="6" fill="#FEF08A" stroke="#14532D" strokeWidth="2" />
          <circle cx="31" cy="38" r="2" fill="#DC2626" />
          <circle cx="49" cy="39" r="4.5" fill="#FEF08A" stroke="#14532D" strokeWidth="2" />
          <circle cx="49" cy="39" r="1.8" fill="#1F2937" />
          <path d="M27 52 Q40 48 53 54" fill="none" stroke="#14532D" strokeWidth="4" />
          <path d="M33 50 L33 55 M40 49 L40 54 M47 50 L47 55" stroke="#F8FAFC" strokeWidth="2.5" />
          <path d="M26 24 L35 28 M31 21 L32 30" stroke="#DC2626" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );

    case 'harry-potter':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Harry Potter lemez">
          <circle cx="40" cy="40" r="38" fill="#450A0A" stroke="#F59E0B" strokeWidth="3" />
          <polygon points="43,14 34,30 41,30 37,42 48,26 41,26" fill="#FACC15" />
          <circle cx="28" cy="48" r="10" fill="none" stroke="#FDE68A" strokeWidth="3.5" />
          <circle cx="52" cy="48" r="10" fill="none" stroke="#FDE68A" strokeWidth="3.5" />
          <line x1="38" y1="48" x2="42" y2="48" stroke="#FDE68A" strokeWidth="3.5" />
          <circle cx="28" cy="48" r="3" fill="#22C55E" />
          <circle cx="52" cy="48" r="3" fill="#22C55E" />
        </svg>
      );

    case 'lotr':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Gyűrűk Ura lemez">
          <circle cx="40" cy="40" r="38" fill="#1C0E05" stroke="#F59E0B" strokeWidth="3" />
          <circle cx="40" cy="40" r="24" fill="none" stroke="#F59E0B" strokeWidth="10" />
          <circle cx="40" cy="40" r="24" fill="none" stroke="#FEF08A" strokeWidth="2" strokeDasharray="5 4" />
          <ellipse cx="40" cy="40" rx="14" ry="8" fill="#EA580C" />
          <ellipse cx="40" cy="40" rx="3" ry="7" fill="#0A0A0A" />
        </svg>
      );

    case 'hobbit':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Hobbit lemez">
          <circle cx="40" cy="40" r="38" fill="#19351E" stroke="#F59E0B" strokeWidth="3" />
          <circle cx="40" cy="40" r="24" fill="#15803D" stroke="#92400E" strokeWidth="5" />
          <line x1="26" y1="24" x2="26" y2="56" stroke="#14532D" strokeWidth="2" />
          <line x1="40" y1="18" x2="40" y2="62" stroke="#14532D" strokeWidth="2" />
          <line x1="54" y1="24" x2="54" y2="56" stroke="#14532D" strokeWidth="2" />
          <circle cx="40" cy="40" r="5" fill="#FACC15" stroke="#92400E" strokeWidth="1.5" />
        </svg>
      );

    case 'star-wars':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Star Wars lemez">
          <circle cx="40" cy="40" r="38" fill="#090D16" stroke="#38BDF8" strokeWidth="3" />
          <circle cx="40" cy="40" r="26" fill="#64748B" />
          <line x1="14" y1="40" x2="66" y2="40" stroke="#0F172A" strokeWidth="3" />
          <circle cx="31" cy="28" r="8" fill="#334155" stroke="#0F172A" strokeWidth="2" />
          <line x1="14" y1="62" x2="66" y2="18" stroke="#38BDF8" strokeWidth="3.5" strokeLinecap="round" opacity="0.85" />
          <line x1="14" y1="18" x2="66" y2="62" stroke="#EF4444" strokeWidth="3.5" strokeLinecap="round" opacity="0.85" />
        </svg>
      );

    case 'dune':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Dűne lemez">
          <circle cx="40" cy="40" r="38" fill="#38220D" stroke="#F59E0B" strokeWidth="3" />
          <circle cx="40" cy="28" r="14" fill="#FDE047" />
          <path d="M4 52 Q24 36 44 50 Q62 40 76 52 L76 76 L4 76Z" fill="#D97706" />
          <circle cx="40" cy="42" r="10" fill="none" stroke="#0EA5E9" strokeWidth="3" opacity="0.9" />
          <circle cx="40" cy="42" r="4" fill="#0EA5E9" />
        </svg>
      );

    case 'hunger-games':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Éhezők Viadala lemez">
          <circle cx="40" cy="40" r="38" fill="#2E160D" stroke="#FACC15" strokeWidth="3" />
          <circle cx="40" cy="40" r="24" fill="none" stroke="#FACC15" strokeWidth="4" />
          <path d="M24 52 Q36 28 56 26 Q48 40 54 48 Q40 44 30 56Z" fill="#F97316" />
          <line x1="18" y1="54" x2="60" y2="24" stroke="#FDE047" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'barbie':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Barbie lemez">
          <circle cx="40" cy="40" r="38" fill="#EC4899" stroke="#FBCFE8" strokeWidth="3" />
          <path d="M40 60 C16 44 16 24 29 24 C35 24 39 28 40 31 C41 28 45 24 51 24 C64 24 64 44 40 60Z" fill="#FFF" />
          <text x="40" y="47" textAnchor="middle" fill="#DB2777" fontSize="22" fontWeight="900" fontStyle="italic">B</text>
        </svg>
      );

    case 'die-hard':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Die Hard lemez">
          <circle cx="40" cy="40" r="38" fill="#1F2937" stroke="#F97316" strokeWidth="3" />
          <rect x="28" y="18" width="24" height="46" rx="2" fill="#475569" stroke="#94A3B8" strokeWidth="2" />
          <circle cx="40" cy="36" r="13" fill="#F97316" />
          <circle cx="40" cy="36" r="7" fill="#FEF08A" />
          <path d="M22 54 L58 54" stroke="#EF4444" strokeWidth="3" />
        </svg>
      );

    case 'james-bond':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="James Bond lemez">
          <circle cx="40" cy="40" r="38" fill="#09090B" stroke="#EAB308" strokeWidth="3" />
          <circle cx="40" cy="40" r="24" fill="#F8FAFC" />
          <circle cx="40" cy="40" r="24" fill="none" stroke="#18181B" strokeWidth="6" strokeDasharray="10 6" />
          <text x="40" y="46" textAnchor="middle" fill="#09090B" fontSize="18" fontWeight="900">007</text>
        </svg>
      );

    case 'tomb-raider':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Tomb Raider lemez">
          <circle cx="40" cy="40" r="38" fill="#1B2D2B" stroke="#14B8A6" strokeWidth="3" />
          <polygon points="40,14 62,56 18,56" fill="none" stroke="#F59E0B" strokeWidth="4" />
          <polygon points="40,26 52,50 28,50" fill="#14B8A6" />
          <circle cx="40" cy="42" r="5" fill="#FEF08A" />
        </svg>
      );

    case 'warcraft':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Warcraft lemez">
          <circle cx="40" cy="40" r="38" fill="#1E293B" stroke="#F59E0B" strokeWidth="3" />
          <path d="M40 16 L60 28 L56 54 L40 66 L24 54 L20 28Z" fill="#DC2626" stroke="#F59E0B" strokeWidth="3" />
          <text x="40" y="48" textAnchor="middle" fill="#FEF08A" fontSize="22" fontWeight="900">W</text>
        </svg>
      );

    case 'dnd':
    case 'bg3': {
      const bg = theme.id === 'bg3' ? '#261136' : '#450A0A';
      const fill = theme.id === 'bg3' ? '#9333EA' : '#DC2626';
      const stroke = theme.id === 'bg3' ? '#FACC15' : '#FDE68A';
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label={`${theme.name} lemez`}>
          <circle cx="40" cy="40" r="38" fill={bg} stroke={stroke} strokeWidth="3" />
          <polygon points="40,12 64,26 64,54 40,68 16,54 16,26" fill={fill} stroke={stroke} strokeWidth="2.5" />
          <polygon points="40,12 56,50 24,50" fill="none" stroke={stroke} strokeWidth="1.6" opacity="0.7" />
          <text x="40" y="46" textAnchor="middle" fill="#FFFFFF" fontSize="16" fontWeight="900">20</text>
        </svg>
      );
    }

    case 'magus':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="MAGUS lemez">
          <circle cx="40" cy="40" r="38" fill="#2E1C11" stroke="#D97706" strokeWidth="3" />
          <circle cx="40" cy="40" r="24" fill="none" stroke="#FDE68A" strokeWidth="2.5" />
          <polygon points="40,15 47,34 65,34 50,46 56,64 40,52 24,64 30,46 15,34 33,34" fill="none" stroke="#D97706" strokeWidth="2.8" />
          <circle cx="40" cy="40" r="5" fill="#A855F7" />
        </svg>
      );

    case 'dos2':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Divinity: Original Sin 2 lemez">
          <circle cx="40" cy="40" r="38" fill="#152A36" stroke="#38BDF8" strokeWidth="3" />
          <polygon points="18,52 22,28 33,40 40,20 47,40 58,28 62,52" fill="#FACC15" stroke="#92400E" strokeWidth="2" />
          <rect x="20" y="52" width="40" height="8" rx="3" fill="#38BDF8" />
        </svg>
      );

    case 'gta6':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="GTA VI lemez">
          <circle cx="40" cy="40" r="38" fill="#2D0C38" stroke="#FF4FD8" strokeWidth="3" />
          <circle cx="40" cy="36" r="20" fill="#FF9E2C" />
          <line x1="20" y1="38" x2="60" y2="38" stroke="#2D0C38" strokeWidth="3" />
          <line x1="22" y1="45" x2="58" y2="45" stroke="#2D0C38" strokeWidth="3" />
          <text x="40" y="64" textAnchor="middle" fill="#22D3EE" fontSize="18" fontWeight="900">VI</text>
        </svg>
      );

    case 'gw2':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Guild Wars 2 lemez">
          <circle cx="40" cy="40" r="38" fill="#F8FAFC" stroke="#DC2626" strokeWidth="3" />
          <path d="M22 26 Q42 12 58 28 Q48 36 36 36 Q52 44 58 58 Q36 66 22 52 Q36 48 44 42 Q26 38 22 26Z" fill="#DC2626" />
          <text x="40" y="48" textAnchor="middle" fill="#FFFFFF" fontSize="16" fontWeight="900">2</text>
        </svg>
      );

    case 'cyberpunk':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Cyberpunk 2077 lemez">
          <circle cx="40" cy="40" r="38" fill="#FCEE09" stroke="#00F0FF" strokeWidth="3" />
          <polygon points="22,26 58,26 54,56 40,64 26,56" fill="#0F172A" />
          <rect x="26" y="34" width="28" height="7" fill="#00F0FF" />
          <rect x="30" y="46" width="20" height="4" fill="#FF003C" />
        </svg>
      );

    case 'witcher3':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Witcher 3 lemez">
          <circle cx="40" cy="40" r="38" fill="#1E232B" stroke="#EAB308" strokeWidth="3" />
          <polygon points="20,18 32,30 48,30 60,18 58,48 40,64 22,48" fill="#64748B" stroke="#E2E8F0" strokeWidth="2" />
          <polygon points="28,40 36,42 30,46" fill="#EF4444" />
          <polygon points="52,40 44,42 50,46" fill="#EF4444" />
          <path d="M34 52 L40 57 L46 52" fill="none" stroke="#0F172A" strokeWidth="3" />
        </svg>
      );

    // === Marvel Folder ===
    case 'mcu':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Bosszúállók lemez">
          <circle cx="40" cy="40" r="38" fill="#1E1B4B" stroke="#EF4444" strokeWidth="3" />
          <circle cx="40" cy="40" r="24" fill="none" stroke="#3B82F6" strokeWidth="4" />
          <path d="M40 16 L24 62 H33 L40 40 L47 62 H56 Z" fill="#FACC15" />
          <line x1="28" y1="48" x2="54" y2="48" stroke="#EF4444" strokeWidth="4" />
        </svg>
      );

    case 'mcu-ironman':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Vasember lemez">
          <circle cx="40" cy="40" r="38" fill="#991B1B" stroke="#FACC15" strokeWidth="3" />
          <path d="M22 24 L40 16 L58 24 L54 58 L40 66 L26 58Z" fill="#FACC15" stroke="#7F1D1D" strokeWidth="2" />
          <path d="M22 28 L34 32 L32 46 L24 44Z M58 28 L46 32 L48 46 L56 44Z" fill="#991B1B" />
          <rect x="27" y="38" width="10" height="5" rx="2" fill="#38BDF8" />
          <rect x="43" y="38" width="10" height="5" rx="2" fill="#38BDF8" />
          <rect x="33" y="54" width="14" height="3" rx="1" fill="#7F1D1D" />
        </svg>
      );

    case 'mcu-spiderman':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Pókember lemez">
          <circle cx="40" cy="40" r="38" fill="#DC2626" stroke="#3B82F6" strokeWidth="3" />
          <circle cx="40" cy="40" r="24" fill="none" stroke="#111827" strokeWidth="1.5" opacity="0.55" />
          <line x1="40" y1="6" x2="40" y2="74" stroke="#111827" strokeWidth="1.5" opacity="0.55" />
          <line x1="6" y1="40" x2="74" y2="40" stroke="#111827" strokeWidth="1.5" opacity="0.55" />
          <line x1="16" y1="16" x2="64" y2="64" stroke="#111827" strokeWidth="1.5" opacity="0.55" />
          <line x1="64" y1="16" x2="16" y2="64" stroke="#111827" strokeWidth="1.5" opacity="0.55" />
          <path d="M18 32 Q34 30 37 46 Q20 50 18 32Z" fill="#FFFFFF" stroke="#111827" strokeWidth="3" />
          <path d="M62 32 Q46 30 43 46 Q60 50 62 32Z" fill="#FFFFFF" stroke="#111827" strokeWidth="3" />
        </svg>
      );

    case 'mcu-thor':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Thor lemez">
          <circle cx="40" cy="40" r="38" fill="#122640" stroke="#38BDF8" strokeWidth="3" />
          <rect x="20" y="18" width="40" height="24" rx="4" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="2" />
          <rect x="36" y="42" width="8" height="24" rx="2" fill="#78350F" />
          <polygon points="44,10 34,30 42,30 36,48 50,26 42,26" fill="#FACC15" opacity="0.85" />
        </svg>
      );

    case 'mcu-captain':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Amerika Kapitány lemez">
          <circle cx="40" cy="40" r="38" fill="#DC2626" />
          <circle cx="40" cy="40" r="30" fill="#F8FAFC" />
          <circle cx="40" cy="40" r="22" fill="#DC2626" />
          <circle cx="40" cy="40" r="14" fill="#1D4ED8" />
          <polygon points="40,27 43.5,36 53,36 45.5,42 48.5,51 40,45.5 31.5,51 34.5,42 27,36 36.5,36" fill="#FFFFFF" />
        </svg>
      );

    case 'mcu-deadpool':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Deadpool lemez">
          <circle cx="40" cy="40" r="38" fill="#DC2626" stroke="#111827" strokeWidth="3" />
          <ellipse cx="26" cy="40" rx="11" ry="20" fill="#111827" />
          <ellipse cx="54" cy="40" rx="11" ry="20" fill="#111827" />
          <ellipse cx="27" cy="40" rx="5" ry="3.2" fill="#FFFFFF" transform="rotate(15 27 40)" />
          <ellipse cx="53" cy="40" rx="5" ry="3.2" fill="#FFFFFF" transform="rotate(-15 53 40)" />
        </svg>
      );

    case 'mcu-hulk':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Hulk lemez">
          <circle cx="40" cy="40" r="38" fill="#16A34A" stroke="#A855F7" strokeWidth="3" />
          <path d="M18 28 Q26 12 40 16 Q54 12 62 28 L56 26 L48 22 L40 27 L32 22 L24 26Z" fill="#111827" />
          <path d="M24 38 L37 43 M56 38 L43 43" stroke="#14532D" strokeWidth="4" strokeLinecap="round" />
          <rect x="28" y="42" width="8" height="4" fill="#FFFFFF" />
          <rect x="44" y="42" width="8" height="4" fill="#FFFFFF" />
          <rect x="26" y="53" width="28" height="8" rx="2" fill="#FFFFFF" stroke="#14532D" strokeWidth="2.5" />
          <line x1="33" y1="53" x2="33" y2="61" stroke="#14532D" strokeWidth="1.5" />
          <line x1="40" y1="53" x2="40" y2="61" stroke="#14532D" strokeWidth="1.5" />
          <line x1="47" y1="53" x2="47" y2="61" stroke="#14532D" strokeWidth="1.5" />
        </svg>
      );

    // === DC Folder ===
    case 'dc':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="DC Igazság Ligája lemez">
          <circle cx="40" cy="40" r="38" fill="#0F172A" stroke="#38BDF8" strokeWidth="3" />
          <circle cx="40" cy="40" r="28" fill="none" stroke="#FACC15" strokeWidth="3" />
          <text x="40" y="49" textAnchor="middle" fill="#38BDF8" fontSize="24" fontWeight="900">DC</text>
        </svg>
      );

    case 'dc-batman':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Batman lemez">
          <circle cx="40" cy="40" r="38" fill="#09090B" stroke="#FACC15" strokeWidth="3" />
          <ellipse cx="40" cy="40" rx="28" ry="18" fill="#FACC15" />
          <path d="M16 40 Q24 28 32 34 L36 28 L40 34 L44 28 L48 34 Q56 28 64 40 Q52 40 48 48 Q44 43 40 50 Q36 43 32 48 Q28 40 16 40Z" fill="#09090B" />
        </svg>
      );

    case 'dc-superman':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Superman lemez">
          <circle cx="40" cy="40" r="38" fill="#1D4ED8" stroke="#EF4444" strokeWidth="3" />
          <polygon points="24,22 56,22 64,36 40,62 16,36" fill="#FACC15" stroke="#DC2626" strokeWidth="4" />
          <text x="40" y="47" textAnchor="middle" fill="#DC2626" fontSize="24" fontWeight="900">S</text>
        </svg>
      );

    case 'dc-wonderwoman':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Wonder Woman lemez">
          <circle cx="40" cy="40" r="38" fill="#991B1B" stroke="#FACC15" strokeWidth="3" />
          <path d="M16 28 L28 52 L40 32 L52 52 L64 28" fill="none" stroke="#FACC15" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <polygon points="40,14 43,21 50,21 44,25 46,32 40,28 34,32 36,25 30,21 37,21" fill="#FEF08A" />
        </svg>
      );

    case 'dc-flash':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Flash lemez">
          <circle cx="40" cy="40" r="38" fill="#DC2626" stroke="#FACC15" strokeWidth="3" />
          <circle cx="40" cy="40" r="24" fill="#FFFFFF" />
          <polygon points="46,12 26,42 39,42 32,68 56,36 42,36" fill="#FACC15" stroke="#B45309" strokeWidth="1.5" />
        </svg>
      );

    case 'dc-joker':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Joker lemez">
          <circle cx="40" cy="40" r="38" fill="#3B0764" stroke="#4ADE80" strokeWidth="3" />
          <path d="M18 32 Q22 12 40 16 Q58 12 62 32Z" fill="#22C55E" />
          <ellipse cx="40" cy="45" rx="18" ry="19" fill="#F8FAFC" />
          <circle cx="33" cy="40" r="3" fill="#111827" />
          <circle cx="47" cy="40" r="3" fill="#111827" />
          <path d="M24 50 Q40 65 56 50 Q42 56 24 50Z" fill="#DC2626" />
        </svg>
      );

    case 'dc-aquaman':
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-label="Aquaman lemez">
          <circle cx="40" cy="40" r="38" fill="#0F766E" stroke="#FACC15" strokeWidth="3" />
          <path d="M40 14 L40 66 M26 22 Q26 40 40 40 Q54 40 54 22" fill="none" stroke="#FACC15" strokeWidth="5" strokeLinecap="round" />
          <polygon points="40,10 34,22 46,22" fill="#FACC15" />
        </svg>
      );

    default:
      return (
        <div
          className="flex h-full w-full flex-col items-center justify-center rounded-full shadow-inner"
          style={{ background: theme.vinyl.labelBg }}
        >
          <span className="text-xl font-black tracking-tight text-white">?</span>
        </div>
      );
  }
}
