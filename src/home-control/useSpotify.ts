import { useCallback, useEffect, useState } from 'react';
import { callBeaconAction, callHaService, haFetch, hasToken } from '../api/ha-rest';
import { spotifyType } from './spotify';

interface SpotifyState {
  state: string;
  attributes: {
    source?: string;
    source_list?: string[];
    media_playlist?: string;
    [key: string]: unknown;
  };
}

/**
 * Fork: start a saved playlist on a speaker through Home Assistant's Spotify
 * integration.
 *
 * Order matters. select_source moves playback to the speaker; update_entity
 * makes HA notice the new device straight away; play_media then plays on
 * the active device. Without the refresh, HA's Spotify entity can still
 * think nothing is playing and send play_media to the first device in the
 * list.
 */
export async function playOnSpeaker(entityId: string, uri: string, speaker: string, currentSource?: string) {
  const type = spotifyType(uri);
  if (!type) throw new Error('Not a Spotify link');
  if (speaker && speaker !== currentSource) {
    await callHaService('media_player', 'select_source', { entity_id: entityId, source: speaker });
    await callHaService('homeassistant', 'update_entity', { entity_id: entityId });
  }
  await callHaService('media_player', 'play_media', {
    entity_id: entityId,
    media_content_id: uri,
    media_content_type: type,
  });
}

export function useSpotify(entityId: string) {
  // undefined while the first read is in flight, null when it failed.
  const [entity, setEntity] = useState<SpotifyState | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    if (!entityId || !hasToken()) return;
    try {
      setEntity(await haFetch(`/api/states/${entityId}`) as SpotifyState);
    } catch {
      setEntity(null);
    }
  }, [entityId]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      setTimeout(refresh, 1500);
    }
  }, [refresh]);

  const play = useCallback((uri: string, speaker: string) => run(
    () => playOnSpeaker(entityId, uri, speaker, entity?.attributes.source),
  ), [run, entityId, entity]);

  /** Moving the music only makes sense while something is playing. */
  const moveTo = useCallback((speaker: string) => run(async () => {
    await callHaService('media_player', 'select_source', { entity_id: entityId, source: speaker });
  }), [run, entityId]);

  /** Fork: add one track to the end of the Spotify queue. */
  const queue = useCallback((uri: string) => run(() => callHaService('media_player', 'play_media', {
    entity_id: entityId,
    media_content_id: uri,
    media_content_type: 'track',
    enqueue: 'add',
  })), [run, entityId]);

  return {
    speakers: Array.isArray(entity?.attributes.source_list) ? entity!.attributes.source_list! : [],
    source: entity?.attributes.source,
    playing: entity?.state === 'playing',
    playlistName: entity?.attributes.media_playlist,
    loading: entity === undefined,
    available: !!entity && entity.state !== 'unavailable',
    busy,
    failed,
    play,
    moveTo,
    queue,
  };
}

/** Fork: one list from the family's Spotify library, as the Music page shows it. */
export interface SpotifyItem {
  title: string;
  uri: string;
  kind: 'playlist' | 'album' | 'artist' | 'track' | 'episode' | 'show';
  thumbnail: string | null;
}

export type SpotifyLibraryRequest =
  | { list: 'current_user_playlists' | 'current_user_saved_tracks' | 'current_user_recently_played' | 'current_user_top_tracks' }
  | { type: 'playlist' | 'album'; uri: string };

const libraryCache = new Map<string, { at: number; items: SpotifyItem[] }>();
const LIBRARY_TTL_MS = 5 * 60_000;

export function useSpotifyLibrary(request: SpotifyLibraryRequest | null) {
  const key = request ? JSON.stringify(request) : '';
  const cached = key ? libraryCache.get(key) : undefined;
  const [items, setItems] = useState<SpotifyItem[] | null>(cached?.items ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!key) { setItems(null); return; }
    const hit = libraryCache.get(key);
    if (hit) {
      setItems(hit.items);
      if (Date.now() - hit.at < LIBRARY_TTL_MS) return;
    } else {
      setItems(null);
    }
    let live = true;
    setFailed(false);
    callBeaconAction('/beacon-action/spotify-browse', JSON.parse(key) as Record<string, unknown>)
      .then((data) => {
        const list = Array.isArray((data as { items?: unknown })?.items) ? (data as { items: SpotifyItem[] }).items : [];
        libraryCache.set(key, { at: Date.now(), items: list });
        if (live) setItems(list);
      })
      .catch(() => { if (live) { setFailed(true); setItems((prev) => prev ?? []); } });
    return () => { live = false; };
  }, [key]);

  return { items, failed, loading: items === null && !failed };
}
