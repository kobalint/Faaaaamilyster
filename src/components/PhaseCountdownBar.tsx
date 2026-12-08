import { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import { playTimerTick } from '../utils/soundEffects';

interface PhaseCountdownBarProps {
  remainingMs: number | null;
  totalMs: number | null;
  phaseKey: string;
  label: string;
  onExpire?: () => void;
}

export function PhaseCountdownBar({
  remainingMs,
  totalMs,
  phaseKey,
  label,
  onExpire,
}: PhaseCountdownBarProps) {
  const [nowRemainingMs, setNowRemainingMs] = useState<number | null>(
    remainingMs
  );
  const deadlineRef = useRef<number | null>(null);
  const firedExpireForKeyRef = useRef<string | null>(null);
  const lastTickSecRef = useRef<number | null>(null);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    lastTickSecRef.current = null;
    if (remainingMs === null || totalMs === null || totalMs <= 0) {
      deadlineRef.current = null;
      setNowRemainingMs(null);
      return;
    }
    deadlineRef.current = Date.now() + remainingMs;
    setNowRemainingMs(remainingMs);

    const interval = window.setInterval(() => {
      if (deadlineRef.current === null) return;
      const left = Math.max(0, deadlineRef.current - Date.now());
      setNowRemainingMs(left);

      const secLeft = Math.ceil(left / 1000);
      if (secLeft >= 1 && secLeft <= 5 && lastTickSecRef.current !== secLeft) {
        lastTickSecRef.current = secLeft;
        playTimerTick(secLeft <= 2);
      }

      if (left <= 400 && firedExpireForKeyRef.current !== phaseKey) {
        firedExpireForKeyRef.current = phaseKey;
        onExpireRef.current?.();
      }
    }, 200);

    return () => window.clearInterval(interval);
  }, [phaseKey, remainingMs, totalMs]);

  if (nowRemainingMs === null || totalMs === null || totalMs <= 0) {
    return null;
  }

  const secondsLeft = Math.max(0, Math.ceil(nowRemainingMs / 1000));
  const pct = Math.max(0, Math.min(100, (nowRemainingMs / totalMs) * 100));
  const isUrgent = secondsLeft <= 5;
  const isWarning = !isUrgent && secondsLeft <= 10;

  return (
    <div
      className={`rounded-2xl border px-3 py-2 transition ${
        isUrgent
          ? 'animate-pulse border-rose-400/70 bg-rose-500/20 text-rose-100'
          : isWarning
            ? 'border-amber-400/50 bg-amber-500/15 text-amber-100'
            : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-100'
      }`}
    >
      <div className="flex items-center justify-between text-xs font-extrabold">
        <span className="inline-flex items-center gap-1.5">
          <Timer className="h-3.5 w-3.5" />
          {label}
        </span>
        <span className="font-mono text-sm font-black">{secondsLeft} mp</span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-[width] duration-200 ${
            isUrgent
              ? 'bg-rose-400'
              : isWarning
                ? 'bg-amber-400'
                : 'bg-emerald-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
