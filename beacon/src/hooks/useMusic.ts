import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { MediaPlayer } from '../types/music';
import { HomeAssistantClient } from '../api/homeassistant';
import {
  getMediaPlayers,
  parseMediaPlayer,
  play as apiPlay,
  pause as apiPause,
  next as apiNext,
  previous as apiPrevious,
  setVolume as apiSetVolume,
  playStation as apiPlayStation,
} from '../api/music';
import type { RadioStation } from '../../lib/radio.cjs';
import { showToast } from '../ui/toast';

interface UseMusicReturn {
  players: MediaPlayer[];
  activePlayer: MediaPlayer | null;
  /** The active player was paused from Beacon in the last few minutes. */
  pausedHere: boolean;
  play: (entityId?: string) => Promise<void>;
  pause: (entityId?: string) => Promise<void>;
  next: (entityId?: string) => Promise<void>;
  previous: (entityId?: string) => Promise<void>;
  setVolume: (level: number, entityId?: string) => Promise<void>;
  /** Fork: play a radio station on this speaker. */
  playStation: (station: RadioStation, entityId: string) => Promise<void>;
  selectedPlayerId: string | null;
  selectPlayer: (entityId: string) => void;
}

function normalizePlayerId(playerId: string | null | undefined): string {
  return (playerId ?? '').trim();
}

/** How long a tapped change shows before Home Assistant has to agree with it. */
const EXPECT_MS = 4_000;
/** Speakers take a moment to report a change. */
const CONFIRM_MS = 1_200;
/** How long a player paused here stays in view. */
const HOLD_MS = 10 * 60_000;

interface Expected {
  patch: Partial<MediaPlayer>;
  until: number;
}

/**
 * `controllable`: the speakers ticked in Settings. The server refuses calls to any other, so
 * they aren't offered. Left out, every player is.
 */
