/**
 * Fork: a banner on every page when the front door has been open for ten
 * minutes or the lock is jammed. Polls only the door's own entities.
 */
import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { getEntityState, hasToken } from '../../api/ha-rest';
import { useTranslation } from '../../i18n';
import { doorStatus, type DoorStatus } from '../../home-control/door';
import type { HomeControlSettings } from '../../home-control/settings';
import type { HaState } from '../../home-control/useHomeControl';
import { minutesText } from './DoorPanel';

const POLL_MS = 20_000;

export function DoorAlert({ settings, onOpen }: { settings: HomeControlSettings; onOpen: () => void }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<DoorStatus | null>(null);
  const { lock, doorSensor } = settings;

  useEffect(() => {
    if (!hasToken() || (!lock && !doorSensor)) {
      setStatus(null);
      return undefined;
    }
    let alive = true;
    const read = async () => {
      const [l, d] = await Promise.all([
        lock ? getEntityState(lock) : Promise.resolve(null),
        doorSensor ? getEntityState(doorSensor) : Promise.resolve(null),
      ]);
      if (alive) setStatus(doorStatus((l as HaState | null) ?? undefined, (d as HaState | null) ?? undefined, Date.now()));
    };
    void read();
    const timer = setInterval(read, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [lock, doorSensor]);

  if (!status?.alert) return null;
  const text = status.alert === 'jammed'
    ? t('door.alertJammed')
    : t('door.alertOpen', { time: minutesText(status.openFor, t) });
  return (
    <button type="button" className="door-alert" role="alert" onClick={onOpen}>
      <TriangleAlert size={22} /> {text}
    </button>
  );
}
