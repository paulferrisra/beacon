import { describe, expect, it } from 'vitest';
import { playlistsOf, spotifyType, spotifyUri } from './spotify';

describe('spotifyUri', () => {
  it('turns share links into URIs', () => {
    expect(spotifyUri('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc123')).toBe('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M');
    expect(spotifyUri('https://open.spotify.com/intl-sv/album/4aawyAB9vmqN3uQ7FjRGTy')).toBe('spotify:album:4aawyAB9vmqN3uQ7FjRGTy');
  });

  it('keeps valid URIs and rejects everything else', () => {
    expect(spotifyUri('spotify:artist:0OdUWJ0sBjDrqHygGUXeCF')).toBe('spotify:artist:0OdUWJ0sBjDrqHygGUXeCF');
    expect(spotifyUri('spotify:user:someone')).toBe('');
    expect(spotifyUri('https://evil.example/playlist/37i9dQZF1DXcBWIGoYBM5M')).toBe('');
    expect(spotifyUri('http://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')).toBe('');
    expect(spotifyUri('https://open.spotify.com/show/37i9dQZF1DXcBWIGoYBM5M')).toBe('');
    expect(spotifyUri('not a link')).toBe('');
  });

  it('reads the type', () => {
    expect(spotifyType('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M')).toBe('playlist');
    expect(spotifyType('spotify:show:x')).toBeNull();
  });
});

describe('playlistsOf', () => {
  it('drops rows without a name or a valid link, and caps at 12', () => {
    const rows = [
      { name: 'Middag', uri: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M' },
      { name: '', uri: 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M' },
      { name: 'Bad', uri: 'nope' },
    ];
    expect(playlistsOf(rows)).toEqual([{ name: 'Middag', uri: 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M' }]);
    expect(playlistsOf(Array.from({ length: 20 }, () => rows[0]))).toHaveLength(12);
  });
});
