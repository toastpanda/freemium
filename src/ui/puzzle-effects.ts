import { useEffect, useRef, useState } from 'react';

/** From the solve until the points land on the level bar. */
export const FLY_MS = 760;

export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const PIECE =
  '<svg viewBox="0 0 32 32" width="100%" height="100%"><path d="M9 5h5.2a3.2 3.2 0 1 1 5.6 0H25v6.2a3.2 3.2 0 1 1 0 5.6V25H9v-7.4a3.4 3.4 0 1 0 0-5.2z" fill="#81b64c" stroke="#5d9948" stroke-width="1.5"/></svg>';

/**
 * Little puzzle pieces fly from the solved square to the level bar, as Chess.com's points do:
 * one after another, turning a quarter and fading as they arrive.
 */
export function flyPoints(root: HTMLElement, from: Element, to: Element, count = 7): () => void {
  if (reducedMotion() || typeof root.animate !== 'function') return () => {};
  const base = root.getBoundingClientRect();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (b.top > window.innerHeight || b.width === 0) return () => {}; // the bar is off screen
  const x0 = a.left + a.width / 2 - base.left;
  const y0 = a.top + a.height / 2 - base.top;
  const x1 = b.left + b.width / 2 - base.left;
  const y1 = b.top + b.height / 2 - base.top;

  const layer = document.createElement('div');
  layer.className = 'or-pz-fly';
  layer.setAttribute('aria-hidden', 'true');
  root.appendChild(layer);
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.innerHTML = PIECE;
    layer.appendChild(el);
    // Burst outwards a little first, then curve over to the bar.
    const angle = (i / count) * Math.PI * 2;
    const x = x0 + Math.cos(angle) * 34;
    const y = y0 + Math.sin(angle) * 34;
    el.animate(
      [
        { transform: `translate(${x0}px, ${y0}px) scale(0.2) rotate(0deg)`, opacity: 0, easing: 'cubic-bezier(0,0,0.2,1)' },
        { transform: `translate(${x}px, ${y}px) scale(1) rotate(0deg)`, opacity: 1, offset: 0.3, easing: 'cubic-bezier(0.5,0,0.75,0.4)' },
        { transform: `translate(${x1}px, ${y1}px) scale(0.7) rotate(90deg)`, opacity: 0.2 },
      ],
      { duration: FLY_MS - 160, delay: i * 40, fill: 'both' },
    );
  }
  const id = window.setTimeout(() => layer.remove(), FLY_MS + 160);
  return () => {
    window.clearTimeout(id);
    layer.remove();
  };
}

/** Counts from the last value to the new one, quickly at first. */
export function useCountUp(value: number, ms = 600): number {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  useEffect(() => {
    const from = shownRef.current;
    // A first load isn't a change worth counting.
    if (from === value || from === 0 || reducedMotion()) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      shownRef.current = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      setShown(shownRef.current);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}
