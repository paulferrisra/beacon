import { useEffect, useRef, useState } from 'react';
import type { Chore } from '../types/family';

export interface HandoverDrag {
  chore: Chore;
  from: string;
  x: number;
  y: number;
  /** The person it would go to, or null when it can't be dropped here. */
  over: string | null;
}

const HOLD_MS = 350;
const EDGE_PX = 70;

function scrollParent(el: HTMLElement): Element {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement ?? document.documentElement;
}

/** The person whose column is under the pointer. */
function memberAt(x: number, y: number): string | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const column = el.closest<HTMLElement>('[data-member]');
    if (column) return column.dataset.member ?? null;
  }
  return null;
}

/**
 * Fork: drag a chore onto someone else's column. A mouse drags straight away;
 * touch holds for a moment first, so taps still tick and swipes still scroll.
 */
export function useHandoverDrag(onDrop: (choreId: string, from: string, to: string) => void) {
  const [drag, setDrag] = useState<HandoverDrag | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const start = (chore: Chore, from: string) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    stopRef.current?.();
    const origin = { x: e.clientX, y: e.clientY };
    let last = origin;
    const pointer = e.pointerId;
    const touch = e.pointerType !== 'mouse';
    const scroller = scrollParent(e.currentTarget as HTMLElement);
    let active = false;
    let edgeSpeed = 0;
    let frame = 0;

    const target = (x: number, y: number) => {
      const id = memberAt(x, y);
      return id && !chore.assigned_to.includes(id) ? id : null;
    };
    const show = () => setDrag({ chore, from, ...last, over: target(last.x, last.y) });
    const tick = () => {
      if (edgeSpeed !== 0) { scroller.scrollBy(0, edgeSpeed); show(); }
      frame = requestAnimationFrame(tick);
    };
    const begin = () => {
      active = true;
      show();
      frame = requestAnimationFrame(tick);
      if (touch) navigator.vibrate?.(10);
    };
    const timer = touch ? window.setTimeout(begin, HOLD_MS) : 0;

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      if (!active && Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) <= 8) return;
      last = { x: ev.clientX, y: ev.clientY };
      if (!active) {
        if (touch) { stop(); return; }
        begin();
      }
      edgeSpeed = last.y < EDGE_PX ? -12 : last.y > window.innerHeight - EDGE_PX ? 12 : 0;
      show();
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      const to = active ? target(ev.clientX, ev.clientY) : null;
      if (active) {
        // The click that follows a drag must not tick a chore.
        const swallow = (click: MouseEvent) => { click.preventDefault(); click.stopPropagation(); };
        window.addEventListener('click', swallow, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', swallow, true), 300);
      }
      stop();
      if (to) onDrop(chore.id, from, to);
    };
    const cancel = (ev: PointerEvent) => { if (ev.pointerId === pointer) stop(); };
    const holdScroll = (ev: TouchEvent) => { if (active) ev.preventDefault(); };
    const noMenu = (ev: Event) => { if (touch) ev.preventDefault(); };
    const stop = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', holdScroll);
      window.removeEventListener('contextmenu', noMenu);
      stopRef.current = null;
      setDrag(null);
    };
    stopRef.current = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('touchmove', holdScroll, { passive: false });
    window.addEventListener('contextmenu', noMenu);
  };

  return { drag, start };
}
