import { Cloud, Radio, Sparkles } from 'lucide-react';
import type { ConnectionMode } from '../services/storage';
import type { TransportDiagnostics } from '../multiplayer/transport';

interface ConnectionModePickerProps {
  mode: ConnectionMode;
  onChange: (mode: ConnectionMode) => void;
  status?: TransportDiagnostics | null;
  cloudflareConfigured: boolean;
  compact?: boolean;
}

const MODE_OPTIONS: Array<{
  id: ConnectionMode;
  label: string;
  shortHint: string;
}> = [
  {
    id: 'auto',
    label: 'Auto',
    shortHint: 'Cloudflare + P2P tartalék',
  },
  {
    id: 'cloudflare',
    label: 'Cloudflare',
    shortHint: 'Stabil 443-as szerver',
  },
  {
    id: 'p2p',
    label: 'Helyi P2P',
    shortHint: 'Közvetlen telefon ↔ telefon',
  },
];

function getStatusBadgeText(
  mode: ConnectionMode,
  status: TransportDiagnostics | null | undefined,
  cloudflareConfigured: boolean
): { text: string; toneClass: string } {
  if (status) {
    if (status.activeChannel === 'hybrid') {
      return {
        text: '☁️ Cloudflare + 📡 P2P aktív',
        toneClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
      };
    }
    if (status.activeChannel === 'cloudflare') {
      return {
        text: '☁️ Cloudflare szerver aktív',
        toneClass: 'border-[#00E5FF]/40 bg-[#00E5FF]/15 text-cyan-200',
      };
    }
    if (status.activeChannel === 'p2p') {
      return {
        text: `📡 ${status.detail}`,
        toneClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
      };
    }
    if (status.activeChannel === 'offline') {
      return {
        text: `⚠️ ${status.detail}`,
        toneClass: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
      };
    }
    return {
      text: `🔄 ${status.detail}`,
      toneClass: 'border-amber-400/40 bg-amber-500/15 text-amber-100',
    };
  }

  if (mode === 'cloudflare' && !cloudflareConfigured) {
    return {
      text: '⚠️ Cloudflare URL nincs megadva a Beállításokban — ajánlott az Auto mód.',
      toneClass: 'border-amber-400/40 bg-amber-500/15 text-amber-100',
    };
  }

  if (mode === 'auto') {
    return {
      text: cloudflareConfigured
        ? '✨ Automatikus: Cloudflare az elsődleges, hiba esetén átvált P2P-re.'
        : '✨ Automatikus: feljavított P2P aktív (Cloudflare URL megadásával 443-as relé is indul).',
      toneClass: 'border-white/15 bg-white/5 text-white/70',
    };
  }

  if (mode === 'cloudflare') {
    return {
      text: '☁️ Csak Cloudflare WebSocket (HTTPS 443 port — bármilyen routeren átmegy).',
      toneClass: 'border-[#00E5FF]/30 bg-[#00E5FF]/10 text-cyan-100',
    };
  }

  return {
    text: '📡 Csak közvetlen P2P (gyors helyi hálózaton, szigorú tűzfal blokkolhatja).',
    toneClass: 'border-white/15 bg-white/5 text-white/70',
  };
}

export function ConnectionModePicker({
  mode,
  onChange,
  status,
  cloudflareConfigured,
  compact = false,
}: ConnectionModePickerProps) {
  const badge = getStatusBadgeText(mode, status, cloudflareConfigured);

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-white/70">
          Kapcsolat módja
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {MODE_OPTIONS.map((opt) => {
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition active:scale-[0.97] ${
                active
                  ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-white shadow'
                  : 'border-white/15 bg-[#0E0A1A]/75 text-white/65 hover:text-white'
              }`}
            >
              <span className="inline-flex items-center gap-1 text-xs font-black">
                {opt.id === 'auto' && (
                  <Sparkles className="h-3.5 w-3.5 text-[#FFB800]" />
                )}
                {opt.id === 'cloudflare' && (
                  <Cloud className="h-3.5 w-3.5 text-[#00E5FF]" />
                )}
                {opt.id === 'p2p' && (
                  <Radio className="h-3.5 w-3.5 text-[#FF2E93]" />
                )}
                {opt.label}
              </span>
              {!compact && (
                <span className="mt-0.5 line-clamp-1 text-[9px] font-semibold text-white/55">
                  {opt.shortHint}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p
        className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold leading-snug ${badge.toneClass}`}
      >
        {badge.text}
      </p>
    </div>
  );
}
