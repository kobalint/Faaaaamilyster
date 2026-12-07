import type { AppThemeId } from '../types/game';
import { getThemeMeta, resolveStealBannerText } from '../theme/themes';

interface TurnSpotlightOverlayProps {
  active: boolean;
  flashTriggerKey: string;
  accentColor: string;
  intensity?: 'full' | 'subtle';
}

export function TurnSpotlightOverlay({
  active,
  flashTriggerKey,
  accentColor,
  intensity = 'full',
}: TurnSpotlightOverlayProps) {
  if (!active) return null;

  if (intensity === 'subtle') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-20 transition-opacity duration-300"
        style={{
          boxShadow: `inset 0 0 0 3px ${accentColor}88, inset 0 0 24px ${accentColor}33`,
        }}
      />
    );
  }

  return (
    <>
      {/* 1x strong full-screen arrival flash on turn entry */}
      <div
        key={`flash-${flashTriggerKey}`}
        aria-hidden="true"
        className="animate-turn-screen-flash pointer-events-none fixed inset-0 z-40"
        style={{
          background: `radial-gradient(circle at 50% 42%, rgba(255,255,255,0.68) 0%, ${accentColor}77 35%, rgba(255, 46, 147, 0.45) 70%, rgba(255, 184, 0, 0.55) 100%)`,
        }}
      />

      {/* Continuous pulsing neon viewport frame until track starts */}
      <div
        aria-hidden="true"
        className="animate-turn-border-loop pointer-events-none fixed inset-0 z-30"
      >
        <div
          className="absolute -left-10 -top-10 h-40 w-40 rounded-full opacity-55 blur-2xl"
          style={{ backgroundColor: accentColor }}
        />
        <div className="absolute -bottom-10 -right-10 h-44 w-44 rounded-full bg-[#FFB800] opacity-45 blur-2xl" />
      </div>
    </>
  );
}

export function TurnMarqueeRibbon() {
  const label = '⚡ TE JÖSSZ! • INDÍTSD A DALT! •\u00A0';
  return (
    <div
      className="w-full overflow-hidden bg-gradient-to-r from-[#FF2E93] via-[#FFB800] to-[#00E5FF] py-1.5 text-[11px] font-black uppercase tracking-widest text-[#0E0A1A] shadow-md"
      aria-live="polite"
    >
      <div className="animate-turn-marquee whitespace-nowrap">
        <span>{label.repeat(4)}</span>
        <span aria-hidden="true">{label.repeat(4)}</span>
      </div>
    </div>
  );
}

interface StealPopBannerProps {
  active: boolean;
  triggerKey: string;
  text?: string | null;
  themeId?: AppThemeId | null;
}

export function StealPopBanner({
  active,
  triggerKey,
  text,
  themeId,
}: StealPopBannerProps) {
  if (!active) return null;

  const theme = getThemeMeta(themeId);
  const displayText = resolveStealBannerText(text);

  return (
    <div
      key={`steal-pop-${triggerKey}`}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-5"
    >
      <div
        className="animate-steal-pop-in max-w-sm rounded-3xl border-4 px-6 py-4 text-center shadow-2xl"
        style={theme.stealCardStyle}
      >
        <div className="text-3xl leading-none tracking-widest drop-shadow">
          {theme.stealEmojis}
        </div>
        <p className="mt-2 text-2xl font-black uppercase tracking-wider text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]">
          {displayText}
        </p>
        <p className="mt-1 text-xs font-extrabold uppercase tracking-widest text-white/90">
          Lehetőséged van lecsapni a kártyára!
        </p>
      </div>
    </div>
  );
}
