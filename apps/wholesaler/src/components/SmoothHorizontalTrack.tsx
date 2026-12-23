import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode, WheelEvent as ReactWheelEvent } from 'react';
import { Icon } from './Icons.js';

interface SmoothHorizontalTrackProps {
  readonly label: string;
  readonly items: readonly ReactNode[];
}

export function SmoothHorizontalTrack({ label, items }: SmoothHorizontalTrackProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const offsetRef = useRef({ current: 0, target: 0, maxScroll: 0, step: 290 });
  const dragRef = useRef({ active: false, startX: 0, startTarget: 0 });
  const [activeIndex, setActiveIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const measure = useCallback(() => {
    const vp = viewportRef.current;
    const rail = railRef.current;
    if (!vp || !rail) return;
    const maxScroll = Math.max(0, rail.scrollWidth - vp.clientWidth);
    const firstSlide = rail.firstElementChild as HTMLElement | null;
    const step = firstSlide ? firstSlide.getBoundingClientRect().width + 16 : 290;
    offsetRef.current.maxScroll = maxScroll;
    offsetRef.current.step = step;
    offsetRef.current.target = Math.min(maxScroll, Math.max(0, offsetRef.current.target));
    offsetRef.current.current = Math.min(maxScroll, Math.max(0, offsetRef.current.current));
  }, []);

  const applyFrame = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const { current, step } = offsetRef.current;
    rail.style.transform = `translate3d(${(-current).toFixed(2)}px, 0, 0)`;
    const vpWidth = viewportRef.current?.clientWidth ?? 1;
    Array.from(rail.children).forEach((child, idx) => {
      const slideCenter = idx * step + step * 0.5 - current;
      const normalized = Math.max(-1, Math.min(1, (slideCenter - vpWidth * 0.5) / Math.max(1, vpWidth * 0.5)));
      const parallax = 1 - Math.abs(normalized);
      (child as HTMLElement).style.setProperty('--d2d-parallax', parallax.toFixed(3));
    });
  }, []);

  const runLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = () => {
      const state = offsetRef.current;
      if (reduced) {
        state.current = state.target;
      } else {
        state.current += (state.target - state.current) * 0.16;
      }
      applyFrame();
      const idx = state.step > 0 ? Math.round(state.current / state.step) : 0;
      setActiveIndex(Math.max(0, Math.min(Math.max(0, items.length - 1), idx)));
      if (Math.abs(state.target - state.current) < 0.4) {
        state.current = state.target;
        applyFrame();
        rafRef.current = null;
      } else {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [applyFrame, items.length]);

  useEffect(() => {
    measure();
    applyFrame();
    const onResize = () => {
      measure();
      applyFrame();
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [measure, applyFrame, items.length]);

  const goToIndex = (index: number) => {
    measure();
    const clamped = Math.max(0, Math.min(items.length - 1, index));
    offsetRef.current.target = Math.min(offsetRef.current.maxScroll, clamped * offsetRef.current.step);
    runLoop();
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a, input, select')) return;
    measure();
    dragRef.current = { active: true, startX: e.clientX, startTarget: offsetRef.current.target };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = dragRef.current.startX - e.clientX;
    offsetRef.current.target = Math.max(
      0,
      Math.min(offsetRef.current.maxScroll, dragRef.current.startTarget + dx * 1.15),
    );
    runLoop();
  };

  const handlePointerEnd = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
    const { step, target, maxScroll } = offsetRef.current;
    const snapped = step > 0 ? Math.round(target / step) * step : target;
    offsetRef.current.target = Math.max(0, Math.min(maxScroll, snapped));
    runLoop();
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 0.6) return;
    measure();
    offsetRef.current.target = Math.max(
      0,
      Math.min(offsetRef.current.maxScroll, offsetRef.current.target + e.deltaX),
    );
    runLoop();
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goToIndex(activeIndex + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToIndex(activeIndex - 1);
    }
  };

  return (
    <div className="d2d-track-shell" role="region" aria-label={label}>
      <div className="d2d-track-toolbar">
        <div className="d2d-track-dots" aria-hidden="true">
          {items.map((_, idx) => (
            <button
              key={idx}
              type="button"
              tabIndex={-1}
              className={`d2d-track-dot ${idx === activeIndex ? 'is-active' : ''}`}
              onClick={() => goToIndex(idx)}
            />
          ))}
        </div>
        <div className="d2d-track-controls">
          <button
            type="button"
            className="d2d-btn d2d-btn-secondary"
            style={{ minHeight: 34, padding: '0 10px' }}
            onClick={() => goToIndex(activeIndex - 1)}
            disabled={activeIndex <= 0}
            aria-label="Previous card"
          >
            <Icon name="arrowLeft" size={15} />
          </button>
          <button
            type="button"
            className="d2d-btn d2d-btn-secondary"
            style={{ minHeight: 34, padding: '0 10px' }}
            onClick={() => goToIndex(activeIndex + 1)}
            disabled={activeIndex >= items.length - 1}
            aria-label="Next card"
          >
            <Icon name="arrowRight" size={15} />
          </button>
        </div>
      </div>
      <div
        ref={viewportRef}
        tabIndex={0}
        className={`d2d-track-viewport ${isDragging ? 'is-dragging' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
      >
        <div ref={railRef} className="d2d-track-rail">
          {items.map((node, idx) => (
            <div key={idx} className="d2d-track-slide">
              {node}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}