import { useEffect, useState } from 'react';
import { ChevronLeft, ListMusic, ListPlus, Music2, Play, Speaker } from 'lucide-react';
import { useTranslation } from '../i18n';
import type { HomeControlSettings } from '../home-control/settings';
import { useSpotify, useSpotifyLibrary, type SpotifyItem, type SpotifyLibraryRequest } from '../home-control/useSpotify';

type Tab = 'saved' | 'playlists' | 'liked' | 'recent' | 'top';

const TAB_REQUEST: Record<Exclude<Tab, 'saved'>, SpotifyLibraryRequest> = {
  playlists: { list: 'current_user_playlists' },
  liked: { list: 'current_user_saved_tracks' },
  recent: { list: 'current_user_recently_played' },
  top: { list: 'current_user_top_tracks' },
};

/**
 * Fork: pick a speaker, then play from the family's Spotify – the playlists
 * saved in Settings, all your playlists, liked songs, recently played and top
 * tracks. Songs can be played now or added to the queue. Read through Home
 * Assistant's Spotify integration, which can't search.
 */
export function SpotifyPanel({ settings, onPlayed }: { settings: HomeControlSettings; onPlayed?: (entityId: string) => void }) {
  const { t } = useTranslation();
  const spotify = useSpotify(settings.spotifyPlayer);
  const [speaker, setSpeaker] = useState('');
  const [tab, setTab] = useState<Tab>(settings.playlists.length > 0 ? 'saved' : 'playlists');
  const [open, setOpen] = useState<SpotifyItem | null>(null);
  const [queued, setQueued] = useState<string | null>(null);

  // Follow wherever Spotify is playing until someone picks a speaker here.
  useEffect(() => {
    if (!speaker && spotify.source) setSpeaker(spotify.source);
  }, [speaker, spotify.source]);

  const request: SpotifyLibraryRequest | null = open
    ? { type: open.kind === 'album' ? 'album' : 'playlist', uri: open.uri }
    : tab === 'saved' ? null : TAB_REQUEST[tab];
  const library = useSpotifyLibrary(settings.spotifyPlayer && spotify.available ? request : null);

  if (!settings.spotifyPlayer) return null;
  if (spotify.loading) return null;
  if (!spotify.available) return <p className="spotify-note">{t('spotify.unavailable')}</p>;

  const chosen = speaker || spotify.speakers[0] || '';
  const play = (uri: string) => {
    spotify.play(uri, chosen);
    onPlayed?.(settings.spotifyPlayer);
  };
  const queue = (item: SpotifyItem) => {
    spotify.queue(item.uri);
    setQueued(item.uri);
    window.setTimeout(() => setQueued((current) => (current === item.uri ? null : current)), 2500);
  };

  const tabs: Tab[] = settings.playlists.length > 0 ? ['saved', 'playlists', 'liked', 'recent', 'top'] : ['playlists', 'liked', 'recent', 'top'];

  const savedItems: SpotifyItem[] = settings.playlists.map((p) => ({
    title: p.name,
    uri: p.uri,
    kind: (p.uri.split(':')[1] as SpotifyItem['kind']) || 'playlist',
    thumbnail: null,
  }));
  const fromLibrary = Boolean(open) || tab !== 'saved';
  const items = fromLibrary ? library.items ?? [] : savedItems;
  // Recently played can list a song more than once.
  const shown = items.filter((item, i) => items.findIndex((other) => other.uri === item.uri) === i);
  const containers = shown.filter((item) => item.kind !== 'track' && item.kind !== 'episode');
  const tracks = shown.filter((item) => item.kind === 'track' || item.kind === 'episode');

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

      {open ? (
        <div className="spotify-open">
          <button type="button" className="spotify-back" onClick={() => setOpen(null)}>
            <ChevronLeft size={20} /> {t(`spotify.tab.${tab}`)}
          </button>
          <span className="spotify-open-title">{open.title}</span>
          <button type="button" className="spotify-play-all" disabled={spotify.busy} onClick={() => play(open.uri)}>
            <Play size={18} /> {t('spotify.playAll')}
          </button>
        </div>
      ) : (
        <div className="spotify-tabs" role="tablist" aria-label={t('spotify.title')}>
          {tabs.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`spotify-tab ${tab === id ? 'spotify-tab--active' : ''}`}
              onClick={() => setTab(id)}
            >
              {t(`spotify.tab.${id}`)}
            </button>
          ))}
        </div>
      )}

      <div className="spotify-library">
        {fromLibrary && library.loading && <p className="spotify-note">{t('spotify.loading')}</p>}
        {fromLibrary && library.failed && <p className="spotify-note spotify-note--error">{t('spotify.libraryFailed')}</p>}
        {fromLibrary && !library.loading && !library.failed && shown.length === 0 && (
          <p className="spotify-note">{t('spotify.empty')}</p>
        )}

        {containers.length > 0 && (
          <div className="spotify-playlists">
            {containers.map((item) => {
              const current = spotify.playing && spotify.playlistName === item.title;
              const browsable = item.kind === 'playlist' || item.kind === 'album';
              return (
                <div key={item.uri} className={`spotify-playlist ${current ? 'spotify-playlist--current' : ''}`}>
                  <button
                    type="button"
                    className="spotify-playlist-play"
                    disabled={spotify.busy}
                    onClick={() => play(item.uri)}
                    aria-label={`${t('music.play')} ${item.title}`}
                  >
                    {item.thumbnail
                      ? <img className="spotify-thumb" src={item.thumbnail} alt="" loading="lazy" />
                      : <span className="spotify-thumb spotify-thumb--blank"><ListMusic size={22} strokeWidth={1.75} /></span>}
                    <span className="spotify-playlist-name">{item.title}</span>
                  </button>
                  {browsable && (
                    <button type="button" className="spotify-songs" onClick={() => setOpen(item)} aria-label={`${t('spotify.songs')}: ${item.title}`}>
                      {t('spotify.songs')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tracks.length > 0 && (
          <ul className="spotify-tracks">
            {tracks.map((item) => (
              <li key={item.uri} className="spotify-track">
                <button type="button" className="spotify-track-play" disabled={spotify.busy} onClick={() => play(item.uri)}>
                  {item.thumbnail
                    ? <img className="spotify-thumb spotify-thumb--small" src={item.thumbnail} alt="" loading="lazy" />
                    : <span className="spotify-thumb spotify-thumb--small spotify-thumb--blank"><Music2 size={18} /></span>}
                  <span className="spotify-track-name">{item.title}</span>
                </button>
                <button
                  type="button"
                  className={`spotify-queue ${queued === item.uri ? 'spotify-queue--done' : ''}`}
                  disabled={spotify.busy}
                  onClick={() => queue(item)}
                  aria-label={`${t('spotify.queue')}: ${item.title}`}
                >
                  <ListPlus size={18} /> {queued === item.uri ? t('spotify.queued') : t('spotify.queue')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {spotify.failed && <p className="spotify-note spotify-note--error" role="alert">{t('spotify.failed')}</p>}
    </section>
  );
}
