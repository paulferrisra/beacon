import { useCallback, useEffect, useState } from 'react';
import { callHaService, haFetch, hasToken } from '../api/ha-rest';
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
  };
}
