import { describe, expect, it } from 'vitest';
import { showNowPlayingBar } from './now-playing';

const base = { hiddenTabs: [], activeView: 'dashboard' };

describe('showNowPlayingBar', () => {
  it('keeps a player paused from Beacon, but not one paused elsewhere', () => {
    expect(showNowPlayingBar({ ...base, playerState: 'playing' })).toBe(true);
    expect(showNowPlayingBar({ ...base, playerState: 'paused' })).toBe(false);
    expect(showNowPlayingBar({ ...base, playerState: 'paused', pausedHere: true })).toBe(true);
    expect(showNowPlayingBar({ ...base, playerState: 'idle', pausedHere: true })).toBe(false);
  });
});
