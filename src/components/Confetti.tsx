import { useMemo } from 'react';

const COLORS = ['#FF2E93', '#FFB800', '#00E5FF', '#22C55E', '#A855F7', '#FFFFFF'];

export function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 36 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 29) % 100}%`,
        delay: `${(idx % 9) * 0.14}s`,
        duration: `${2.2 + (idx % 5) * 0.35}s`,
        color: COLORS[idx % COLORS.length],
        size: 6 + (idx % 4) * 2,
      })),
    []
  );

  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
      aria-hidden="true"
    >
      <style>{`
        @keyframes confetti-fall {
          0% { transform: translateY(-10vh) rotate(0deg); opacity: 1; }
          100% { transform: translateY(105vh) rotate(540deg); opacity: 0; }
        }
      `}</style>
      {pieces.map((p) => (
        <span
          key={p.id}
          style={{
            position: 'absolute',
            top: '-20px',
            left: p.left,
            width: `${p.size}px`,
            height: `${p.size * 1.4}px`,
            backgroundColor: p.color,
            borderRadius: '2px',
            animation: `confetti-fall ${p.duration} linear ${p.delay} infinite`,
          }}
        />
      ))}
    </div>
  );
}
