import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';

interface Tilt3DCardProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly maxTiltDeg?: number;
}

export function Tilt3DCard({ children, className, maxTiltDeg = 6.5 }: Tilt3DCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const targetRef = useRef({ rx: 0, ry: 0, mx: 50, my: 30, sheen: 0 });
  const currentRef = useRef({ rx: 0, ry: 0, mx: 50, my: 30, sheen: 0 });
  const reducedRef = useRef(false);

  useEffect(() => {
    reducedRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const startLoop = () => {
    if (rafRef.current !== null || reducedRef.current) return;
    const tick = () => {
      const t = targetRef.current;
      const c = currentRef.current;
      const lerp = 0.14;
      c.rx += (t.rx - c.rx) * lerp;
      c.ry += (t.ry - c.ry) * lerp;
      c.mx += (t.mx - c.mx) * 0.2;
      c.my += (t.my - c.my) * 0.2;
      c.sheen += (t.sheen - c.sheen) * 0.16;

      const el = cardRef.current;
      if (el) {
        el.style.transform = `rotateX(${c.rx.toFixed(3)}deg) rotateY(${c.ry.toFixed(3)}deg)`;
        el.style.setProperty('--d2d-mx', `${c.mx.toFixed(1)}%`);
        el.style.setProperty('--d2d-my', `${c.my.toFixed(1)}%`);
        el.style.setProperty('--d2d-sheen', c.sheen.toFixed(3));
      }

      const settled =
        Math.abs(t.rx - c.rx) < 0.02 &&
        Math.abs(t.ry - c.ry) < 0.02 &&
        Math.abs(t.sheen - c.sheen) < 0.01;
      if (settled) {
        rafRef.current = null;
      } else {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (reducedRef.current) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));
    targetRef.current = {
      rx: (0.5 - py) * 2 * maxTiltDeg,
      ry: (px - 0.5) * 2 * maxTiltDeg,
      mx: px * 100,
      my: py * 100,
      sheen: 1,
    };
    startLoop();
  };

  const handleLeave = () => {
    targetRef.current = { rx: 0, ry: 0, mx: 50, my: 30, sheen: 0 };
    startLoop();
  };

  return (
    <div className="d2d-tilt-stage">
      <div
        ref={cardRef}
        className={className ? `d2d-tilt-card ${className}` : 'd2d-tilt-card'}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
      >
        {children}
        <div className="d2d-tilt-sheen" aria-hidden="true" />
      </div>
    </div>
  );
}