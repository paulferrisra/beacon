import { useEffect, useState } from 'react';

/**
 * Fork: `value`, one drawn frame late. The kitchen frame takes about 150 ms to unpack each new
 * photo and holds the whole redraw meanwhile, so a pressed button is drawn first and the photos
 * follow. useDeferredValue isn't enough: both updates can land in the same redraw.
 */
export function useAfterPaint<T>(value: T): T {
  const [late, setLate] = useState(value);
  useEffect(() => {
    let timer = 0;
    // Hidden pages get no animation frames; the value catches up when the page shows again.
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => setLate(() => value), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [value]);
  return late;
}
