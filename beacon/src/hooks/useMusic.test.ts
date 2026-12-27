import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HomeAssistantClient } from '../api/homeassistant';
import type { MediaPlayer } from '../types/music';
import { subscribeToasts } from '../ui/toast';
import { useMusic } from './useMusic';

const music = vi.hoisted(() => ({
  getMediaPlayers: vi.fn(),
  pause: vi.fn(),
}));

vi.mock('../api/music', () => ({
  getMediaPlayers: (...args: unknown[]) => music.getMediaPlayers(...args),
  parseMediaPlayer: (entity: unknown) => entity,
  play: vi.fn(),
  pause: (...args: unknown[]) => music.pause(...args),
  next: vi.fn(),
  previous: vi.fn(),
  setVolume: vi.fn(),
}));

function player(entityId: string, state: MediaPlayer['state'] = 'idle'): MediaPlayer {
  return { entity_id: entityId, friendly_name: entityId, state };
}

const client = {
  isConnected: true,
  subscribeStateChanges: async () => 1,
  unsubscribe: () => {},
} as unknown as HomeAssistantClient;

const PLAYERS = [
  player('media_player.living_room'),
  player('media_player.kitchen'),
  player('media_player.den'),
];

describe('useMusic default player', () => {
  beforeEach(() => {
    music.getMediaPlayers.mockReset();
    music.getMediaPlayers.mockResolvedValue(PLAYERS);
  });

  it('selects the saved default when that player is still present', async () => {
    const { result, rerender } = renderHook(
      ({ defaultPlayerId }: { defaultPlayerId: string }) => useMusic(() => client, true, defaultPlayerId),
      { initialProps: { defaultPlayerId: '' } },
    );

    await waitFor(() => {
      expect(result.current.selectedPlayerId).toBe('media_player.living_room');
    });

    rerender({ defaultPlayerId: ' media_player.kitchen ' });

    await waitFor(() => {
      expect(result.current.selectedPlayerId).toBe('media_player.kitchen');
    });
    expect(result.current.activePlayer?.entity_id).toBe('media_player.kitchen');
  });

  it('keeps a playing player active while the saved default stays selected', async () => {
    music.getMediaPlayers.mockResolvedValue([
      player('media_player.living_room', 'playing'),
      player('media_player.kitchen', 'idle'),
    ]);

    const { result } = renderHook(() => useMusic(() => client, true, 'media_player.kitchen'));

    await waitFor(() => {
      expect(result.current.selectedPlayerId).toBe('media_player.kitchen');
    });
    expect(result.current.activePlayer?.entity_id).toBe('media_player.living_room');
  });

  it('falls back to the first player when the saved default is missing', async () => {
    const { result } = renderHook(() => useMusic(() => client, true, 'media_player.gone'));

    await waitFor(() => {
      expect(result.current.selectedPlayerId).toBe('media_player.living_room');
    });
    expect(result.current.activePlayer?.entity_id).toBe('media_player.living_room');
  });

  it('remembers a Music view pick for this visit and does not treat it as the saved default', async () => {
    const { result, rerender, unmount } = renderHook(
      ({ defaultPlayerId }: { defaultPlayerId: string }) => useMusic(() => client, true, defaultPlayerId),
      { initialProps: { defaultPlayerId: 'media_player.kitchen' } },
    );

    await waitFor(() => {
      expect(result.current.selectedPlayerId).toBe('media_player.kitchen');
    });

    act(() => {
      result.current.selectPlayer('media_player.den');
    });
    expect(result.current.selectedPlayerId).toBe('media_player.den');
    expect(result.current.activePlayer?.entity_id).toBe('media_player.den');

    rerender({ defaultPlayerId: 'media_player.living_room' });
    expect(result.current.selectedPlayerId).toBe('media_player.den');

    unmount();

    const next = renderHook(() => useMusic(() => client, true, 'media_player.living_room'));
    await waitFor(() => {
      expect(next.result.current.selectedPlayerId).toBe('media_player.living_room');
    });
    next.unmount();
  });
});

describe('useMusic controls', () => {
  const ROOMS = ['media_player.living_room', 'media_player.kitchen'];

  beforeEach(() => {
    music.pause.mockReset();
    music.pause.mockResolvedValue(undefined);
    music.getMediaPlayers.mockReset();
    music.getMediaPlayers.mockResolvedValue([
      player('media_player.living_room', 'playing'),
      player('media_player.kitchen', 'playing'),
      player('media_player.den', 'playing'),
    ]);
  });

  it('offers only the speakers ticked in Settings', async () => {
    const { result } = renderHook(() => useMusic(() => client, true, '', ['media_player.den']));
    await waitFor(() => expect(result.current.players).toHaveLength(1));
    expect(result.current.activePlayer?.entity_id).toBe('media_player.den');
  });

  it('offers none when nothing is ticked', async () => {
    const { result } = renderHook(() => useMusic(() => client, true, '', []));
    await waitFor(() => expect(music.getMediaPlayers).toHaveBeenCalled());
    await act(async () => undefined);
    expect(result.current.players).toEqual([]);
    expect(result.current.activePlayer).toBeNull();
  });

  it('shows a pause at once and stays on that speaker while another plays', async () => {
    const { result } = renderHook(() => useMusic(() => client, true, '', ROOMS));
    await waitFor(() => expect(result.current.activePlayer?.entity_id).toBe(ROOMS[0]));
    let finish: () => void = () => undefined;
    music.pause.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    act(() => { void result.current.pause(); });
    expect(result.current.activePlayer).toMatchObject({ entity_id: ROOMS[0], state: 'paused' });
    expect(result.current.pausedHere).toBe(true);
    await act(async () => finish());
    expect(music.pause).toHaveBeenCalledWith(client, ROOMS[0]);
  });

  it('takes the pause back and says so when it fails', async () => {
    const toasts: string[] = [];
    const stop = subscribeToasts((notice) => toasts.push(notice.messageKey));
    const { result } = renderHook(() => useMusic(() => client, true, '', ROOMS));
    await waitFor(() => expect(result.current.activePlayer?.entity_id).toBe(ROOMS[0]));
    music.pause.mockRejectedValue(new Error('403'));
    await act(async () => { await result.current.pause(); });
    expect(result.current.activePlayer).toMatchObject({ entity_id: ROOMS[0], state: 'playing' });
    expect(toasts).toEqual(['music.controlFailed']);
    stop();
  });
});
