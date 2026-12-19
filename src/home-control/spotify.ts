/**
 * Fork: Spotify playlists on the Music tab. A parent pastes a Spotify share
 * link in Settings; we store the spotify: URI and play it through Home
 * Assistant's Spotify integration on the speaker the family taps.
 */

export interface SavedPlaylist {
  name: string;
  /** spotify:playlist:…, spotify:album:…, spotify:artist:… or spotify:track:… */
  uri: string;
}

export const SPOTIFY_TYPES = ['playlist', 'album', 'artist', 'track'] as const;
export type SpotifyType = (typeof SPOTIFY_TYPES)[number];

const ID = /^[A-Za-z0-9]{10,40}$/;

/**
 * Accepts a share link (https://open.spotify.com/intl-sv/playlist/ID?si=…)
 * or a URI (spotify:playlist:ID). Returns the URI, or '' if it isn't one.
 */
export function spotifyUri(input: string): string {
  const text = input.trim();
  const uri = text.match(/^spotify:([a-z]+):([A-Za-z0-9]+)$/);
  if (uri) {
    return (SPOTIFY_TYPES as readonly string[]).includes(uri[1]) && ID.test(uri[2]) ? `spotify:${uri[1]}:${uri[2]}` : '';
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com') return '';
  const parts = url.pathname.split('/').filter(Boolean).filter((part) => !part.startsWith('intl-'));
  if (parts.length < 2) return '';
  const [type, id] = parts;
  if (!(SPOTIFY_TYPES as readonly string[]).includes(type) || !ID.test(id)) return '';
  return `spotify:${type}:${id}`;
}

export function spotifyType(uri: string): SpotifyType | null {
  const type = uri.split(':')[1];
  return (SPOTIFY_TYPES as readonly string[]).includes(type) ? (type as SpotifyType) : null;
}

export function playlistsOf(value: unknown): SavedPlaylist[] {
  if (!Array.isArray(value)) return [];
  const out: SavedPlaylist[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const name = typeof record.name === 'string' ? record.name.trim().slice(0, 40) : '';
    const uri = typeof record.uri === 'string' ? spotifyUri(record.uri) : '';
    if (name && uri) out.push({ name, uri });
  }
  return out.slice(0, 12);
}
