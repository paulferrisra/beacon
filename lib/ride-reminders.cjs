'use strict';

/**
 * Fork: a phone reminder to whoever is doing a drop-off or pick-up, and one
 * message the evening before if tomorrow still has a gap. Sent through Home
 * Assistant's phone app; off until a phone is picked in Settings.
 */
const { LEGS, dayKey, missingLegs, normalizeRides, rideKids, ridesFor } = require('./rides.cjs');

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
/** Warning before it's time to leave, and the drive when Waze can't say. */
const WARN_MIN = 15;
const DRIVE_MIN = 20;
/** A reminder missed by more than this (the hub was off) isn't sent. */
const LATE_MS = 10 * MIN;
const EVENTS_MS = 5 * MIN;
const GAP_HOUR = 20;
const PHONE = /^mobile_app_[a-z0-9_]{1,80}$/;

/** { memberId: 'mobile_app_…' } from the settings file. */
function ridePhones(settings) {
  const stored = settings?.homeControl?.ridePhones;
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  return Object.fromEntries(Object.entries(stored).filter(([, phone]) => typeof phone === 'string' && PHONE.test(phone)));
}

/**
 * deps: readJson(name), writeJson(name, value), haRequest(method, path, body),
 * timeZone() → IANA name or null, driveMinutes(place) → minutes or null, now() → ms.
 */
function createRideReminders(deps) {
  const now = deps.now ?? (() => Date.now());
  let cache = { at: -Infinity, events: [] };
  let sent = null;

  function local(ms, zone) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: zone || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
    return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), time: `${parts.hour}:${parts.minute}` };
  }

  async function events() {
    if (now() - cache.at < EVENTS_MS) return cache.events;
    const start = new Date(now() - DAY / 2).toISOString();
    const end = new Date(now() + 2 * DAY).toISOString();
    const out = [];
    const calendars = await deps.haRequest('GET', '/api/calendars');
    for (const { entity_id: id } of Array.isArray(calendars) ? calendars : []) {
      const rows = await deps.haRequest('GET', `/api/calendars/${id}?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`).catch(() => []);
      for (const row of Array.isArray(rows) ? rows : []) {
        const from = row.start?.dateTime;
        const to = row.end?.dateTime;
        if (from && to) out.push({ calendarId: id, title: row.summary || '', start: from, end: to, allDay: false, description: row.description, location: row.location });
      }
    }
    const own = await deps.readJson('beacon-local-events.json');
    for (const e of Array.isArray(own) ? own : []) {
      if (e && !e.allDay && typeof e.start === 'string' && typeof e.end === 'string') out.push({ ...e, calendarId: 'beacon-local' });
    }
    cache = { at: now(), events: out };
    return out;
  }

  const send = (phone, title, message) => deps.haRequest('POST', `/api/services/notify/${phone}`, { title, message });

  async function remember(key) {
    sent = Object.fromEntries(Object.entries({ ...sent, [key]: now() }).filter(([, at]) => at > now() - 3 * DAY));
    await deps.writeJson('fork-rides-sent.json', sent);
  }

  async function tick() {
    const phones = ridePhones(await deps.readJson('beacon-settings.json'));
    if (Object.keys(phones).length === 0) return;
    const stored = await deps.readJson('beacon_family_members.json');
    const members = Array.isArray(stored) ? stored : [];
    const rides = normalizeRides(await deps.readJson('fork-rides.json'));
    const list = await events();
    const zone = await deps.timeZone().catch(() => null);
    sent ??= (await deps.readJson('fork-rides-sent.json')) ?? {};

    const names = (event) => rideKids(event, members).map((m) => m.name.trim().split(/\s+/)[0]).join(' & ');
    for (const event of list) {
      if (rideKids(event, members).length === 0) continue;
      const legs = ridesFor(event, rides, members);
      for (const leg of LEGS) {
        const phone = legs[leg]?.startsWith('m:') ? phones[legs[leg].slice(2)] : undefined;
        const at = Date.parse(leg === 'there' ? event.start : event.end);
        // Only ask for the drive when it could matter.
        if (!phone || at < now() || at - now() > 3 * 60 * MIN) continue;
        const key = `${leg}|${legs[leg]}|${dayKey(event)}`;
        if (sent[key]) continue;
        const drive = event.location ? await deps.driveMinutes(event.location).catch(() => null) : null;
        const due = at - ((drive ?? DRIVE_MIN) + WARN_MIN) * MIN;
        if (now() < due) continue;
        // Late is fine while there's still time to get there.
        if (now() > Math.max(due + LATE_MS, at - (drive ?? DRIVE_MIN) * MIN)) continue;
        await remember(key);
        await send(phone, `${leg === 'there' ? 'Drop-off' : 'Pick-up'}: ${names(event)}`,
          [event.title, local(at, zone).time, event.location, drive === null ? '' : `${drive} min drive`].filter(Boolean).join(' · '))
          .catch(() => { delete sent[key]; });
      }
    }

    const here = local(now(), zone);
    const gapKey = `gaps|${here.day}`;
    if (here.hour !== GAP_HOUR || sent[gapKey]) return;
    const tomorrow = local(now() + DAY, zone).day;
    const gaps = list
      .filter((e) => local(Date.parse(e.start), zone).day === tomorrow)
      .map((e) => ({ e, legs: missingLegs(e, rides, members) }))
      .filter(({ legs }) => legs.length > 0)
      .sort((a, b) => Date.parse(a.e.start) - Date.parse(b.e.start));
    await remember(gapKey);
    if (gaps.length === 0) return;
    const message = gaps.map(({ e, legs }) => (
      `${local(Date.parse(e.start), zone).time} ${e.title} (${names(e)}): no ${legs.map((l) => (l === 'there' ? 'drop-off' : 'pick-up')).join(' or ')}`
    )).join('\n');
    for (const phone of new Set(Object.values(phones))) await send(phone, 'Lifts to sort for tomorrow', message).catch(() => {});
  }

  /** The phones Home Assistant can message, for Settings. */
  async function phones() {
    const list = await deps.haRequest('GET', '/api/services');
    const notify = Array.isArray(list) ? list.find((d) => d?.domain === 'notify')?.services : null;
    return Object.keys(notify || {}).filter((name) => PHONE.test(name)).sort()
      .map((id) => ({ id, name: id.slice('mobile_app_'.length).replace(/_/g, ' ') }));
  }

  async function test(phone) {
    if (typeof phone !== 'string' || !PHONE.test(phone)) return false;
    await send(phone, 'Beacon', 'Drop-off and pick-up reminders will come here.');
    return true;
  }

  return { tick, phones, test };
}

module.exports = { createRideReminders, ridePhones };
