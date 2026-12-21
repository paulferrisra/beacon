import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlarmClock, Timer as TimerIcon } from 'lucide-react';
import { useTranslation } from '../i18n';
import {
  formatTimerMs,
  remainingOf,
  type CountdownTimer,
} from '../timer/model';
import { useTimers } from '../timer/TimerProvider';

interface ActiveTimerChipProps {
  /** Countdown chip for timers that are still running. Hidden on the Timer view. */
  showRunning: boolean;
  onOpen: () => void;
}

function soonestRunning(timers: CountdownTimer[], now: number): CountdownTimer | null {
  let best: CountdownTimer | null = null;
  let bestRemaining = Infinity;
  for (const timer of timers) {
    if (timer.status !== 'running') continue;
    const remaining = remainingOf(timer, now);
    if (remaining < bestRemaining) {
      best = timer;
      bestRemaining = remaining;
    }
  }
  return best;
}

/** Fork: extra time offered on the alert, in minutes. */
const MORE_MINUTES = [1, 3, 5, 10];

/**
 * Fork: a finished timer takes over the screen, flashing, on every view, so
 * it can't be missed by someone who doesn't hear the alarm. Stop silences
 * every finished timer; a single timer can also run on for a few minutes.
 */
function TimerAlert({ finished }: { finished: CountdownTimer[] }) {
  const { t } = useTranslation();
  const { dismissFinished, adjustTimer } = useTimers();
  const stopRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { stopRef.current?.focus(); }, []);
  const one = finished.length === 1;
  return createPortal(
    <div className="timer-alert" role="alertdialog" aria-modal="true" aria-label={one ? t('timer.chipDoneOne', { name: finished[0].name }) : t('timer.chipDoneMany', { count: finished.length })}>
      <AlarmClock className="timer-alert-icon" size={120} strokeWidth={1.75} aria-hidden="true" />
      <div className="timer-alert-names">
        {finished.slice(0, 4).map((timer) => <p key={timer.id}>{timer.name}</p>)}
      </div>
      <p className="timer-alert-done">{one ? t('timer.alertDone') : t('timer.chipDoneMany', { count: finished.length })}</p>
      <button ref={stopRef} type="button" className="timer-alert-stop" onClick={dismissFinished}>{t('timer.alertStop')}</button>
      {one && (
        <div className="timer-alert-more-row" role="group" aria-label={t('timer.alertMoreLabel')}>
          {MORE_MINUTES.map((n) => (
            <button key={n} type="button" className="timer-alert-more" onClick={() => adjustTimer(finished[0].id, n * 60_000)}>
              {t('timer.alertMore', { n })}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}

/**
 * Compact countdown shown on every view except Timer.
 * Fork: a finished timer shows the full-screen alert instead.
 */
export function ActiveTimerChip({ showRunning, onOpen }: ActiveTimerChipProps) {
  const { t } = useTranslation();
  const { timers, now } = useTimers();
  const finished = timers.filter((timer) => timer.status === 'finished');
  const running = timers.filter((timer) => timer.status === 'running');

  if (finished.length > 0) return <TimerAlert finished={finished} />;

  if (!showRunning || running.length === 0) return null;

  const next = soonestRunning(running, now) ?? running[0];
  const time = formatTimerMs(remainingOf(next, now), 'up');
  const label = running.length === 1
    ? t('timer.chipRunningOne', { name: next.name, time })
    : t('timer.chipRunningMany', { count: running.length, time });

  return (
    <div className="timer-chip-wrap">
      <button
        type="button"
        className="timer-chip"
        onClick={onOpen}
        aria-label={t('timer.chipOpen', { label })}
      >
        <TimerIcon size={16} aria-hidden="true" />
        <span className="timer-chip-text">{label}</span>
      </button>
    </div>
  );
}
