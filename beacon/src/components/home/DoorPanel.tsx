/**
 * Fork: the front door – lock state, door sensor and a Lock button. Beacon
 * can lock the door but never unlock it: the hub can be reached from
 * outside, so unlocking stays with the keypad, tag and Yale app.
 */
import { DoorClosed, DoorOpen, Lock, LockOpen, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../../i18n';
import type { DoorStatus } from '../../home-control/door';

export function minutesText(ms: number, t: ReturnType<typeof useTranslation>['t']): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return t('door.justNow');
  if (minutes < 60) return t('door.minutes', { n: minutes });
  return t('door.hours', { n: Math.floor(minutes / 60) });
}

export function DoorPanel({ status, compact = false, onLock }: {
  status: DoorStatus;
  compact?: boolean;
  onLock: () => void;
}) {
  const { t } = useTranslation();

  const locked = status.lock === 'locked';
  const lockLabel = status.lock === 'jammed' ? t('door.jammed')
    : status.lock === 'locking' ? t('door.locking')
      : status.lock === 'unlocking' ? t('door.unlocking')
        : locked ? t('door.locked')
          : status.lock === 'unlocked' ? t('door.unlocked') : t('door.unknown');
  const doorLabel = status.open === null ? null
    : status.open ? t('door.openFor', { time: minutesText(status.openFor, t) }) : t('door.shut');
  const canLock = status.lock === 'unlocked' && status.open !== true;

  const LockIcon = status.lock === 'jammed' ? TriangleAlert : locked ? Lock : LockOpen;
  const tone = status.lock === 'jammed' || status.open ? 'alert' : locked ? 'ok' : 'warn';

  if (compact) {
    return (
      <div className={`home-door home-door--compact home-door--${tone}`}>
        <LockIcon size={20} strokeWidth={1.75} />
        <span className="home-door-compact-text">
          {lockLabel}{doorLabel ? ` · ${doorLabel}` : ''}
        </span>
        {canLock && (
          <button type="button" className="home-door-btn home-door-btn--small" onClick={onLock}>{t('door.lock')}</button>
        )}
      </div>
    );
  }

  return (
    <div className={`home-door home-door--${tone}`}>
      <div className="home-door-state">
        <span className="home-door-icon"><LockIcon size={32} strokeWidth={1.75} /></span>
        <div className="home-door-text">
          <span className="home-door-lock">{lockLabel}</span>
          {doorLabel && (
            <span className="home-door-sub">
              {status.open ? <DoorOpen size={16} /> : <DoorClosed size={16} />} {doorLabel}
            </span>
          )}
        </div>
        {status.lock === 'unlocked' && (
          <button type="button" className="home-door-btn home-door-btn--end" onClick={onLock} disabled={!canLock}>
            <Lock size={18} /> {status.open ? t('door.shutFirst') : t('door.lock')}
          </button>
        )}
      </div>
    </div>
  );
}
