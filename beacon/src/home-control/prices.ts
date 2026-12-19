/**
 * Electricity prices from the HACS Nord Pool sensor (raw_today and
 * raw_tomorrow attributes: [{ start, end, value }]). Hourly or 15-minute
 * data both work: everything is cut into 15-minute slices first.
 *
 * Prices are shown in öre/kWh. A sensor configured in SEK/kWh (the default)
 * is multiplied by 100; one already in öre (price_in_cents) is left alone.
 */

export interface PriceSlot {
  /** Epoch ms. */
  start: number;
  end: number;
  /** öre/kWh, as the sensor reports it (with or without tax and grid fee). */
  ore: number;
}

export interface PriceWindow {
  start: number;
  end: number;
  /** Average öre/kWh over the window. */
  average: number;
}

const SLICE_MS = 15 * 60 * 1000;

function toMs(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** 100 for SEK/kWh (or a missing unit), 1 when the sensor is already in öre or cents. */
export function oreFactor(unit: unknown): number {
  const text = typeof unit === 'string' ? unit.toLowerCase() : '';
  return text.includes('öre') || text.includes('ore/') || text.includes('cent') ? 1 : 100;
}

function rowsToSlices(rows: unknown, factor: number): PriceSlot[] {
  if (!Array.isArray(rows)) return [];
  const out: PriceSlot[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const start = toMs(record.start);
    const end = toMs(record.end);
    const value = typeof record.value === 'number' ? record.value : Number(record.value);
    if (start === null || end === null || end <= start || !Number.isFinite(value)) continue;
    for (let t = start; t < end; t += SLICE_MS) {
      out.push({ start: t, end: Math.min(t + SLICE_MS, end), ore: value * factor });
    }
  }
  return out;
}

/** Today's and tomorrow's 15-minute slices, sorted, without duplicates. */
export function parsePriceSlots(attributes: Record<string, unknown> | null | undefined): PriceSlot[] {
  if (!attributes) return [];
  const factor = oreFactor(attributes.unit_of_measurement ?? attributes.unit);
  const tomorrowValid = attributes.tomorrow_valid !== false;
  const all = [
    ...rowsToSlices(attributes.raw_today, factor),
    ...(tomorrowValid ? rowsToSlices(attributes.raw_tomorrow, factor) : []),
  ].sort((a, b) => a.start - b.start);
  const out: PriceSlot[] = [];
  for (const slot of all) {
    if (out.length && out[out.length - 1].start === slot.start) continue;
    out.push(slot);
  }
  return out;
}

export function currentSlot(slots: readonly PriceSlot[], now: number): PriceSlot | null {
  return slots.find((slot) => slot.start <= now && now < slot.end) ?? null;
}

/**
 * Cheapest unbroken run of `minutes` that starts in the current slice or
 * later. Starts are on 15-minute boundaries. Ties go to the earliest start.
 * Null when the data does not cover a full run.
 */
export function cheapestWindow(
  slots: readonly PriceSlot[],
  minutes: number,
  now: number,
): PriceWindow | null {
  const length = Math.max(1, Math.round(minutes / 15));
  const firstIndex = slots.findIndex((slot) => slot.end > now);
  if (firstIndex === -1) return null;
  let best: PriceWindow | null = null;
  for (let i = firstIndex; i + length <= slots.length; i += 1) {
    let sum = 0;
    let unbroken = true;
    for (let j = i; j < i + length; j += 1) {
      if (j > i && slots[j].start !== slots[j - 1].end) {
        unbroken = false;
        break;
      }
      sum += slots[j].ore;
    }
    if (!unbroken) continue;
    const average = sum / length;
    if (!best || average < best.average - 1e-9) {
      best = { start: slots[i].start, end: slots[i + length - 1].end, average };
    }
  }
  return best;
}

/** Average of every slice in the window that starts now, for comparing with the cheapest. */
export function windowStartingNow(
  slots: readonly PriceSlot[],
  minutes: number,
  now: number,
): PriceWindow | null {
  const length = Math.max(1, Math.round(minutes / 15));
  const i = slots.findIndex((slot) => slot.start <= now && now < slot.end);
  if (i === -1 || i + length > slots.length) return null;
  let sum = 0;
  for (let j = i; j < i + length; j += 1) sum += slots[j].ore;
  return { start: slots[i].start, end: slots[i + length - 1].end, average: sum / length };
}

export type PriceLevel = 'cheap' | 'normal' | 'expensive';

/** Where a price sits within the day: bottom third, middle or top third. */
export function priceLevel(slots: readonly PriceSlot[], ore: number, now: number): PriceLevel {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const from = day.getTime();
  const to = from + 24 * 60 * 60 * 1000;
  const values = slots.filter((s) => s.start >= from && s.start < to).map((s) => s.ore).sort((a, b) => a - b);
  if (values.length < 3) return 'normal';
  const low = values[Math.floor(values.length / 3)];
  const high = values[Math.floor((values.length * 2) / 3)];
  if (ore <= low) return 'cheap';
  if (ore >= high) return 'expensive';
  return 'normal';
}

/**
 * Average öre/kWh over [start, end), weighted by how much of each slice the
 * run covers. Null when the prices do not cover the whole run unbroken.
 */
export function averageOver(slots: readonly PriceSlot[], start: number, end: number): number | null {
  if (end <= start) return null;
  let covered = 0;
  let weighted = 0;
  let lastEnd: number | null = null;
  for (const slot of slots) {
    if (slot.end <= start) continue;
    if (slot.start >= end) break;
    if (lastEnd !== null && slot.start !== lastEnd) return null;
    if (lastEnd === null && slot.start > start) return null;
    const overlap = Math.min(slot.end, end) - Math.max(slot.start, start);
    covered += overlap;
    weighted += overlap * slot.ore;
    lastEnd = slot.end;
  }
  if (Math.abs(covered - (end - start)) > 1) return null;
  return weighted / covered;
}

export type DelayMode = 'start' | 'finish';

export interface DelayAdvice {
  mode: DelayMode;
  /** What to set on the machine: start delay, or time until finished. */
  delayMinutes: number;
  start: number;
  end: number;
  /** Average öre/kWh over the run. */
  average: number;
  /** Average if started right now, for the saving. Null when prices don't cover it. */
  nowAverage: number | null;
}

/**
 * Best delay to set on a machine whose timer moves in whole steps (an hour
 * by default). "start" machines (most dishwashers) count down to the start;
 * "finish" machines (most washing machines) count down to the end, so the
 * shortest delay is the cycle length rounded up to a step.
 */
export function bestDelay(
  slots: readonly PriceSlot[],
  cycleMinutes: number,
  now: number,
  mode: DelayMode,
  stepMinutes = 60,
  maxDelayMinutes = 24 * 60,
): DelayAdvice | null {
  const cycle = cycleMinutes * 60_000;
  const step = stepMinutes * 60_000;
  const first = mode === 'start' ? 0 : Math.ceil(cycleMinutes / stepMinutes) * stepMinutes;
  const nowAverage = averageOver(slots, now, now + cycle);
  let best: DelayAdvice | null = null;
  for (let delay = first; delay <= maxDelayMinutes; delay += stepMinutes) {
    const offset = (delay / stepMinutes) * step;
    const start = mode === 'start' ? now + offset : now + offset - cycle;
    const end = start + cycle;
    const average = averageOver(slots, start, end);
    if (average === null) continue;
    if (!best || average < best.average - 1e-9) {
      best = { mode, delayMinutes: delay, start, end, average, nowAverage };
    }
  }
  return best;
}
