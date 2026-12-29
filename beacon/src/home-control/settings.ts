/**
 * Home page settings: which lights and scenes the family can switch, the
 * indoor temperature sensor, the heating target (PumpSteer's number entity)
 * and the Nord Pool price sensor. Everything starts empty, so the page shows
 * only what a parent has picked.
 */

import { playlistsOf, type SavedPlaylist } from './spotify';

export interface ApplianceRun {
  /** Shown on the page, e.g. "Dishwasher". */
  name: string;
  /** How long one run takes, in minutes (15-minute steps). */
  minutes: number;
  /** What the machine's timer sets: a start delay, or the time until it finishes. */
  mode: 'start' | 'finish';
}

export interface HomeControlSettings {
  /** light.* or switch.* entities shown as tiles. */
  lights: string[];
  /** scene.* entities shown as buttons. */
  scenes: string[];
  /** Indoor temperature sensor. */
  indoorTemp: string;
  /** number.* the heating optimiser reads as the wanted indoor temperature. */
  heatingTarget: string;
  /** Nord Pool sensor with raw_today / raw_tomorrow attributes. */
  priceSensor: string;
  appliances: ApplianceRun[];
  /** Fork: Home Assistant's Spotify media player (media_player.spotify_…). */
  spotifyPlayer: string;
  /** Fork: playlists shown on the Music tab. */
  playlists: SavedPlaylist[];
  /** Fork: the meal plan shows only dinner. */
  dinnerOnly: boolean;
  /** Fork: PumpSteer's sensor.pumpsteer, for the heating status line. */
  heatingStatus: string;
  /** Fork: the front door lock. Beacon can lock it, never unlock it. */
  lock: string;
  /** Fork: the lock's door sensor (binary_sensor, on = open). */
  doorSensor: string;
  /** Fork: scene the Goodnight button (in the scene row) runs after locking the door. */
  goodnightScene: string;
  /** Fork: hide the dashboard's Edit Dashboard button (edit from Settings instead). */
  hideDashboardEdit: boolean;
  /** Fork: person.* entities whose comings and goings show on the front door card. */
  people: string[];
  /** Fork: forwarded emails become events on this calendar, from these senders only. */
  emailImport: EmailImportSettings;
  /** Fork: whose phone gets drop-off and pick-up reminders: member id → mobile_app_… */
  ridePhones: Record<string, string>;
  /** Fork: the robot vacuum. Beacon can start, pause and dock it. */
  vacuum: string;
  /** Fork: its battery sensor (newer Home Assistant keeps the battery apart from the vacuum). */
  vacuumBattery: string;
  /** Fork: more sensors for the dashboard's "something's wrong" line. */
  watch: string[];
}

export interface EmailImportSettings {
  /** calendar.* entity the events go on. Empty means off. */
  calendar: string;
  /** Lower-case addresses allowed to forward emails. Empty means off. */
  senders: string[];
}

export const LIGHT_DOMAINS = ['light', 'switch'] as const;
export const SCENE_DOMAINS = ['scene'] as const;
export const PERSON_DOMAINS = ['person'] as const;
export const WATCH_DOMAINS = ['sensor', 'binary_sensor'] as const;

export const DEFAULT_APPLIANCES: ApplianceRun[] = [
  { name: 'Dishwasher', minutes: 120, mode: 'start' },
  { name: 'Washing machine', minutes: 120, mode: 'finish' },
];

export const DEFAULT_HOME_CONTROL: HomeControlSettings = {
  lights: [],
  scenes: [],
  indoorTemp: '',
  heatingTarget: '',
  priceSensor: '',
  appliances: DEFAULT_APPLIANCES,
  spotifyPlayer: '',
  playlists: [],
  dinnerOnly: false,
  heatingStatus: '',
  lock: '',
  doorSensor: '',
  goodnightScene: '',
  hideDashboardEdit: false,
  people: [],
  emailImport: { calendar: '', senders: [] },
  ridePhones: {},
  vacuum: '',
  vacuumBattery: '',
  watch: [],
};

