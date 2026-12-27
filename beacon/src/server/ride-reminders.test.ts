import { describe, expect, it } from 'vitest';
// @ts-expect-error – server-only, no types
import { createRideReminders, ridePhones } from '../../lib/ride-reminders.cjs';
import { normalizeRides, withRides } from '../../lib/rides.cjs';

const football = {
  title: 'Milo – football', calendarId: 'calendar.family', start: '2027-03-09T17:00:00+01:00', end: '2027-03-09T18:00:00+01:00',
};

function setup(answered = true) {
  const at = { ms: Date.parse('2027-03-09T12:00:00+01:00') };
  const files: Record<string, unknown> = {
    'beacon-settings.json': { homeControl: { ridePhones: { robin: 'mobile_app_robins_phone', jamie: 'mobile_app_jamies_phone', milo: '../restart' } } },
    'beacon_family_members.json': [
      { id: 'robin', name: 'Robin', role: 'parent' }, { id: 'jamie', name: 'Jamie', role: 'parent' }, { id: 'milo', name: 'Milo', role: 'child' },
    ],
    'fork-rides.json': answered ? withRides(normalizeRides(null), football, { there: 'm:robin', home: 'm:jamie' }, true, at.ms) : null,
  };
  const sent: Array<[string, { title: string; message: string }]> = [];
  const make = () => createRideReminders({
    readJson: async (name: string) => files[name] ?? null,
    writeJson: async (name: string, value: unknown) => { files[name] = value; },
    haRequest: async (method: string, path: string, body: never) => {
      if (method === 'POST') { sent.push([path, body]); return null; }
      if (path === '/api/calendars') return [{ entity_id: 'calendar.family' }];
      if (path === '/api/services') return [{ domain: 'notify', services: { notify: {}, mobile_app_robins_phone: {} } }];
      return [{ summary: football.title, start: { dateTime: football.start }, end: { dateTime: football.end }, location: 'Sports hall' }];
    },
    timeZone: async () => 'Europe/Stockholm',
    driveMinutes: async () => 10,
    now: () => at.ms,
  });
  return { at, sent, make };
}
const time = (clock: string, day = '09') => Date.parse(`2027-03-${day}T${clock}:00+01:00`);

describe('lift reminders', () => {
  it('reminds the right phone once, 15 minutes before leaving', async () => {
    const { at, sent, make } = setup();
    const hub = make();
    at.ms = time('16:34'); await hub.tick();
    expect(sent).toEqual([]);
    at.ms = time('16:35'); await hub.tick(); await hub.tick();
    expect(sent).toEqual([['/api/services/notify/mobile_app_robins_phone', {
      title: 'Drop-off: Milo', message: 'Milo – football · 17:00 · Sports hall · 10 min drive',
    }]]);
    // A restart doesn't send it twice.
    await make().tick();
    expect(sent).toHaveLength(1);
    at.ms = time('17:36'); await make().tick();
    expect(sent[1][0]).toContain('jamies_phone');
    expect(sent[1][1].title).toBe('Pick-up: Milo');
  });

  it("doesn't remind once it's too late to leave", async () => {
    const { at, sent, make } = setup();
    at.ms = time('16:55'); await make().tick();
    expect(sent).toEqual([]);
  });

  it("lists tomorrow's gaps at 20:00, once", async () => {
    const { at, sent, make } = setup(false);
    const hub = make();
    at.ms = time('19:59', '08'); await hub.tick();
    expect(sent).toEqual([]);
    at.ms = time('20:00', '08'); await hub.tick(); await hub.tick();
    expect(sent.map(([path]) => path.split('/').pop())).toEqual(['mobile_app_robins_phone', 'mobile_app_jamies_phone']);
    expect(sent[0][1].message).toBe('17:00 Milo – football (Milo): no drop-off or pick-up');
  });

  it('only ever messages a phone', async () => {
    const { sent, make } = setup();
    expect(ridePhones({ homeControl: { ridePhones: { a: '../x', b: 'notify' } } })).toEqual({});
    expect(await make().test('persistent_notification')).toBe(false);
    expect(sent).toEqual([]);
    expect(await make().phones()).toEqual([{ id: 'mobile_app_robins_phone', name: 'robins phone' }]);
  });
});
