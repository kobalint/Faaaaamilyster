import type { AppThemeId } from '../types/game';
import { getThemeMeta } from '../theme/themes';

interface ThemeBackdropProps {
  themeId: AppThemeId;
}

export function ThemeBackdrop({ themeId }: ThemeBackdropProps) {
  const theme = getThemeMeta(themeId);
  if (theme.id === 'neon') {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      <div
        className="absolute -left-20 -top-20 h-64 w-64 rounded-full blur-3xl"
        style={{ backgroundColor: theme.palette.glow1 }}
      />
      <div
        className="absolute -bottom-24 -right-20 h-72 w-72 rounded-full blur-3xl"
        style={{ backgroundColor: theme.palette.glow2 }}
      />

      {theme.ambientParticles.map((p, idx) => (
        <span
          key={`${theme.id}-${idx}`}
          className={`animate-theme-float absolute -top-10 ${p.sizeClass}`}
          style={{
            left: `${p.leftPct}%`,
            animationDelay: `${p.delaySec}s`,
            animationDuration: `${p.durationSec}s`,
          }}
        >
          {p.char}
        </span>
      ))}
    </div>
  );
}