export function useMusic(
  getClient: () => HomeAssistantClient | null,
  connected: boolean,
  defaultPlayerId?: string | null,
  controllable?: readonly string[],
): UseMusicReturn {
  const [reported, setReported] = useState<MediaPlayer[]>([]);
  // Changes just tapped, by player, shown until Home Assistant reports them.
  const [expected, setExpected] = useState<Record<string, Expected>>({});
  // The player last paused here stays in view, even if another is still playing.
  const [heldId, setHeldId] = useState<string | null>(null);
  const allowedKey = controllable?.join(' ');
  const players = useMemo(() => {
    const allowed = allowedKey === undefined ? null : new Set(allowedKey.split(' '));
    return reported
      .filter((p) => !allowed || allowed.has(p.entity_id))
      .map((p) => (expected[p.entity_id] ? { ...p, ...expected[p.entity_id].patch } : p));
  }, [reported, expected, allowedKey]);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const subscriptionRef = useRef<number | null>(null);
  // A choice in the Music view lasts for this visit only. It does not
  // rewrite Settings → Default Player; the next load uses that saved id.
  const sessionPickRef = useRef(false);
  const normalizedDefault = normalizePlayerId(defaultPlayerId);

  const activePlayer =
    players.find((p) => p.entity_id === heldId && p.state === 'paused') ||
    players.find((p) => p.state === 'playing') ||
    players.find((p) => p.entity_id === selectedPlayerId) ||
    players.find((p) => p.entity_id === normalizedDefault) ||
    null;

  useEffect(() => {
    if (players.length === 0) return;
    const available = new Set(players.map((player) => player.entity_id));
    if (sessionPickRef.current && selectedPlayerId && available.has(selectedPlayerId)) return;
    sessionPickRef.current = false;
    const next = normalizedDefault && available.has(normalizedDefault)
      ? normalizedDefault
      : players[0].entity_id;
    if (next !== selectedPlayerId) setSelectedPlayerId(next);
  }, [players, normalizedDefault, selectedPlayerId]);

  // Fetch players and subscribe to state changes (or poll in REST mode)
  useEffect(() => {
    if (!connected) return;
    const client = getClient();
    let cancelled = false;

    async function init() {
      // Initial fetch — works via WS or REST
      const initialPlayers = await getMediaPlayers(client);
      if (!cancelled) {
        setReported(initialPlayers);
      }

      // If we have a WS client, subscribe to live state changes
      if (client?.isConnected) {
        const subId = await client.subscribeStateChanges((event: Record<string, unknown>) => {
          const data = event as {
            data?: {
              new_state?: {
                entity_id: string;
                state: string;
                attributes: Record<string, unknown>;
              };
            };
          };
          const newState = data.data?.new_state;
          if (!newState || !newState.entity_id.startsWith('media_player.')) return;

          const parsed = parseMediaPlayer(newState);
          setReported((prev) => {
            const exists = prev.some((p) => p.entity_id === newState.entity_id);
            if (exists) {
              return prev.map((p) =>
                p.entity_id === newState.entity_id ? parsed : p,
              );
            }
            return [...prev, parsed];
          });
        });

        if (!cancelled) {
          subscriptionRef.current = subId;
        }
      }
    }

    init().catch(console.error);

    // In REST-only mode, poll every 10s (skip when tab is hidden)
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    if (!client?.isConnected) {
      pollInterval = setInterval(async () => {
        if (document.hidden || cancelled) return;
        try {
          const updated = await getMediaPlayers(null);
          if (!cancelled) setReported(updated);
        } catch { /* ignore poll errors */ }
      }, 10_000);
    }

    return () => {
      cancelled = true;
      if (subscriptionRef.current !== null && client) {
        client.unsubscribe(subscriptionRef.current);
        subscriptionRef.current = null;
      }
      if (pollInterval) clearInterval(pollInterval);
    };
  }, [connected, getClient]);

  const resolveEntityId = useCallback(
    (entityId?: string) => entityId || activePlayer?.entity_id || selectedPlayerId,
    [activePlayer, selectedPlayerId],
  );

  useEffect(() => {
    if (!heldId) return undefined;
    const timer = setTimeout(() => setHeldId(null), HOLD_MS);
    return () => clearTimeout(timer);
  }, [heldId]);

  // Release the held player once something else starts.
  const playingKey = reported.filter((p) => p.state === 'playing').map((p) => p.entity_id).join(' ');
  const playingBefore = useRef(playingKey);
  useEffect(() => {
    const before = new Set(playingBefore.current.split(' '));
    playingBefore.current = playingKey;
    if (playingKey && playingKey.split(' ').some((id) => !before.has(id))) setHeldId(null);
  }, [playingKey]);

  // Drop each expected change when its time is up, so the reported state always wins in the end.
  useEffect(() => {
    const times = Object.values(expected).map((e) => e.until);
    if (times.length === 0) return undefined;
    const timer = setTimeout(() => {
      const now = Date.now();
      setExpected((prev) => Object.fromEntries(Object.entries(prev).filter(([, e]) => e.until > now)));
    }, Math.max(0, Math.min(...times) - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [expected]);

  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (confirmTimer.current) clearTimeout(confirmTimer.current); }, []);
  const confirmSoon = useCallback(() => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    confirmTimer.current = setTimeout(() => {
      const client = getClient();
      // Live updates already bring the change.
      if (client?.isConnected) return;
      getMediaPlayers(null).then((updated) => {
        if (updated.length > 0) setReported(updated);
      }, () => undefined);
    }, CONFIRM_MS);
  }, [getClient]);

  /** Show the change at once, send it, and take it back with a message if it fails. */
  const control = useCallback(
    async (
      entityId: string | undefined,
      send: (client: HomeAssistantClient | null, id: string) => Promise<void>,
      patch?: Partial<MediaPlayer>,
    ) => {
      const id = resolveEntityId(entityId);
      if (!id) return;
      if (patch) {
        setExpected((prev) => ({
          ...prev,
          [id]: { patch: { ...prev[id]?.patch, ...patch }, until: Date.now() + EXPECT_MS },
        }));
      }
      try {
        await send(getClient(), id);
        confirmSoon();
      } catch (err) {
        console.warn('Music control failed:', err);
        setExpected((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => key !== id)));
        showToast('music.controlFailed');
      }
    },
    [getClient, resolveEntityId, confirmSoon],
  );

  const play = useCallback(
    (entityId?: string) => control(entityId, apiPlay, { state: 'playing' }),
    [control],
  );

  const pause = useCallback(
    (entityId?: string) => {
      setHeldId(resolveEntityId(entityId) ?? null);
      return control(entityId, apiPause, { state: 'paused' });
    },
    [control, resolveEntityId],
  );

  const next = useCallback((entityId?: string) => control(entityId, apiNext), [control]);

  const previous = useCallback((entityId?: string) => control(entityId, apiPrevious), [control]);

  const setVolume = useCallback(
    (level: number, entityId?: string) => (
      control(entityId, (client, id) => apiSetVolume(client, id, level), { volume_level: level })
    ),
    [control],
  );

  const playStation = useCallback((station: RadioStation, entityId: string) => {
    sessionPickRef.current = true;
    setHeldId(null);
    setSelectedPlayerId(entityId);
    return control(entityId, (client, id) => apiPlayStation(client, id, station), {
      state: 'playing', media_content_id: station.url, media_title: station.name, media_artist: undefined, media_album_name: undefined, entity_picture: undefined,
    });
  }, [control]);

  const selectPlayer = useCallback((entityId: string) => {
    sessionPickRef.current = true;
    setHeldId(null);
    setSelectedPlayerId(entityId);
  }, []);

  return {
    players,
    activePlayer,
    pausedHere: activePlayer?.state === 'paused' && activePlayer.entity_id === heldId,
    play,
    pause,
    next,
    previous,
    setVolume,
    playStation,
    selectedPlayerId,
    selectPlayer,
  };
}
