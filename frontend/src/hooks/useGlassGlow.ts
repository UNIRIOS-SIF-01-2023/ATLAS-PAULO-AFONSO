import { useCallback, useEffect, useRef, type PointerEvent } from 'react';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/**
 * Tracks pointer coordinates on a glass surface without React re-renders,
 * writing `--glow-x`, `--glow-y`, and `--glow-opacity` CSS custom properties
 * throttled to one update per animation frame.
 */
export function useGlassGlow<T extends HTMLElement>() {
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const onPointerMove = useCallback((event: PointerEvent<T>) => {
    if (event.pointerType === 'touch' || prefersReducedMotion()) return;
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (!el.isConnected) return;
      el.style.setProperty('--glow-x', `${x.toFixed(1)}px`);
      el.style.setProperty('--glow-y', `${y.toFixed(1)}px`);
      el.style.setProperty('--glow-opacity', '1');
    });
  }, []);

  const onPointerLeave = useCallback((event: PointerEvent<T>) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    event.currentTarget.style.setProperty('--glow-opacity', '0');
  }, []);

  return { onPointerMove, onPointerLeave };
}

/**
 * Tracks normalized pointer offsets (`--px`, `--py` in [-1, 1]) via rAF
 * for subtle atmospheric background parallax.
 */
export function useParallax<T extends HTMLElement>() {
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const onPointerMove = useCallback((event: PointerEvent<T>) => {
    if (event.pointerType === 'touch' || prefersReducedMotion()) return;
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const px = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    const py = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (!el.isConnected) return;
      el.style.setProperty('--px', px.toFixed(3));
      el.style.setProperty('--py', py.toFixed(3));
    });
  }, []);

  const onPointerLeave = useCallback((event: PointerEvent<T>) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const el = event.currentTarget;
    el.style.setProperty('--px', '0');
    el.style.setProperty('--py', '0');
  }, []);

  return { onPointerMove, onPointerLeave };
}
