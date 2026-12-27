import { stationByUrl } from '../../lib/radio.cjs';
import { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MediaPlayer } from '../types/music';
import { useTranslation } from '../i18n';
import { showNowPlayingBar } from '../display/now-playing';

interface NowPlayingBarProps {
  player: MediaPlayer | null;
  onPlay: () => void;
  onPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSetVolume: (level: number) => void;
  onExpand?: () => void;
}

/** The bar App mounts on every view except Music and Photos. */
export function PersistentNowPlaying({
  hiddenTabs,
  activeView,
  pausedHere,
  player,
  onPlay,
  onPause,
  onNext,
  onPrevious,
  onSetVolume,
  onExpand,
}: NowPlayingBarProps & {
  hiddenTabs: readonly string[];
  activeView: string;
  pausedHere?: boolean;
}) {
  if (!showNowPlayingBar({ hiddenTabs, activeView, playerState: player?.state, pausedHere })) {
    return null;
  }
  return (
    <NowPlayingBar
      player={player}
      onPlay={onPlay}
      onPause={onPause}
      onNext={onNext}
      onPrevious={onPrevious}
      onSetVolume={onSetVolume}
      onExpand={onExpand}
    />
  );
}

export function NowPlayingBar({
  player,
  onPlay,
  onPause,
  onNext,
  onPrevious,
  onSetVolume,
  onExpand,
}: NowPlayingBarProps) {
  const { t } = useTranslation();
  // Local progress tracking
  const [position, setPosition] = useState(player?.media_position ?? 0);
  const animRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setPosition(player?.media_position ?? 0);
  }, [player?.media_position]);

  useEffect(() => {
    if (animRef.current) clearInterval(animRef.current);
    if (player?.state !== 'playing') return;
    animRef.current = setInterval(() => setPosition((prev) => prev + 1), 1000);
    return () => { if (animRef.current) clearInterval(animRef.current); };
  }, [player?.state, player?.media_position]);

  if (!player || (player.state !== 'playing' && player.state !== 'paused')) {
    return null;
  }

  const isPlaying = player.state === 'playing';
  const duration = player.media_duration ?? 0;
  const progressPct = duration > 0 ? Math.min(position / duration, 1) * 100 : 0;

  return (
    <div className="now-playing-bar" role="region" aria-label={t('music.nowPlaying')}>
      {/* Thin progress bar across the top */}
      {duration > 0 && (
        <div className="now-playing-progress">
          <div className="now-playing-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      )}
      {/* Fork: title and artist only, no album art. Tap to open Music. */}
      <button
        type="button"
        className="now-playing-info"
        onClick={onExpand}
        aria-label={t('music.openMusicView')}
      >
        <div className="now-playing-text">
          <span className="now-playing-title">
            {stationByUrl(player.media_content_id)?.name || player.media_title || player.app_name || player.friendly_name}
          </span>
          <span className="now-playing-artist">
            {player.media_artist || player.friendly_name}
          </span>
        </div>
      </button>

      {/* Controls */}
      <div className="now-playing-controls">
        <button
          type="button"
          className="now-playing-btn"
          onClick={onPrevious}
          aria-label={t('music.previousTrack')}
        >
          <SkipBack size={18} />
        </button>
        <button
          type="button"
          className="now-playing-btn now-playing-btn--play"
          onClick={isPlaying ? onPause : onPlay}
          aria-label={isPlaying ? t('music.pause') : t('music.play')}
        >
          {isPlaying ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <button
          type="button"
          className="now-playing-btn"
          onClick={onNext}
          aria-label={t('music.nextTrack')}
        >
          <SkipForward size={18} />
        </button>
      </div>

      {/* Volume */}
      <div className="now-playing-volume">
        <button
          type="button"
          className="now-playing-btn"
          onClick={() => onSetVolume(player.is_volume_muted ? (player.volume_level || 0.5) : 0)}
          aria-label={player.is_volume_muted ? t('music.unmute') : t('music.mute')}
        >
          {player.is_volume_muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <input
          type="range"
          className="now-playing-volume-slider"
          min={0}
          max={1}
          step={0.02}
          value={player.is_volume_muted ? 0 : (player.volume_level ?? 0.5)}
          onChange={(e) => onSetVolume(parseFloat(e.target.value))}
          aria-label={t('music.volume')}
        />
      </div>
    </div>
  );
}
