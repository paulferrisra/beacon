export type Leg = 'there' | 'home';
/** 'm:<member id>', 'bus', 'self', 'none' or 't:<name>'. */
export type RideLegs = Partial<Record<Leg, string>>;
export interface Rides {
  days: Record<string, RideLegs>;
  usual: Record<string, RideLegs>;
}
export interface RideMember {
  id: string;
  name: string;
  role: 'parent' | 'child';
  calendar_entity?: string;
  additional_calendar_entities?: string[];
}
export interface RideEvent {
  title: string;
  calendarId: string;
  start: string;
  end: string;
  allDay: boolean;
  description?: string;
  location?: string;
}
type Keyed = Pick<RideEvent, 'title' | 'calendarId' | 'start'>;
export const LEGS: Leg[];
export function normalizeRides(value: unknown): Rides;
export function dayKey(event: Keyed): string;
export function usualKey(event: Keyed): string;
export function ridesFor(event: Keyed & { description?: string }, rides: Rides, members: readonly RideMember[]): RideLegs;
export function rideKids<M extends RideMember>(event: RideEvent, members: readonly M[]): M[];
export function missingLegs(event: RideEvent, rides: Rides, members: readonly RideMember[]): Leg[];
export function clashFor<E extends RideEvent>(event: RideEvent, leg: Leg, rides: Rides, members: readonly RideMember[], events: readonly E[]): E | null;
export function withRides(rides: Rides, event: Keyed & { description?: string }, legs: RideLegs, every: boolean, now: number): Rides;
