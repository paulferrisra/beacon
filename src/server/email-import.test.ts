import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createEmailImport,
  parseSender,
  eventsFromResponse,
  replyFromResponse,
  calendarEvent,
} = require('../../lib/email-import.cjs');

const SETTINGS = {
  magicImportAiTaskEntity: 'ai_task.gemini',
  homeControl: { emailImport: { calendar: 'calendar.family', senders: ['robin@example.com'] } },
};

interface Extra {
  text?: string;
  parts?: Record<string, { content_type: string }>;
  partData?: Record<string, string>;
  links?: Record<string, unknown>;
}

function harness(reply: unknown, settings: unknown = SETTINGS, extra: Extra = {}) {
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
      if (path.startsWith('/api/services/imap/fetch_part')) {
        const part = (body as { part: string }).part;
        return { service_response: { part_data: extra.partData?.[part] ?? '', content_transfer_encoding: 'base64', content_type: 'image/jpeg' } };
      }
      if (path.startsWith('/api/services/imap/fetch')) return { service_response: { text: extra.text ?? 'Party at ours Sat 9 Jan 2pm', parts: extra.parts ?? {} } };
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
  const uploaded: { name: string; size: number }[] = [];
  const staged: string[] = [];
  const unstaged: string[] = [];
  const removedMedia: string[] = [];
  const saved: { recipe: Record<string, unknown>; imageUrl?: string }[] = [];
  const removedRecipes: string[] = [];
  const more = {
    uploadPhoto: async (buffer: Buffer, name: string) => { uploaded.push({ name, size: buffer.length }); return `media-source://media_source/local/${name}`; },
    removePhoto: async (id: string) => { removedMedia.push(id); },
    stageFile: async (buffer: Buffer, name: string) => { staged.push(name); return `media-source://media_source/local/beacon-email/${name}`; },
    unstageFile: async (id: string) => { unstaged.push(id); },
    saveRecipe: async (recipe: Record<string, unknown>, opts: { imageUrl?: string }) => {
      saved.push({ recipe, imageUrl: opts.imageUrl });
      return { id: `br_saved${saved.length}`, updated: recipe.name === 'Old favourite' };
    },
    removeRecipe: async (id: string) => { removedRecipes.push(id); return true; },
    readRecipeLink: async (url: string) => {
      const found = extra.links?.[url];
      if (!found) throw new Error('blocked');
      return found;
    },
  };
  return { importer: createEmailImport({ ...deps, ...more }), files, calls, ws, uploaded, removedMedia, saved, removedRecipes, staged, unstaged };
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

  const DAL = { name: 'Dal', servings: '4', total_minutes: 40, ingredients: '- 2 dl red lentils\n1.5 dl water\nTo serve:', method: '1. Rinse the lentils.\n2) Simmer for 20 minutes.' };

  it('saves a recipe from the email, marked new, and its Undo takes it out again', async () => {
    const { importer, saved, removedRecipes, ws } = harness({ events: [], recipes: [DAL], recipe_links: [] });
    const record = await importer.onImapContent({ entry_id: 'e1', uid: '20', sender: 'Robin <robin@example.com>', subject: 'Try this' });
    expect(record.status).toBe('added');
    expect(ws).toHaveLength(0);
    expect(saved[0].recipe).toMatchObject({
      name: 'Dal',
      servings: '4',
      totalMinutes: 40,
      ingredients: ['2 dl red lentils', '1.5 dl water', 'To serve:'],
      steps: [{ text: 'Rinse the lentils.' }, { text: 'Simmer for 20 minutes.' }],
      fromEmail: 'Robin',
    });
    const [summary] = await importer.recent();
    expect(summary.recipes).toEqual([{ index: 0, id: 'br_saved1', name: 'Dal', updated: false, undone: false }]);
    expect(await importer.undoRecipe(record.id, 0)).toBe(true);
    expect(removedRecipes).toEqual(['br_saved1']);
    expect(await importer.recent()).toHaveLength(0);
  });

  it('never removes a recipe the family already had', async () => {
    const { importer, removedRecipes } = harness({ events: [], recipes: [{ ...DAL, name: 'Old favourite' }], recipe_links: [] });
    const record = await importer.onImapContent({ entry_id: 'e1', uid: '21', sender: 'robin@example.com', subject: 'S' });
    expect(record.recipes[0].updated).toBe(true);
    expect(await importer.undoRecipe(record.id, 0)).toBe(false);
    expect(removedRecipes).toEqual([]);
  });

  it('follows recipe links only when the email has them, and notes sites it could not read', async () => {
    const text = 'Look: https://www.bbcgoodfood.com/recipes/dal and https://cooking.nytimes.com/recipes/1'.trim();
    const { importer, saved } = harness(
      { events: [], recipes: [], recipe_links: [{ url: 'https://www.bbcgoodfood.com/recipes/dal' }, { url: 'https://cooking.nytimes.com/recipes/1' }, { url: 'https://evil.example.com/x' }] },
      SETTINGS,
      { text, links: { 'https://www.bbcgoodfood.com/recipes/dal': { name: 'BBC dal', ingredients: ['lentils'], steps: [{ text: 'Cook.' }], sourceUrl: 'https://www.bbcgoodfood.com/recipes/dal', image: 'https://img.example.com/dal.jpg' } } },
    );
    const record = await importer.onImapContent({ entry_id: 'e1', uid: '22', sender: 'robin@example.com', subject: 'Links' });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ recipe: { name: 'BBC dal', fromEmail: 'robin' }, imageUrl: 'https://img.example.com/dal.jpg' });
    expect(saved[0].recipe.image).toBeUndefined();
    expect(record.missedLinks).toEqual([{ host: 'cooking.nytimes.com' }]);
  });

  it('sends photo attachments to the AI and removes them after, skipping tiny images', async () => {
    const big = Buffer.alloc(20_000, 1).toString('base64');
    const tiny = Buffer.alloc(500, 1).toString('base64');
    const { importer, calls, uploaded, removedMedia } = harness(PARTY, SETTINGS, {
      parts: { 0: { content_type: 'text/plain' }, 1: { content_type: 'image/jpeg' }, 2: { content_type: 'image/png' }, 3: { content_type: 'application/pdf' } },
      partData: { 1: big, 2: tiny },
    });
    await importer.onImapContent({ entry_id: 'e1', uid: '23', sender: 'robin@example.com', subject: 'Notice' });
    expect(uploaded).toEqual([{ name: 'beacon-email-23-1.jpg', size: 20_000 }]);
    const ai = calls.find((c) => c.path.startsWith('/api/services/ai_task')) as { body: { attachments: unknown; instructions: string } };
    expect(ai.body.attachments).toEqual([{ media_content_id: 'media-source://media_source/local/beacon-email-23-1.jpg', media_content_type: 'image/jpeg' }]);
    expect(ai.body.instructions).toContain('with 1 attachment (photos or PDFs) in order');
    expect(removedMedia).toEqual(['media-source://media_source/local/beacon-email-23-1.jpg']);
  });

  it('saves recipes but adds no events when no calendar is picked', async () => {
    const settings = { ...SETTINGS, homeControl: { emailImport: { calendar: '', senders: ['robin@example.com'] } } };
    const { importer, ws, saved } = harness({ ...PARTY, recipes: [DAL], recipe_links: [] }, settings);
    const record = await importer.onImapContent({ entry_id: 'e1', uid: '24', sender: 'robin@example.com', subject: 'Both' });
    expect(ws).toHaveLength(0);
    expect(saved).toHaveLength(1);
    expect(record.events).toEqual([]);
  });

  it('drops recipes that do not fit', () => {
    expect(replyFromResponse({ events: [], recipes: [{ ...DAL, extra: 1 }, { name: 'No method', ingredients: 'x', method: '' }], recipe_links: [] }, '')!.recipes).toEqual([]);
    expect(replyFromResponse({ nothing: true }, '')).toBeNull();
  });

  it('puts PDFs in Home Assistant\'s media folder for the call and takes them out after', async () => {
    const pdf = Buffer.from('%PDF-1.7 school newsletter').toString('base64');
    const notPdf = Buffer.from('<html>').toString('base64');
    const { importer, calls, staged, unstaged, uploaded } = harness(PARTY, SETTINGS, {
      parts: { 1: { content_type: 'application/pdf' }, 2: { content_type: 'application/octet-stream', filename: 'Newsletter.PDF' } as never, 3: { content_type: 'application/pdf' } },
      partData: { 1: pdf, 2: pdf, 3: notPdf },
    });
    await importer.onImapContent({ entry_id: 'e1', uid: '30', sender: 'robin@example.com', subject: 'Newsletter' });
    expect(staged).toEqual(['beacon-email-30-1.pdf', 'beacon-email-30-2.pdf']);
    expect(uploaded).toEqual([]);
    const ai = calls.find((c) => c.path.startsWith('/api/services/ai_task')) as { body: { attachments: { media_content_type: string }[]; instructions: string } };
    expect(ai.body.attachments.map((a) => a.media_content_type)).toEqual(['application/pdf', 'application/pdf']);
    expect(ai.body.instructions).toContain('2 attachments (photos or PDFs)');
    expect(unstaged).toEqual(['media-source://media_source/local/beacon-email/beacon-email-30-1.pdf', 'media-source://media_source/local/beacon-email/beacon-email-30-2.pdf']);
  });
});
