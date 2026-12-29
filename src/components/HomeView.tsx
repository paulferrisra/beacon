import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Bot, DoorClosed, Lightbulb, LightbulbOff, Minus, Moon, Plus, Sparkles, Thermometer, Zap } from 'lucide-react';
import { hasToken } from '../api/ha-rest';
import { useTranslation } from '../i18n';
import type { HomeControlSettings } from '../home-control/settings';
import { useHomeControl, type HaState } from '../home-control/useHomeControl';
import {
  bestDelay,
  currentSlot,
  parsePriceSlots,
  priceLevel,
  type DelayAdvice,
  type PriceSlot,
} from '../home-control/prices';
import { doorStatus, heatingStatus } from '../home-control/door';
import { vacuumStatus } from '../home-control/vacuum';
import { PeopleToday } from './home/PeopleToday';
import { DoorPanel } from './home/DoorPanel';
import { HeatingStatusLine } from './home/HeatingStatusLine';
import { VacuumPanel } from './home/VacuumPanel';

function friendlyName(state: HaState | undefined, fallback: string): string {
  const name = state?.attributes.friendly_name;
  return typeof name === 'string' && name.trim() ? name : fallback;
}

function numberAttr(state: HaState | undefined, key: string, fallback: number): number {
  const raw = state?.attributes[key];
  const value = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function formatTemp(value: number, locale: string): string {
  return value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatHours(minutes: number): string {
  const hours = minutes / 60;
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
}

// ---------------------------------------------------------------------------
// Heating
// ---------------------------------------------------------------------------

export function HeatingPanel({
  indoor,
  target,
  compact = false,
  readOnly = false,
  onSetTarget,
}: {
  indoor: HaState | undefined;
  target: HaState | undefined;
  compact?: boolean;
  /** Card mode: show the temperature only, no stepper. */
  readOnly?: boolean;
  onSetTarget: (value: number) => void;
}) {
  const { t, lang } = useTranslation();
  const [pending, setPending] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const step = numberAttr(target, 'step', 0.5);
  const min = numberAttr(target, 'min', 16);
  const max = numberAttr(target, 'max', 27);
  const current = target ? Number(target.state) : NaN;
  const shown = pending ?? current;
  const indoorValue = indoor ? Number(indoor.state) : NaN;

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // Drop the local value once Home Assistant reports it back.
  useEffect(() => {
    if (pending !== null && Math.abs(current - pending) < 1e-6) setPending(null);
  }, [current, pending]);

  if (!indoor && !target) return null;

  const nudge = (direction: 1 | -1) => {
    if (!Number.isFinite(shown)) return;
    const next = Math.min(max, Math.max(min, Math.round((shown + direction * step) / step) * step));
    setPending(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onSetTarget(next), 700);
  };

  if (readOnly) {
    return (
      <div className="home-heating home-heating--readonly">
        <Thermometer size={22} strokeWidth={1.75} />
        <span className="home-heating-value">
          {Number.isFinite(indoorValue) ? `${formatTemp(indoorValue, lang)}°` : '–'}
        </span>
        <span className="home-heating-label">
          {t('home.indoor')}
          {Number.isFinite(current) && ` · ${t('home.wantedShort', { temp: formatTemp(current, lang) })}`}
        </span>
      </div>
    );
  }

  return (
    <div className={`home-heating ${compact ? 'home-heating--compact' : ''}`}>
      <div className="home-heating-now">
        <span className="home-heating-label">{t('home.indoor')}</span>
        <span className="home-heating-value">
          {Number.isFinite(indoorValue) ? `${formatTemp(indoorValue, lang)}°` : '–'}
        </span>
      </div>
      {target && (
        <div className="home-heating-target">
          <span className="home-heating-label">{t('home.target')}</span>
          <div className="home-heating-stepper">
            <button
              type="button"
              className="home-step"
              aria-label={t('home.lower')}
              disabled={!Number.isFinite(shown) || shown <= min}
              onClick={() => nudge(-1)}
            >
              <Minus size={compact ? 20 : 26} />
            </button>
            <span className={`home-heating-setpoint ${pending !== null ? 'home-heating-setpoint--pending' : ''}`}>
              {Number.isFinite(shown) ? `${formatTemp(shown, lang)}°` : '–'}
            </span>
            <button
              type="button"
              className="home-step"
              aria-label={t('home.raise')}
              disabled={!Number.isFinite(shown) || shown >= max}
              onClick={() => nudge(1)}
            >
              <Plus size={compact ? 20 : 26} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lights and scenes
// ---------------------------------------------------------------------------

export function SceneButtons({
  scenes,
  states,
  onScene,
  onGoodnight,
}: {
  scenes: string[];
  states: Record<string, HaState>;
  onScene: (entityId: string) => void;
  /** Fork: Goodnight – checks the front door is shut, locks it, runs the Goodnight scene. */
  onGoodnight?: () => Promise<'done' | 'open'>;
}) {
  const { t } = useTranslation();
  const [flash, setFlash] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  if (scenes.length === 0 && !onGoodnight) return null;

  const goodnight = async () => {
    if (!onGoodnight) return;
    setFlash('goodnight');
    let text: string;
    try {
      text = (await onGoodnight()) === 'open' ? t('door.shutFirstGoodnight') : t('door.goodnightDone');
    } catch {
      text = t('door.failed');
    }
    setNote(text);
    setTimeout(() => {
      setNote(null);
      setFlash((current) => (current === 'goodnight' ? null : current));
    }, 3000);
  };

  return (
    <div className="home-scenes">
      {onGoodnight && (
        <button
          type="button"
          className={`home-scene home-scene--goodnight ${flash === 'goodnight' ? 'home-scene--active' : ''}`}
          onClick={goodnight}
        >
          <Moon size={16} strokeWidth={1.75} />
          {t('door.goodnight')}
        </button>
      )}
      {scenes.map((id) => (
        <button
          key={id}
          type="button"
          className={`home-scene ${flash === id ? 'home-scene--active' : ''}`}
          onClick={() => {
            onScene(id);
            setFlash(id);
            setTimeout(() => setFlash((current) => (current === id ? null : current)), 1500);
          }}
        >
          <Sparkles size={16} strokeWidth={1.75} />
          {friendlyName(states[id], id.split('.')[1])}
        </button>
      ))}
      {note && <span className="home-scenes-note" role="status">{note}</span>}
    </div>
  );
}

/** Lights that report a dimmable colour mode. Switches and on/off lights can't dim. */
function canDim(id: string, state: HaState | undefined): boolean {
  if (!id.startsWith('light.') || !state) return false;
  const modes = state.attributes?.supported_color_modes;
  if (!Array.isArray(modes)) return typeof state.attributes?.brightness === 'number';
  return modes.some((mode) => mode !== 'onoff');
}

/** Fork: how far a finger moves sideways before a tap becomes a brightness drag. */
const DRAG_START_PX = 12;

/** Brightness for a finger at `x` across a tile: 0 at the left edge, 100 at the right, in steps of 5. */
export function dragPercent(x: number, left: number, width: number): number {
  if (width <= 0) return 0;
  const raw = ((x - left) / width) * 100;
  return Math.min(100, Math.max(0, Math.round(raw / 5) * 5));
}

/**
 * Tap toggles. Drag sideways across a dimmable light to set its brightness:
 * the fill follows your finger and the light changes when you let go.
 * No hold-to-open slider: it popped up mid-drag on the frame.
 */
export function LightTiles({
  lights,
  states,
  onToggle,
  onDim,
  compact = false,
}: {
  lights: string[];
  states: Record<string, HaState>;
  onToggle: (entityId: string) => void;
  onDim?: (entityId: string, percent: number) => void;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [drag, setDrag] = useState<{ id: string; percent: number } | null>(null);
  const held = useRef(false);
  const press = useRef<{ id: string; x: number; y: number; dragging: boolean; percent: number } | null>(null);

  if (lights.length === 0) return null;
  return (
    <>
      <div className={`home-light-grid ${compact ? 'home-light-grid--compact' : ''}`}>
        {lights.map((id) => {
          const state = states[id];
          const on = state?.state === 'on';
          const unavailable = !state || state.state === 'unavailable';
          const brightness = numberAttr(state, 'brightness', 0);
          const dimmable = !!onDim && canDim(id, state);
          const name = friendlyName(state, id.split('.')[1]);
          const dragging = drag?.id === id;
          const percent = dragging
            ? drag.percent
            : on ? (brightness > 0 ? Math.max(4, Math.round((brightness / 255) * 100)) : 100) : 0;
          return (
            <button
              key={id}
              type="button"
              className={`home-light ${(dragging ? drag.percent > 0 : on) ? 'home-light--on' : ''}${dimmable ? ' home-light--dimmable' : ''}${dragging ? ' home-light--dragging' : ''}`}
              // Brightness shows as the fill across a lit tile.
              style={{ '--level': `${percent}%` } as CSSProperties}
              disabled={unavailable}
              aria-pressed={on}
              aria-label={name}
              onPointerDown={(event) => {
                held.current = false;
                press.current = { id, x: event.clientX, y: event.clientY, dragging: false, percent: 0 };
              }}
              onPointerMove={(event) => {
                const current = press.current;
                if (!dimmable || !current || current.id !== id) return;
                if (!current.dragging) {
                  const dx = Math.abs(event.clientX - current.x);
                  const dy = Math.abs(event.clientY - current.y);
                  if (dx < DRAG_START_PX || dx < dy) return;
                  current.dragging = true;
                  try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
                }
                const rect = event.currentTarget.getBoundingClientRect();
                current.percent = dragPercent(event.clientX, rect.left, rect.width);
                setDrag({ id, percent: current.percent });
              }}
              onPointerUp={() => {
                const current = press.current;
                if (current?.dragging && current.id === id && onDim) {
                  held.current = true;
                  onDim(id, current.percent);
                }
                press.current = null;
                setDrag(null);
              }}
              onPointerCancel={() => {
                press.current = null;
                setDrag(null);
              }}
              onContextMenu={(event) => {
                if (dimmable) event.preventDefault();
              }}
              onClick={() => {
                if (held.current) {
                  held.current = false;
                  return;
                }
                onToggle(id);
              }}
            >
              {(dragging ? drag.percent > 0 : on) ? <Lightbulb size={compact ? 18 : 24} strokeWidth={1.75} /> : <LightbulbOff size={compact ? 18 : 24} strokeWidth={1.5} />}
              <span className="home-light-name">{name}</span>
              {compact && dimmable && (dragging || (on && brightness > 0)) && (
                <span className="home-light-level">{dragging ? (drag.percent === 0 ? t('home.off') : `${drag.percent}%`) : `${Math.round((brightness / 255) * 100)}%`}</span>
              )}
              {!compact && (
                <span className="home-light-state">
                  {dragging
                    ? (drag.percent === 0 ? t('home.off') : `${drag.percent}%`)
                    : unavailable
                    ? t('home.unavailable')
                    : on
                      ? (dimmable && brightness > 0 ? `${t('home.on')} · ${Math.round((brightness / 255) * 100)}%` : t('home.on'))
                      : t('home.off')}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Electricity
// ---------------------------------------------------------------------------

/**
 * One calm line for the price over time: a step line (prices hold for each
 * slice) with a soft fill, a dot for now, and the first run window shaded.
 * Time labels are HTML so they don't stretch with the SVG.
 */
function PriceChart({
  slots,
  now,
  highlight,
  formatTime,
  compact,
}: {
  slots: PriceSlot[];
  now: number;
  highlight: DelayAdvice | null;
  formatTime: (ms: number) => string;
  compact: boolean;
}) {
  const { t } = useTranslation();
  const width = 1000;
  const height = 100;
  const pad = 6;
  const from = slots[0].start;
  const to = slots[slots.length - 1].end;
  const x = (ms: number) => ((ms - from) / (to - from)) * width;
  const maxOre = Math.max(10, ...slots.map((s) => s.ore));
  const minOre = Math.min(0, ...slots.map((s) => s.ore));
  const y = (ore: number) => pad + (1 - (ore - minOre) / (maxOre - minOre)) * (height - pad * 2);

  let line = `M ${x(slots[0].start)} ${y(slots[0].ore)}`;
  for (const slot of slots) {
    line += ` H ${x(slot.start)} V ${y(slot.ore)} H ${x(slot.end)}`;
  }
  const area = `${line} V ${height} H ${x(from)} Z`;
  const nowSlot = slots.find((s) => s.start <= now && now < s.end);
  // Fork: touch or drag along the curve to read the price at that time.
  const [probe, setProbe] = useState<PriceSlot | null>(null);
  const probeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (probeTimer.current) clearTimeout(probeTimer.current); }, []);
  const probeAt = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const at = from + ratio * (to - from);
    const slot = slots.find((s) => s.start <= at && at < s.end) ?? slots[slots.length - 1];
    if (probeTimer.current) clearTimeout(probeTimer.current);
    setProbe(slot);
  };
  const releaseProbe = () => {
    if (probeTimer.current) clearTimeout(probeTimer.current);
    probeTimer.current = setTimeout(() => setProbe(null), 4000);
  };
  const probeX = probe ? (x(probe.start) + x(probe.end)) / 2 : 0;
  const probeLeft = probe ? (probeX / width) * 100 : 0;

  const ticks = slots
    .map((slot, i) => ({ slot, i, label: formatTime(slot.start) }))
    .filter(({ label }) => (compact ? ['00:00', '12:00'] : ['00:00', '06:00', '12:00', '18:00']).includes(label));

  return (
    <div className={`home-price-chart ${compact ? 'home-price-chart--compact' : ''}`}>
      <div
        className="home-price-plot"
        onPointerDown={(event) => {
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
          probeAt(event);
        }}
        onPointerMove={(event) => { if (event.buttons > 0 || event.pointerType === 'touch') probeAt(event); }}
        onPointerUp={releaseProbe}
        onPointerCancel={releaseProbe}
      >
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={t('home.chartLabel')}>
        {highlight && highlight.end > from && (
          <rect
            className="home-price-best"
            x={Math.max(0, x(highlight.start))}
            y={0}
            width={Math.max(2, x(highlight.end) - Math.max(0, x(highlight.start)))}
            height={height}
            rx={4}
          />
        )}
        {ticks.filter(({ label, i }) => label === '00:00' && i > 0).map(({ slot }) => (
          <line key={slot.start} className="home-price-midnight" x1={x(slot.start)} x2={x(slot.start)} y1={0} y2={height} vectorEffect="non-scaling-stroke" />
        ))}
        <path className="home-price-area" d={area} />
        <path className="home-price-line" d={line} vectorEffect="non-scaling-stroke" />
        {nowSlot && (
          <line
            className="home-price-now-line"
            x1={x(now)}
            x2={x(now)}
            y1={y(nowSlot.ore)}
            y2={height}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {probe && (
          <line className="home-price-probe-line" x1={probeX} x2={probeX} y1={0} y2={height} vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {nowSlot && (
        <span
          className="home-price-now-dot"
          style={{ left: `${(x(now) / width) * 100}%`, top: `${(y(nowSlot.ore) / height) * 100}%` }}
        />
      )}
      {probe && (
        <>
          <span className="home-price-probe-dot" style={{ left: `${probeLeft}%`, top: `${(y(probe.ore) / height) * 100}%` }} />
          <span
            className={`home-price-probe-label${probeLeft < 15 ? ' home-price-probe-label--start' : probeLeft > 85 ? ' home-price-probe-label--end' : ''}`}
            style={{ left: `${probeLeft}%` }}
            role="status"
          >
            {t('home.priceAt', { time: formatTime(probe.start), ore: Math.round(probe.ore) })}
          </span>
        </>
      )}
      </div>
      <div className="home-price-ticks">
        {ticks.map(({ slot, i, label }) => (
          <span key={slot.start} style={{ left: `${(x(slot.start) / width) * 100}%` }}>
            {label === '00:00' && i > 0 ? t('home.tomorrow') : label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ElectricityPanel({
  sensor,
  appliances,
  now,
  formatTime,
  compact = false,
  showRuns = true,
}: {
  sensor: HaState | undefined;
  appliances: HomeControlSettings['appliances'];
  now: number;
  formatTime: (ms: number) => string;
  compact?: boolean;
  showRuns?: boolean;
}) {
  const { t } = useTranslation();
  const slots = useMemo(() => parsePriceSlots(sensor?.attributes), [sensor]);
  const visible = useMemo(() => {
    const from = new Date(now);
    from.setMinutes(0, 0, 0);
    return slots.filter((slot) => slot.end > from.getTime());
  }, [slots, now]);
  const advice = useMemo(
    () => (showRuns ? appliances : []).map((appliance) => ({
      appliance,
      best: bestDelay(slots, appliance.minutes, now, appliance.mode),
    })),
    [appliances, slots, now, showRuns],
  );

  if (!sensor) return null;
  const nowSlot = currentSlot(slots, now);
  const level = nowSlot ? priceLevel(slots, nowSlot.ore, now) : 'normal';

  return (
    <div className={`home-price ${compact ? 'home-price--compact' : ''}`}>
      <div className="home-price-now">
        <span className="home-price-figure">{nowSlot ? Math.round(nowSlot.ore) : '–'}</span>
        <span className="home-price-unit">{t('home.priceUnit')}</span>
        {nowSlot && <span className={`home-price-chip home-price-chip--${level}`}>{t(`home.level.${level}`)}</span>}
      </div>
      {visible.length > 0 ? (
        <PriceChart
          slots={visible}
          now={now}
          highlight={showRuns ? advice[0]?.best ?? null : null}
          formatTime={formatTime}
          compact={compact}
        />
      ) : (
        <p className="home-muted">{t('home.noPrices')}</p>
      )}
      {advice.length > 0 && (
        <ul className="home-runs">
          {advice.map(({ appliance, best }, index) => {
            let action = t('home.noWindow');
            // Fork: one instruction either way – how long to set the machine's timer for.
            // Whether that timer means a delayed start or a finish time is the appliance's mode.
            if (best) {
              action = best.mode === 'start' && best.delayMinutes === 0
                ? t('home.startNow')
                : t('home.setTimer', { hours: formatHours(best.delayMinutes) });
            }
            return (
              <li key={`${appliance.name}-${index}`} className="home-run">
                <span className="home-run-name">{appliance.name}</span>
                <span className="home-run-action">{action}</span>
                {best && (
                  <span className="home-run-detail">
                    {t('home.runs', { start: formatTime(best.start), end: formatTime(best.end) })}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function HomeView({ settings, onOpenSettings }: {
  settings: HomeControlSettings;
  onOpenSettings: () => void;
}) {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en-GB' : lang;
  const home = useHomeControl(settings);

  if (!hasToken() || home.entities.length === 0) {
    return (
      <div className="home-view home-view--empty">
        <p>{t('home.notSetUp')}</p>
        <button type="button" className="home-settings-btn" onClick={onOpenSettings}>
          {t('home.openSettings')}
        </button>
      </div>
    );
  }

  const indoor = settings.indoorTemp ? home.states[settings.indoorTemp] : undefined;
  const target = settings.heatingTarget ? home.states[settings.heatingTarget] : undefined;
  const price = settings.priceSensor ? home.states[settings.priceSensor] : undefined;
  const heat = heatingStatus(settings.heatingStatus ? home.states[settings.heatingStatus] : undefined, indoor, target, home.now);
  const hasDoor = Boolean(settings.lock || settings.doorSensor);
  const door = doorStatus(
    settings.lock ? home.states[settings.lock] : undefined,
    settings.doorSensor ? home.states[settings.doorSensor] : undefined,
    home.now,
  );

  const vacuum = vacuumStatus(
    settings.vacuum ? home.states[settings.vacuum] : undefined,
    settings.vacuumBattery ? home.states[settings.vacuumBattery] : undefined,
  );
  return (
    <div className="home-view">
      <div className="home-column">
        {(indoor || target) && (
          <section className="home-card" aria-label={t('home.heating')}>
            <h2 className="home-card-title"><Thermometer size={20} strokeWidth={1.75} /> {t('home.heating')}</h2>
            <HeatingPanel indoor={indoor} target={target} onSetTarget={home.setTarget} />
            {heat && <HeatingStatusLine status={heat} formatTime={home.formatTime} />}
          </section>
        )}
        {price && (
          <section className="home-card" aria-label={t('home.electricity')}>
            <h2 className="home-card-title"><Zap size={20} strokeWidth={1.75} /> {t('home.electricity')}</h2>
            <ElectricityPanel
              sensor={price}
              appliances={settings.appliances}
              now={home.now}
              formatTime={home.formatTime}
            />
          </section>
        )}
      </div>
      {(hasDoor || settings.people.length > 0 || settings.lights.length > 0 || settings.scenes.length > 0 || settings.goodnightScene || vacuum) && (
        <div className="home-column">
          {/* Fork: lights first – they get used most. */}
          {(settings.lights.length > 0 || settings.scenes.length > 0 || settings.goodnightScene) && (
          <section className="home-card" aria-label={t('home.lights')}>
            <h2 className="home-card-title"><Lightbulb size={20} strokeWidth={1.75} /> {t('home.lights')}</h2>
            <SceneButtons
              scenes={settings.scenes}
              states={home.states}
              onScene={home.activateScene}
              onGoodnight={settings.goodnightScene ? home.goodnight : undefined}
            />
            <LightTiles lights={settings.lights} states={home.states} onToggle={home.toggleLight} onDim={home.setBrightness} />
          </section>
          )}
          {(hasDoor || settings.people.length > 0) && (
            <section className="home-card" aria-label={t('door.title')}>
              <h2 className="home-card-title"><DoorClosed size={20} strokeWidth={1.75} /> {t('door.title')}</h2>
              {hasDoor && <DoorPanel status={door} onLock={home.lockDoor} />}
              <PeopleToday ids={settings.people} locale={locale} />
            </section>
          )}
          {vacuum && (
            <section className="home-card" aria-label={t('vacuum.title')}>
              <h2 className="home-card-title"><Bot size={20} strokeWidth={1.75} /> {t('vacuum.title')}</h2>
              <VacuumPanel status={vacuum} onAction={home.vacuumDo} />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
