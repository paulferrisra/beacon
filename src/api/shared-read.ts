/**
 * Fork: several parts of the screen ask for the same data in the same instant (nine copies of
 * /api/states on one load). Sending a request costs the kitchen frame about 7 ms, so reads
 * that start together share one.
 */
const WINDOW_MS = 100;
/** After a write, answers aren't kept: a light takes a moment to report its new state. */
const SETTLE_MS = 3_000;
const reads = new Map<string, { at: number; keepMs: number; result: Promise<unknown> }>();
let settledAt = 0;

/** `keepMs`: also reuse a finished answer for this long. */
export function sharedRead<T>(key: string, read: () => Promise<T>, keepMs = 0): Promise<T> {
  const now = Date.now();
  const open = reads.get(key);
  if (open && now - open.at < Math.max(WINDOW_MS, open.keepMs)) return open.result as Promise<T>;
  const result = read();
  const entry = { at: now, keepMs: now < settledAt ? 0 : keepMs, result };
  reads.set(key, entry);
  const forget = () => { if (reads.get(key) === entry) reads.delete(key); };
  result.then(() => { if (!entry.keepMs) forget(); }, forget);
  return result;
}

/** Forget open reads (or just one), so the next goes to the server. */
export function dropSharedReads(key?: string): void {
  if (key === undefined) reads.clear();
  else reads.delete(key);
}

/**
 * Wrap every write in this: a read that follows it never gets an answer from before it.
 * With `key`, the write only changes what that one read returns.
 */
export async function sharedWrite<T>(write: () => Promise<T>, key?: string): Promise<T> {
  const settle = () => {
    dropSharedReads(key);
    if (key === undefined) settledAt = Date.now() + SETTLE_MS;
  };
  settle();
  try {
    return await write();
  } finally {
    settle();
  }
}
