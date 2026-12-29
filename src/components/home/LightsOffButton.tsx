/**
 * Fork: "3 lights on · Turn off" in the corner of the screensaver. Hidden
 * when every light picked for the Home page is off. Tapping it leaves the
 * screensaver up; the rest of the overlay still only wakes the screen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { callHaService, getAllEntityStates, hasToken } from '../../api/ha-rest';
import { lightsOffCalls, lightsOn } from '../../home-control/lights-off';
import { useTranslation } from '../../i18n';

const POLL_MS = 15_000;
/** Zigbee and Matter lights take a moment to report back. */
const SETTLE_MS = 2_000;

export function LightsOffButton({ lights }: { lights: string[] }) {
  const { t } = useTranslation();
  const key = lights.join('|');
  const [on, setOn] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Only a tap that started here counts. The night clock covers this button
  // and goes away on touchstart, so the end of that tap could land on it.
  const pressed = useRef(false);

  const read = useCallback(async () => {
    const states = await getAllEntityStates();
    if (alive.current && states.length > 0) setOn(lightsOn(key ? key.split('|') : [], states));
  }, [key]);

  useEffect(() => {
    alive.current = true;
    if (!key || !hasToken()) return undefined;
    void read();
    const timer = setInterval(() => { void read(); }, POLL_MS);
    return () => {
      alive.current = false;
      clearInterval(timer);
      if (settle.current) clearTimeout(settle.current);
    };
  }, [key, read]);

  if (on.length === 0) return null;

  const turnOff = async () => {
    setBusy(true);
    setFailed(false);
    const results = await Promise.allSettled(lightsOffCalls(on).map(({ domain, entityIds }) => (
      callHaService(domain, 'turn_off', { entity_id: entityIds })
    )));
    if (!alive.current) return;
    setFailed(results.some((result) => result.status === 'rejected'));
    settle.current = setTimeout(() => {
      void read().finally(() => { if (alive.current) setBusy(false); });
    }, SETTLE_MS);
  };

  const count = on.length === 1 ? t('lightsOff.one') : t('lightsOff.many', { n: on.length });
  return (
    <button
      type="button"
      className="screensaver-lights"
      disabled={busy}
      onPointerDown={() => { pressed.current = true; }}
      onClick={(event) => {
        if (!pressed.current) return;
        pressed.current = false;
        event.stopPropagation();
        void turnOff();
      }}
    >
      <Lightbulb size={22} strokeWidth={1.75} aria-hidden="true" />
      <span>{failed && !busy ? t('door.failed') : count}</span>
      <strong>{busy ? t('lightsOff.busy') : t('lightsOff.turnOff')}</strong>
    </button>
  );
}
