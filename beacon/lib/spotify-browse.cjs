'use strict';

/**
 * Fork: the Music page's Spotify library, read through Home Assistant's
 * Spotify integration (media_player/browse_media on the Spotify player picked
 * in Settings → Home). Pure: server.js runs the command.
 *
 * Only these lists can be read, and a playlist or album only by its
 * spotify: URI. Nothing here plays or changes anything.
 */

const LISTS = new Set([
  'current_user_playlists',
  'current_user_saved_tracks',
  'current_user_recently_played',
  'current_user_top_tracks',
]);

const CONTAINERS = new Set(['playlist', 'album']);

const SPOTIFY_URI = /^spotify:(playlist|album|artist|track|episode|show):[A-Za-z0-9]{10,40}$/;

/**
 * @param {unknown} body { list } or { type: 'playlist' | 'album', uri }
 * @param {string | undefined} player the Spotify media_player from settings
 * @returns {{ ok: true, command: object } | { ok: false, status: number, error: string }}
 */
function spotifyBrowseCommand(body, player) {
  if (!player || !/^media_player\.[A-Za-z0-9_]+$/.test(player)) {
    return { ok: false, status: 409, error: 'No Spotify player is set up' };
  }
  if (!body || typeof body !== 'object') return { ok: false, status: 400, error: 'Missing body' };
  const { list, type, uri } = /** @type {Record<string, unknown>} */ (body);
  if (typeof list === 'string') {
    if (!LISTS.has(list)) return { ok: false, status: 400, error: 'Unknown list' };
    return {
      ok: true,
      command: { type: 'media_player/browse_media', entity_id: player, media_content_type: list, media_content_id: list },
    };
  }
  if (typeof type === 'string' && typeof uri === 'string') {
    if (!CONTAINERS.has(type) || !SPOTIFY_URI.test(uri) || uri.split(':')[1] !== type) {
      return { ok: false, status: 400, error: 'Not a Spotify playlist or album' };
    }
    return {
      ok: true,
      command: { type: 'media_player/browse_media', entity_id: player, media_content_type: type, media_content_id: uri },
    };
  }
  return { ok: false, status: 400, error: 'Ask for a list, or a playlist or album' };
}

/** Thumbnails Spotify serves; anything else is dropped. */
function safeThumbnail(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    if (!/(^|\.)(scdn\.co|spotifycdn\.com)$/.test(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Only what the Music page shows: title, URI, kind, picture.
 * @param {any} result HA's BrowseMedia JSON
 */
function trimSpotifyBrowse(result) {
  const children = Array.isArray(result?.children) ? result.children : [];
  const items = [];
  for (const child of children.slice(0, 200)) {
    const uri = typeof child?.media_content_id === 'string' ? child.media_content_id : '';
    if (!SPOTIFY_URI.test(uri)) continue;
    const kind = uri.split(':')[1];
    items.push({
      title: typeof child.title === 'string' ? child.title.slice(0, 200) : '',
      uri,
      kind,
      thumbnail: safeThumbnail(child.thumbnail),
    });
  }
  return { title: typeof result?.title === 'string' ? result.title.slice(0, 200) : '', items };
}

module.exports = { spotifyBrowseCommand, trimSpotifyBrowse, SPOTIFY_BROWSE_LISTS: LISTS };
