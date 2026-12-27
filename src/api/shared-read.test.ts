import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dropSharedReads, sharedRead, sharedWrite } from './shared-read';

describe('shared reads', () => {
  beforeEach(() => dropSharedReads());

  it('sends one request for reads that start together', async () => {
    const read = vi.fn(async () => 'x');
    expect(await Promise.all([sharedRead('a', read), sharedRead('a', read)])).toEqual(['x', 'x']);
    expect(read).toHaveBeenCalledTimes(1);
    await sharedRead('a', read);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('never gives a read after a write the answer from before or during it', async () => {
    let finish = (_: string) => {};
    const slow = new Promise<string>((r) => { finish = r; });
    const before = sharedRead('a', () => slow);
    let during: Promise<string> | undefined;
    await sharedWrite(async () => { during = sharedRead('a', () => slow); });
    expect(await sharedRead('a', async () => 'new')).toBe('new');
    finish('old');
    expect(await before).toBe('old');
    expect(await during).toBe('old');
  });

  it('keeps an answer for a moment, but not just after a write', async () => {
    vi.useFakeTimers({ now: Date.now() + 60_000 });
    try {
      const read = vi.fn(async () => 'x');
      await sharedRead('s', read, 1000);
      vi.advanceTimersByTime(900);
      await sharedRead('s', read, 1000);
      expect(read).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(200);
      await sharedRead('s', read, 1000);
      expect(read).toHaveBeenCalledTimes(2);
      await sharedWrite(async () => undefined);
      await sharedRead('s', read, 1000);
      vi.advanceTimersByTime(600);
      await sharedRead('s', read, 1000);
      expect(read).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears only the named read when a write names one', async () => {
    const a = vi.fn(async () => 'a');
    const b = vi.fn(async () => 'b');
    const first = [sharedRead('a', a), sharedRead('b', b)];
    const write = sharedWrite(async () => undefined, 'a');
    await Promise.all([...first, sharedRead('a', a), sharedRead('b', b), write]);
    expect(a).toHaveBeenCalledTimes(2);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('lets a failed read be tried again', async () => {
    await expect(sharedRead('a', async () => { throw new Error('no'); })).rejects.toThrow('no');
    expect(await sharedRead('a', async () => 'ok')).toBe('ok');
  });
});