const ENTITY_ID = /^[A-Za-z0-9_]+\.[A-Za-z0-9_-]+$/;

function entityOf(value: unknown, domains?: readonly string[]): string {
  if (typeof value !== 'string') return '';
  const id = value.trim();
  if (!ENTITY_ID.test(id)) return '';
  if (domains && !domains.includes(id.split('.')[0])) return '';
  return id;
}

function entityList(value: unknown, domains: readonly string[]): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const id = entityOf(item, domains);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function appliancesOf(value: unknown): ApplianceRun[] {
  if (!Array.isArray(value)) return DEFAULT_APPLIANCES;
  const out: ApplianceRun[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const name = typeof record.name === 'string' ? record.name.trim().slice(0, 40) : '';
    const raw = typeof record.minutes === 'number' ? record.minutes : Number(record.minutes);
    if (!name || !Number.isFinite(raw)) continue;
    const minutes = Math.min(12 * 60, Math.max(15, Math.round(raw / 15) * 15));
    const mode = record.mode === 'finish' ? 'finish' : 'start';
    out.push({ name, minutes, mode });
  }
  return out.slice(0, 6);
}

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Addresses from free text: commas, spaces or new lines between them. */
export function emailList(value: unknown): string[] {
  const parts = Array.isArray(value) ? value.map(String) : typeof value === 'string' ? value.split(/[\s,;]+/) : [];
  const out: string[] = [];
  for (const part of parts) {
    const address = part.trim().toLowerCase();
    if (EMAIL.test(address) && !out.includes(address)) out.push(address);
  }
  return out.slice(0, 12);
}

function emailImportOf(value: unknown): EmailImportSettings {
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return { calendar: entityOf(record.calendar, ['calendar']), senders: emailList(record.senders) };
}

function ridePhonesOf(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && /^mobile_app_[a-z0-9_]{1,80}$/.test(entry[1])));
}

export function normalizeHomeControl(value: unknown): HomeControlSettings {
  if (!value || typeof value !== 'object') return { ...DEFAULT_HOME_CONTROL };
  const record = value as Record<string, unknown>;
  return {
    lights: entityList(record.lights, LIGHT_DOMAINS),
    scenes: entityList(record.scenes, SCENE_DOMAINS),
    indoorTemp: entityOf(record.indoorTemp),
    heatingTarget: entityOf(record.heatingTarget, ['number', 'input_number']),
    priceSensor: entityOf(record.priceSensor),
    appliances: appliancesOf(record.appliances),
    spotifyPlayer: entityOf(record.spotifyPlayer, ['media_player']),
    playlists: playlistsOf(record.playlists),
    dinnerOnly: record.dinnerOnly === true,
    heatingStatus: entityOf(record.heatingStatus, ['sensor']),
    lock: entityOf(record.lock, ['lock']),
    doorSensor: entityOf(record.doorSensor, ['binary_sensor']),
    goodnightScene: entityOf(record.goodnightScene, ['scene']),
    hideDashboardEdit: record.hideDashboardEdit === true,
    people: entityList(record.people, PERSON_DOMAINS).slice(0, 8),
    emailImport: emailImportOf(record.emailImport),
    ridePhones: ridePhonesOf(record.ridePhones),
    vacuum: entityOf(record.vacuum, ['vacuum']),
    vacuumBattery: entityOf(record.vacuumBattery, ['sensor']),
    watch: entityList(record.watch, WATCH_DOMAINS).slice(0, 20),
  };
}

/** Every entity the Home page reads. */
export function homeControlEntities(settings: HomeControlSettings): string[] {
  return [
    ...settings.lights,
    ...settings.scenes,
    settings.indoorTemp,
    settings.heatingTarget,
    settings.priceSensor,
    settings.heatingStatus,
    settings.vacuum,
    settings.vacuumBattery,
    ...doorEntities(settings),
  ].filter(Boolean);
}

/** Fork: the lock and its door sensor. */
export function doorEntities(settings: HomeControlSettings): string[] {
  return [settings.lock, settings.doorSensor].filter(Boolean);
}
