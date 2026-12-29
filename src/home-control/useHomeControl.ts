import { useCallback, useEffect, useMemo, useState } from 'react';
import { callHaService, getAllEntityStates, getEntityState, haFetch } from '../api/ha-rest';
import { homeControlEntities, type HomeControlSettings } from './settings';
import type { VacuumAction } from './vacuum';

export interface HaState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  /** ISO time the state last changed (Home Assistant sends it with every state). */
  last_changed?: string;
}

const POLL_MS = 10_000;
/** Past this many, one request for everything is cheaper than one each. */
const BULK_FROM = 5;

/** Times follow Home Assistant's time zone, not the browser's. */
function useHaTimeZone(): string | undefined {
  const [zone, setZone] = useState<string | undefined>();
  useEffect(() => {
    haFetch('/api/config')
      .then((config) => {
        const value = (config as { time_zone?: unknown } | null)?.time_zone;
        if (typeof value === 'string') setZone(value);
      })
      .catch(() => undefined);
  }, []);
  return zone;
}

/**
 * State and actions for the Home tab and the dashboard Home card. Polls the
 * picked entities every 10 s; each action refreshes shortly after.
 */
export function useHomeControl(settings: HomeControlSettings) {
  const entities = useMemo(() => homeControlEntities(settings), [settings]);
  const key = entities.join('|');
  const [states, setStates] = useState<Record<string, HaState>>({});
  const [now, setNow] = useState(() => Date.now());
  const timeZone = useHaTimeZone();

  const refresh = useCallback(async () => {
    const ids = key ? key.split('|') : [];
    const rows: Array<HaState | null> = ids.length >= BULK_FROM
      ? (await getAllEntityStates()).filter((row) => ids.includes(row.entity_id))
      : await Promise.all(ids.map((id) => getEntityState(id)));
    const next: Record<string, HaState> = {};
    rows.forEach((row) => {
      if (row) next[row.entity_id] = row;
    });
    setStates(next);
  }, [key]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = useMemo(() => {
    const fmt = new Intl.DateTimeFormat('sv-SE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone });
    return (ms: number) => fmt.format(new Date(ms));
  }, [timeZone]);

  /** 0 turns the light off; anything else sets brightness in percent. */
  const setBrightness = useCallback(async (entityId: string, percent: number) => {
    setStates((prev) => {
      const row = prev[entityId];
      if (!row) return prev;
      const on = percent > 0;
      return {
        ...prev,
        [entityId]: {
          ...row,
          state: on ? 'on' : 'off',
          attributes: { ...row.attributes, brightness: on ? Math.round((percent / 100) * 255) : row.attributes?.brightness },
        },
      };
    });
    try {
      if (percent <= 0) await callHaService('light', 'turn_off', { entity_id: entityId });
      else await callHaService('light', 'turn_on', { entity_id: entityId, brightness_pct: Math.min(100, Math.round(percent)) });
    } finally {
      setTimeout(refresh, 600);
    }
  }, [refresh]);

  const toggleLight = useCallback(async (entityId: string) => {
    setStates((prev) => {
      const row = prev[entityId];
      if (!row) return prev;
      return { ...prev, [entityId]: { ...row, state: row.state === 'on' ? 'off' : 'on' } };
    });
    try {
      await callHaService(entityId.split('.')[0], 'toggle', { entity_id: entityId });
    } finally {
      setTimeout(refresh, 600);
    }
  }, [refresh]);

  const activateScene = useCallback(async (entityId: string) => {
    try {
      await callHaService('scene', 'turn_on', { entity_id: entityId });
    } finally {
      setTimeout(refresh, 800);
    }
  }, [refresh]);

  const setTarget = useCallback(async (value: number) => {
    const id = settings.heatingTarget;
    if (!id) return;
    try {
      await callHaService(id.split('.')[0], 'set_value', { entity_id: id, value });
    } finally {
      setTimeout(refresh, 600);
    }
  }, [refresh, settings.heatingTarget]);

  /** Fork: lock the front door. There is deliberately no unlock. */
  const lockDoor = useCallback(async () => {
    const id = settings.lock;
    if (!id) return;
    setStates((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], state: 'locking' } } : prev));
    try {
      await callHaService('lock', 'lock', { entity_id: id });
    } finally {
      setTimeout(refresh, 1500);
    }
  }, [refresh, settings.lock]);

  /**
   * Fork: Goodnight. Checks the door is shut (a fresh read), locks it and runs
   * the Goodnight scene. Heating is left alone: PumpSteer often stores heat
   * overnight when power is cheap.
   */
  const goodnight = useCallback(async (): Promise<'done' | 'open'> => {
    if (settings.doorSensor) {
      const door = await getEntityState(settings.doorSensor);
      if (door?.state === 'on') return 'open';
    }
    try {
      if (settings.lock) await callHaService('lock', 'lock', { entity_id: settings.lock });
      if (settings.goodnightScene) await callHaService('scene', 'turn_on', { entity_id: settings.goodnightScene });
    } finally {
      setTimeout(refresh, 1500);
    }
    return 'done';
  }, [refresh, settings.doorSensor, settings.lock, settings.goodnightScene]);

  /** Fork: start, pause or dock the robot vacuum. */
  const vacuumDo = useCallback(async (action: VacuumAction) => {
    const id = settings.vacuum;
    if (!id) return;
    try {
      await callHaService('vacuum', action, { entity_id: id });
    } finally {
      setTimeout(refresh, 1500);
    }
  }, [refresh, settings.vacuum]);

  return {
    entities,
    states,
    refresh,
    lockDoor,
    goodnight,
    now,
    formatTime,
    toggleLight,
    setBrightness,
    activateScene,
    setTarget,
    vacuumDo,
  };
}
