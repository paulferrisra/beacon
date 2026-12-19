import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createEmailImport,
  parseSender,
  eventsFromResponse,
  calendarEvent,
} = require('../../lib/email-import.cjs');

const SETTINGS = {
  magicImportAiTaskEntity: 'ai_task.gemini',
  homeControl: { emailImport: { calendar: 'calendar.family', senders: ['robin@example.com'] } },
};

function harness(reply: unknown, settings: unknown = SETTINGS) {
  const files = new Map<string, unknown>();
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const ws: unknown[] = [];
  const created: { summary: string; dtstart: string }[] = [];
  const deps = {
    readJson: async (name: string) => files.get(name) ?? null,
    writeJson: async (name: string, value: unknown) => { files.set(name, JSON.parse(JSON.stringify(value))); },
    readSettings: async () => settings,
    now: () => new Date('2026-12-19T09:00:00Z'),
    haRequest: async (method: string, path: string, body?: unknown) => {
      calls.push({ method, path, body });
      if (path.startsWith('/api/services/imap/fetch')) return { service_response: { text: 'Party at ours Sat 9 Jan 2pm' } };
      if (path === '/api/config') return { time_zone: 'Europe/Stockholm' };
      if (path.startsWith('/api/services/ai_task')) return { service_response: { data: reply } };
      if (path.startsWith('/api/calendars/')) {
        return created.map((e, i) => ({ uid: `uid-${i}`, summary: e.summary, start: { dateTime: e.dtstart.replace(' ', 'T') + '+01:00' } }));
      }
      return {};
    },
    haWsCommand: async (command: { type: string; event?: { summary: string; dtstart: string } }) => {
      ws.push(command);
      if (command.type === 'calendar/event/create' && command.event) created.push(command.event);
      return {};
    },
  };
  return { importer: createEmailImport(deps), files, calls, ws };
}

const PARTY = { events: [{ title: "Milo – Sam's party", date: '2027-01-09', allDay: false, start: '14:00', end: '', location: '', notes: 'Bring a present' }] };

describe('email import', () => {
  it('adds events from an allowed sender, marks the email read, and can undo', async () => {
    const { importer, calls, ws } = harness(PARTY);
    const record = await importer.onImapContent({ entry_id: 'e1', uid: '7', sender: 'Robin <Robin@Example.com>', subject: 'Party!' });
    expect(record.status).toBe('added');
    expect(record.events[0].uid).toBe('uid-0');
    expect(ws[0]).toMatchObject({ type: 'calendar/event/create', entity_id: 'calendar.family', event: { summary: "Milo – Sam's party", dtstart: '2027-01-09 14:00:00', dtend: '2027-01-09 15:00:00' } });
    expect(calls.some((c) => c.path === '/api/services/imap/seen')).toBe(true);
    const recent = await importer.recent();
    expect(recent).toHaveLength(1);
    expect(await importer.undo(record.id, 0)).toBe(true);
    expect(ws[1]).toEqual({ type: 'calendar/event/delete', entity_id: 'calendar.family', uid: 'uid-0' });
    expect(await importer.recent()).toHaveLength(0);
  });

  it('ignores senders not on the list but still marks the email read', async () => {
    const { importer, calls, ws } = harness(PARTY);
    const record = await importer.onImapContent({ entry_id: 'e1', uid: '8', sender: 'stranger@example.com', subject: 'Hi' });
    expect(record).toBeNull();
    expect(ws).toHaveLength(0);
    expect(calls.some((c) => c.path.startsWith('/api/services/ai_task'))).toBe(false);
    expect(calls.some((c) => c.path === '/api/services/imap/seen')).toBe(true);
  });

  it('records a failure when the reply does not match, and handles each email once', async () => {
    const { importer, ws } = harness({ events: [{ title: 'x', date: 'soon', allDay: true }] , extra: 1 });
    const record = await importer.onImapContent({ entry_id: 'e1', uid: '9', sender: 'robin@example.com', subject: 'S' });
    expect(record.status).toBe('nothing');
    expect(ws).toHaveLength(0);
    expect(await importer.onImapContent({ entry_id: 'e1', uid: '9', sender: 'robin@example.com', subject: 'S' })).toBeNull();
  });

  it('parses senders and builds all-day events with an exclusive end', () => {
    expect(parseSender('"Robin" <robin@x.se>')).toEqual({ address: 'robin@x.se', name: 'Robin' });
    expect(parseSender('noah@x.se')).toEqual({ address: 'noah@x.se', name: 'noah' });
    const [event] = eventsFromResponse({ service_response: { data: { events: [{ title: 'Sports day', date: '2027-02-01', allDay: true, start: '', end: '' }] } } });
    expect(calendarEvent(event, '')).toEqual({ summary: 'Sports day', dtstart: '2027-02-01', dtend: '2027-02-02' });
  });
});
