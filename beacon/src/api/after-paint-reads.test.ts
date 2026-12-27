import { afterEach, describe, expect, it, vi } from 'vitest';
import { installAfterPaintReads, isDataRead } from './after-paint-reads';

const original = window.fetch;
afterEach(() => { window.fetch = original; });

describe('data reads after painting', () => {
  it('holds reads of Beacon and Home Assistant data only', () => {
    expect(isDataRead('./beacon-data/beacon_chores')).toBe(true);
    expect(isDataRead('http://hub.example.com/api/states')).toBe(true);
    expect(isDataRead('/beacon-data/beacon_chores', { method: 'PUT' })).toBe(false);
    expect(isDataRead('/assets/index-abcdefgh.js')).toBe(false);
  });

  it('sends a held read soon after, and a write at once', async () => {
    const send = vi.fn(async () => new Response('1'));
    window.fetch = send as typeof fetch;
    installAfterPaintReads();
    const read = window.fetch('/api/states');
    expect(send).not.toHaveBeenCalled();
    void window.fetch('/api/services/light/toggle', { method: 'POST' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(await (await read).text()).toBe('1');
    expect(send).toHaveBeenCalledTimes(2);
  });
});
