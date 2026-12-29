import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { format } from 'date-fns';
import { withDeviceSession } from '../api/device-session';
import {
  normalizeScreenSaverMode,
  screenSaverModeShowsPhotos,
  type ScreenSaverMode,
} from '../display/screen-saver-mode';
import type { BeaconSettings } from '../hooks/useSettings';
import { usePhotos } from '../hooks/usePhotos';
import { useTranslation } from '../i18n';
import type { PhotoTransition } from '../types/photos';
import { LightsOffButton } from './home/LightsOffButton';

const POSITION_INTERVAL = 30_000; // move clock every 30s
const PHOTO_SOURCES = ['ha_media', 'local', 'google_photos'] as const;

type Phase = 'awake' | 'dim' | 'screensaver';

interface ScreenSaverProps {
  enabled?: boolean;
  dimTimeoutMin?: number;
  /** Minutes of inactivity before the screensaver. Defaults to 5, matching `screenSaverTimeout`. */
  screenSaverTimeoutMin?: number;
  /** Clock is the default so existing installs keep the floating clock. */
  mode?: ScreenSaverMode;
  photoDirectory?: string;
  photoInterval?: number;
  photoTransition?: PhotoTransition;
  /** Fork: called when the screensaver starts, so the app can go back to the dashboard. */
  onScreensaver?: () => void;
  /** Fork: the Home page's lights, for the Turn off button. Left out on Kid Display and for guests. */
  lights?: string[];
  showWeather?: boolean;
  weatherText?: string;
  /**
   * Wake immediately and stay awake. An intercom call sets this while it is
   * ringing, outgoing, or connected. Clearing it restarts the idle timer.
   */
  suppressed?: boolean;
}

type DisplayScreenSaverSettings = Pick<
  BeaconSettings,
  | 'screenSaverEnabled'
  | 'dimTimeout'
  | 'screenSaverTimeout'
  | 'screenSaverMode'
  | 'photoDirectory'
  | 'photoInterval'
  | 'photoTransition'
  | 'showWeatherOnPhotos'
>;

/** Same display settings on the main dashboard and on Kid Display. */
export function DisplayScreenSaver({
  settings,
  suppressed = false,
  weatherText,
}: {
  settings: DisplayScreenSaverSettings;
  suppressed?: boolean;
  /** Formatted current weather for the photo screensaver overlay. */
  weatherText?: string;
}) {
  return (
    <ScreenSaver
      enabled={settings.screenSaverEnabled}
      dimTimeoutMin={settings.dimTimeout}
      screenSaverTimeoutMin={settings.screenSaverTimeout}
      mode={settings.screenSaverMode}
      photoDirectory={settings.photoDirectory}
      photoInterval={settings.photoInterval}
      photoTransition={settings.photoTransition}
      showWeather={settings.showWeatherOnPhotos}
      weatherText={weatherText}
      suppressed={suppressed}
    />
  );
}

