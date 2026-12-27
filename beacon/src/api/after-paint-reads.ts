/**
 * Fork: hold data reads until the screen has been drawn. A new screen asks for its data as it
 * opens, up to 17 requests, and each takes the kitchen frame about 5 ms to send. Sent first,
 * they push back the moment anything appears.
 */
const DATA_PATH = /\/(beacon-data|beacon-action|api)\//;
/** Hidden pages get no animation frames, so don't wait longer than this. */
const LONGEST_WAIT_MS = 80;

let drawn: Promise<void> | null = null;

function afterPaint(): Promise<void> {
  drawn ??= new Promise<void>((resolve) => {
    const done = () => {
      window.clearTimeout(fallback);
      drawn = null;
      resolve();
    };
    const fallback = window.setTimeout(done, LONGEST_WAIT_MS);
    requestAnimationFrame(() => window.setTimeout(done, 0));
  });
  return drawn;
}

export function isDataRead(input: RequestInfo | URL, init?: RequestInit): boolean {
  if (typeof input !== 'string' && !(input instanceof URL)) return false;
  if (init?.method && init.method.toUpperCase() !== 'GET') return false;
  return DATA_PATH.test(String(input));
}

/** Call once at startup, after anything else that wraps fetch. */
export function installAfterPaintReads(): void {
  const send = window.fetch.bind(window);
  window.fetch = (input, init) => (
    isDataRead(input, init) ? afterPaint().then(() => send(input, init)) : send(input, init)
  );
}
