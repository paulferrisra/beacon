import { useState, useEffect, useRef } from 'react';
import { getConfig } from '../config';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  ChevronDown,
  Radio,
} from 'lucide-react';
import { MediaPlayer } from '../types/music';
import { useTranslation } from '../i18n';
import { SpotifyPanel } from './SpotifyPanel';
import { RADIO_STATIONS, stationByUrl, type RadioStation } from '../../lib/radio.cjs';
import type { HomeControlSettings } from '../home-control/settings';

interface MusicViewProps {
  players: MediaPlayer[];
  activePlayer: MediaPlayer | null;
  selectedPlayerId: string | null;
  onSelectPlayer: (entityId: string) => void;
  /** Fork: saved Spotify playlists and speakers. */
  homeControl?: HomeControlSettings;
  /** Fork: play a radio station on this speaker. */
  onPlayStation?: (station: RadioStation, entityId: string) => void;
  onPlay: (entityId?: string) => void;
  onPause: (entityId?: string) => void;
  onNext: (entityId?: string) => void;
  onPrevious: (entityId?: string) => void;
  onSetVolume: (level: number, entityId?: string) => void;
}

/**
 * Formats seconds into m:ss.
 */
function formatTime(seconds: number | undefined): string {
  if (seconds == null || isNaN(seconds)) return '--:--';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function MusicView(props: MusicViewProps) {
  const { t } = useTranslation();
  // Empty state when no media players found
  if (props.players.length === 0) {
    return (
      <div className="music-view" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🎵</div>
          <h2 style={{ fontSize: '1.2rem', color: 'var(--text-primary)', marginBottom: 8 }}>{t('music.noPlayers')}</h2>
          <p style={{ fontSize: '0.9rem' }}>{t('music.noPlayersDesc')}</p>
        </div>
      </div>
    );
  }

  return <PlayerView {...props} />;
}

function PlayerView({
  players,
  activePlayer,
  selectedPlayerId,
  onSelectPlayer,
  homeControl,
  onPlayStation,
  onPlay,
  onPause,
  onNext,
  onPrevious,
  onSetVolume,
}: MusicViewProps) {
  const { t } = useTranslation();
  const player = activePlayer || players.find((p) => p.entity_id === selectedPlayerId) || players[0] || null;
  const isPlaying = player?.state === 'playing';

  // Track elapsed position locally for smooth progress bar
  const [position, setPosition] = useState(player?.media_position ?? 0);
  const animRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setPosition(player?.media_position ?? 0);
  }, [player?.media_position]);

  // Tick the position forward while playing
  useEffect(() => {
    if (animRef.current) clearInterval(animRef.current);
    if (!isPlaying) return;

    animRef.current = setInterval(() => {
      setPosition((prev) => prev + 1);
    }, 1000);

    return () => {
      if (animRef.current) clearInterval(animRef.current);
    };
  }, [isPlaying, player?.media_position]);

  const duration = player?.media_duration ?? 0;
  const progress = duration > 0 ? Math.min(position / duration, 1) : 0;

  const haUrl = getConfig().ha_url.replace(/\/$/, '');
  const artSrc = player?.entity_picture
    ? (player.entity_picture.startsWith('http')
      ? player.entity_picture
      : `${haUrl}${player.entity_picture}`)
    : null;

  // Fork: live radio has no tracks to skip and no length. The Spotify player can't play it,
  // so it goes to the chosen speaker, or the first real one.
  const station = stationByUrl(player?.media_content_id);
  const canPlayRadio = (p: MediaPlayer | null) => !!p && p.entity_id !== homeControl?.spotifyPlayer;
  const radioSpeaker = canPlayRadio(player) ? player : players.find(canPlayRadio) ?? null;

  const [showPlayerDropdown, setShowPlayerDropdown] = useState(false);

  return (
    <div className={`music-view${homeControl?.spotifyPlayer ? ' music-view--two-col' : ''}`}>
      {/* Fork: now playing on the left, the Spotify library on the right. */}
      <div className="music-now">
      {/* Player selector */}
      {players.length > 1 && (
        <div className="music-player-selector">
          <button
            type="button"
            className="music-player-selector-btn"
            onClick={() => setShowPlayerDropdown(!showPlayerDropdown)}
          >
            <span>{player?.friendly_name || t('music.selectPlayer')}</span>
            <ChevronDown size={16} />
          </button>
          {showPlayerDropdown && (
            <div className="music-player-dropdown">
              {players.map((p) => (
                <button
                  key={p.entity_id}
                  type="button"
                  className={`music-player-dropdown-item ${
                    p.entity_id === player?.entity_id ? 'music-player-dropdown-item--active' : ''
                  }`}
                  onClick={() => {
                    onSelectPlayer(p.entity_id);
                    setShowPlayerDropdown(false);
                  }}
                >
                  <span>{p.friendly_name}</span>
                  {p.state === 'playing' && (
                    <span className="music-player-dropdown-playing">{t('music.nowPlaying')}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {onPlayStation && radioSpeaker && (
        <div className="music-radio" role="group" aria-label={t('music.radio')}>
          {RADIO_STATIONS.map((s) => {
            const on = players.find((p) => p.state === 'playing' && p.media_content_id === s.url);
            return (
              <button
                key={s.id}
                type="button"
                className={`spotify-chip ${on ? 'spotify-chip--active' : ''}`}
                aria-pressed={!!on}
                onClick={() => (on ? onPause(on.entity_id) : onPlayStation(s, radioSpeaker.entity_id))}
              >
                <Radio size={18} strokeWidth={1.75} aria-hidden="true" />
                {s.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Album art */}
      <div className="music-art-container">
        {artSrc ? (
          <img
            className="music-art"
            src={artSrc}
            alt={player?.media_album_name || t('music.albumArt')}
          />
        ) : (
          <div className="music-art music-art--placeholder">
            <Volume2 size={64} strokeWidth={1} />
          </div>
        )}
      </div>

      {/* Track info */}
      <div className="music-track-info">
        <h2 className="music-track-title">
          {station?.name || player?.media_title || player?.app_name || t('music.nowPlaying')}
        </h2>
        <p className="music-track-artist">
          {player?.media_artist || ''}
        </p>
        {player?.media_album_name && (
          <p className="music-track-album">
            {player.media_album_name}
          </p>
        )}
      </div>

      {/* Progress bar */}
      {!station && <div className="music-progress">
        <span className="music-progress-time">{formatTime(position)}</span>
        <div className="music-progress-bar">
          <div
            className="music-progress-fill"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <span className="music-progress-time">{formatTime(duration)}</span>
      </div>}

      {/* Playback controls */}
      <div className="music-controls">
        <button
          type="button"
          className="music-control-btn"
          disabled={!!station}
          onClick={() => onPrevious(player?.entity_id)}
          aria-label={t('music.previousTrack')}
        >
          <SkipBack size={28} />
        </button>
        <button
          type="button"
          className="music-control-btn music-control-btn--play"
          onClick={() => (isPlaying ? onPause : onPlay)(player?.entity_id)}
          aria-label={isPlaying ? t('music.pause') : t('music.play')}
        >
          {isPlaying ? <Pause size={32} /> : <Play size={32} />}
        </button>
        <button
          type="button"
          className="music-control-btn"
          disabled={!!station}
          onClick={() => onNext(player?.entity_id)}
          aria-label={t('music.nextTrack')}
        >
          <SkipForward size={28} />
        </button>
      </div>

      {/* Volume slider */}
      <div className="music-volume">
        <button
          type="button"
          className="music-volume-btn"
          onClick={() =>
            onSetVolume(
              player?.is_volume_muted ? (player.volume_level || 0.5) : 0,
              player?.entity_id,
            )
          }
          aria-label={player?.is_volume_muted ? t('music.unmute') : t('music.mute')}
        >
          {player?.is_volume_muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
        <input
          type="range"
          className="music-volume-slider"
          min={0}
          max={1}
          step={0.02}
          value={player?.is_volume_muted ? 0 : (player?.volume_level ?? 0.5)}
          onChange={(e) => onSetVolume(parseFloat(e.target.value), player?.entity_id)}
          aria-label={t('music.volume')}
        />
      </div>

      </div>
      {homeControl && (
        <div className="music-library">
          <SpotifyPanel settings={homeControl} onPlayed={onSelectPlayer} />
        </div>
      )}
    </div>
  );
}