export function ScreenSaver({
  enabled = true,
  dimTimeoutMin = 5,
  screenSaverTimeoutMin = 5,
  mode = 'clock',
  photoDirectory,
  photoInterval = 30,
  photoTransition = 'fade',
  onScreensaver,
  lights,
  showWeather = false,
  weatherText,
  suppressed = false,
}: ScreenSaverProps) {
  const requestedMode = normalizeScreenSaverMode(mode);
  const [phase, setPhase] = useState<Phase>('awake');
  const [photoFallback, setPhotoFallback] = useState(false);
  const releasedSuppressionRef = useRef(false);
  const [now, setNow] = useState(new Date());
  const [position, setPosition] = useState({ x: 50, y: 50 });
  const lastActivityRef = useRef(Date.now());
  const phaseRef = useRef<Phase>('awake');
  phaseRef.current = phase;

  const dimAfterMs = dimTimeoutMin * 60 * 1000;
  const screenSaverAfterMs = screenSaverTimeoutMin * 60 * 1000;
  const photosRequested = screenSaverModeShowsPhotos(requestedMode);
  const showPhotos = phase === 'screensaver' && photosRequested && !photoFallback;
  const showClock = phase === 'screensaver' && (!showPhotos || requestedMode === 'photos_clock');

  const wake = useCallback(() => {
    lastActivityRef.current = Date.now();
    setPhase('awake');
  }, []);

  const onPhotosUnavailable = useCallback(() => {
    setPhotoFallback(true);
  }, []);

  useEffect(() => {
    setPhotoFallback(false);
  }, [requestedMode]);

  useEffect(() => {
    if (phase !== 'screensaver') setPhotoFallback(false);
  }, [phase]);

  const onScreensaverRef = useRef(onScreensaver);
  onScreensaverRef.current = onScreensaver;
  useEffect(() => {
    if (phase === 'screensaver') onScreensaverRef.current?.();
  }, [phase]);

  // Listen for user interaction globally.
  // Fork: while the dim or saver overlay is up, a touch must not wake from
  // here. Taking the overlay away on touchstart let the same tap land on
  // whatever was underneath (a touchscreen picks the tap's target when the
  // finger lifts). The overlay's own click wakes instead, and swallows the tap.
  // Touch also sends mouse events just before its click, so the mouse is
  // read from pointer events, which say what made them.
  useEffect(() => {
    const onActivity = (e: Event) => {
      if (phaseRef.current !== 'awake') {
        const pointerType = (e as PointerEvent).pointerType;
        const mouseMove = e.type === 'pointermove' && pointerType !== 'touch' && pointerType !== 'pen';
        if (!mouseMove && e.type !== 'keydown') return;
      }
      wake();
    };
    const events = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
    };
  }, [wake]);

  // Fork: a long press or a swipe on the overlay sends no click, so wake on those too.
  const overlayWake = {
    onClick: (e: { stopPropagation: () => void }) => { e.stopPropagation(); wake(); },
    onPointerCancel: wake,
    onContextMenu: (e: { preventDefault: () => void }) => { e.preventDefault(); wake(); },
  };

  // Idle timer — check every 10 seconds
  useEffect(() => {
    if (!enabled || suppressed) return;

    const check = () => {
      const idle = Date.now() - lastActivityRef.current;
      if (idle >= screenSaverAfterMs) {
        setPhase('screensaver');
      } else if (idle >= dimAfterMs) {
        setPhase('dim');
      }
    };

    const interval = setInterval(check, 10_000);
    return () => clearInterval(interval);
  }, [enabled, suppressed, dimAfterMs, screenSaverAfterMs]);

  // Wake before paint so a call does not flash the saver. Clearing the hold
  // restarts the idle window; a long call must not count as idle time.
  useLayoutEffect(() => {
    if (!enabled) {
      setPhase('awake');
      return;
    }
    if (suppressed) {
      lastActivityRef.current = Date.now();
      setPhase('awake');
      releasedSuppressionRef.current = true;
      return;
    }
    if (releasedSuppressionRef.current) {
      lastActivityRef.current = Date.now();
      setPhase('awake');
      releasedSuppressionRef.current = false;
    }
  }, [enabled, suppressed]);

  // Clock tick for screensaver
  useEffect(() => {
    if (!showClock) return;
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, [showClock]);

  // Fork: keep the clock above the Turn off button in the bottom corner.
  const clockRange = lights?.length ? 58 : 70;

  // Move screensaver clock position periodically to prevent burn-in
  useEffect(() => {
    if (!showClock) return;

    const move = () => {
      setPosition({
        x: 15 + Math.random() * 70, // 15%–85%
        y: 15 + Math.random() * clockRange,
      });
    };

    move(); // initial position
    const interval = setInterval(move, POSITION_INTERVAL);
    return () => clearInterval(interval);
  }, [showClock, clockRange]);

  if (!enabled || phase === 'awake') return null;

  if (phase === 'dim') {
    return <div className="screensaver-dim" data-testid="screensaver-dim" {...overlayWake} />;
  }

  const visibleMode = showPhotos ? requestedMode : 'clock';
  const photoWeather = visibleMode === 'photos_clock' && showWeather && weatherText;

  return (
    <div
      className="screensaver-overlay"
      data-testid="screensaver-overlay"
      data-screensaver-mode={visibleMode}
      {...overlayWake}
    >
      {showPhotos && (
        <ScreenSaverSlideshow
          photoDirectory={photoDirectory}
          intervalSeconds={photoInterval}
          transition={photoTransition}
          onUnavailable={onPhotosUnavailable}
        />
      )}
      {showClock && (
        <div
          className={`screensaver-clock${photoWeather ? ' screensaver-clock--weather' : ''}`}
          data-testid="screensaver-clock"
          style={{
            left: `${position.x}%`,
            top: `${position.y}%`,
            // Move within the space left after accounting for the entire clock and weather.
            transform: photoWeather ? `translate(-${position.x}%, -${position.y}%)` : undefined,
          }}
        >
          <div className="screensaver-time">{format(now, 'h:mm')}</div>
          <div className="screensaver-date">{format(now, 'EEEE, MMMM d')}</div>
          {photoWeather && <div className="photo-frame-weather">{photoWeather}</div>}
        </div>
      )}
      {lights && lights.length > 0 && <LightsOffButton lights={lights} />}
    </div>
  );
}

function ScreenSaverSlideshow({
  photoDirectory,
  intervalSeconds,
  transition,
  onUnavailable,
}: {
  photoDirectory?: string;
  intervalSeconds: number;
  transition: PhotoTransition;
  onUnavailable: () => void;
}) {
  const { t } = useTranslation();
  const { currentPhoto, photoCount, loading } = usePhotos(
    [...PHOTO_SOURCES],
    intervalSeconds,
    photoDirectory,
  );

  useEffect(() => {
    if (loading || photoCount > 0) return;
    onUnavailable();
  }, [loading, photoCount, onUnavailable]);

  if (!currentPhoto) return null;

  const src = withDeviceSession(currentPhoto.url);
  const motion = transition === 'slide' ? 'slide' : 'fade';

  return (
    <div
      key={currentPhoto.url}
      className={`screensaver-photo screensaver-photo--${motion}`}
      data-testid="screensaver-photo"
    >
      <img src={src} alt={currentPhoto.caption || t('photoFrame.photoAlt')} />
    </div>
  );
}
