import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { spotifyBrowseCommand, trimSpotifyBrowse } = require('../../lib/spotify-browse.cjs');

const player = 'media_player.spotify_familj';

describe('Spotify library browse (fork)', () => {
  it('reads the fixed lists on the Spotify player only', () => {
    expect(spotifyBrowseCommand({ list: 'current_user_playlists' }, player)).toEqual({
      ok: true,
      command: { type: 'media_player/browse_media', entity_id: player, media_content_type: 'current_user_playlists', media_content_id: 'current_user_playlists' },
    });
    expect(spotifyBrowseCommand({ list: 'categories' }, player).ok).toBe(false);
    expect(spotifyBrowseCommand({ list: 'current_user_playlists' }, undefined).ok).toBe(false);
    expect(spotifyBrowseCommand({ list: 'current_user_playlists' }, 'script.anything').ok).toBe(false);
  });

  it('opens a playlist or album only by its spotify: URI', () => {
    const uri = 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M';
    expect(spotifyBrowseCommand({ type: 'playlist', uri }, player).ok).toBe(true);
    expect(spotifyBrowseCommand({ type: 'album', uri }, player).ok).toBe(false);
    expect(spotifyBrowseCommand({ type: 'playlist', uri: 'http://example.com/x' }, player).ok).toBe(false);
    expect(spotifyBrowseCommand({ type: 'track', uri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC' }, player).ok).toBe(false);
  });

  it('keeps only title, URI, kind and a Spotify picture', () => {
    const out = trimSpotifyBrowse({
      title: 'Playlists',
      children: [
        { title: 'Dinner', media_content_id: 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M', thumbnail: 'https://i.scdn.co/image/abc', can_play: true },
        { title: 'Odd', media_content_id: 'spotify://x/y', thumbnail: 'https://evil.example/a.png' },
        { title: 'Song', media_content_id: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC', thumbnail: 'https://evil.example/a.png' },
      ],
    });
    expect(out).toEqual({
      title: 'Playlists',
      items: [
        { title: 'Dinner', uri: 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M', kind: 'playlist', thumbnail: 'https://i.scdn.co/image/abc' },
        { title: 'Song', uri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC', kind: 'track', thumbnail: null },
      ],
    });
  });
});
