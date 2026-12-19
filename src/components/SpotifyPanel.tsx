import { useEffect, useState } from 'react';
import { ListMusic, Speaker } from 'lucide-react';
import { useTranslation } from '../i18n';
import type { HomeControlSettings } from '../home-control/settings';
import { useSpotify } from '../home-control/useSpotify';

/** Fork: pick a speaker, tap a saved playlist. */
export function SpotifyPanel({ settings, onPlayed }: { settings: HomeControlSettings; onPlayed?: (entityId: string) => void }) {
  const { t } = useTranslation();
  const spotify = useSpotify(settings.spotifyPlayer);
  const [speaker, setSpeaker] = useState('');

  // Follow wherever Spotify is playing until someone picks a speaker here.
  useEffect(() => {
    if (!speaker && spotify.source) setSpeaker(spotify.source);
  }, [speaker, spotify.source]);

  if (!settings.spotifyPlayer || settings.playlists.length === 0) return null;
  if (spotify.loading) return null;
  if (!spotify.available) return <p className="spotify-note">{t('spotify.unavailable')}</p>;

  const chosen = speaker || spotify.speakers[0] || '';

  return (
    <section className="spotify-panel" aria-label={t('spotify.title')}>
      {spotify.speakers.length > 0 ? (
        <div className="spotify-speakers" role="group" aria-label={t('spotify.speakers')}>
          {spotify.speakers.map((name) => (
            <button
              key={name}
              type="button"
              className={`spotify-chip ${name === chosen ? 'spotify-chip--active' : ''}`}
              aria-pressed={name === chosen}
              disabled={spotify.busy}
              onClick={() => {
                setSpeaker(name);
                if (spotify.playing && name !== spotify.source) spotify.moveTo(name);
              }}
            >
              <Speaker size={16} strokeWidth={1.75} />
              {name}
            </button>
          ))}
        </div>
      ) : (
        <p className="spotify-note">{t('spotify.noSpeakers')}</p>
      )}
      <div className="spotify-playlists">
        {settings.playlists.map((playlist) => {
          const current = spotify.playing && spotify.playlistName === playlist.name;
          return (
            <button
              key={playlist.uri}
              type="button"
              className={`spotify-playlist ${current ? 'spotify-playlist--current' : ''}`}
              disabled={spotify.busy}
              onClick={() => {
                spotify.play(playlist.uri, chosen);
                onPlayed?.(settings.spotifyPlayer);
              }}
            >
              <ListMusic size={20} strokeWidth={1.75} />
              <span>{playlist.name}</span>
            </button>
          );
        })}
      </div>
      {spotify.failed && <p className="spotify-note spotify-note--error" role="alert">{t('spotify.failed')}</p>}
    </section>
  );
}
