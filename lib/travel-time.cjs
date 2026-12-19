'use strict';

/**
 * Fork: drive time from home to an event's location, for "Leave in 15 min"
 * on the dashboard's Next up card. Uses Home Assistant's free Waze Travel
 * Time integration (its get_travel_times action); off until that
 * integration is added in Home Assistant. Only the event's location text
 * goes to Waze, through Home Assistant – the origin is the home zone.
 */

const CACHE_MS = 10 * 60_000;
const SERVICES_MS = 10 * 60_000;
const MAX_DESTINATION = 200;

/** Waze's region for a Home Assistant country code. */
function regionFor(country) {
  const code = String(country || '').toUpperCase();
  if (code === 'US') return 'us';
  if (code === 'CA') return 'na';
  if (code === 'IL') return 'il';
  if (code === 'AU' || code === 'NZ') return 'au';
  return 'eu';
}

/** Shortest route in whole minutes, or null when there isn't one. */
function minutesFrom(response) {
  const routes = response?.service_response?.routes ?? response?.routes;
  if (!Array.isArray(routes)) return null;
  const durations = routes
    .map((route) => Number(route?.duration))
    .filter((n) => Number.isFinite(n) && n >= 0);
  return durations.length > 0 ? Math.round(Math.min(...durations)) : null;
}

/**
 * deps: haRequest(method, path, body) → data (throws on failure), now() → ms.
 */
function createTravelTime(deps) {
  const now = deps.now ?? (() => Date.now());
  const cache = new Map();
  let services = { at: -Infinity, available: false, region: 'eu' };

  async function available() {
    if (now() - services.at < SERVICES_MS) return services;
    let ok = false;
    let region = 'eu';
    try {
      const list = await deps.haRequest('GET', '/api/services');
      ok = Array.isArray(list) && list.some((d) => d?.domain === 'waze_travel_time'
        && d.services && Object.prototype.hasOwnProperty.call(d.services, 'get_travel_times'));
      if (ok) {
        const config = await deps.haRequest('GET', '/api/config');
        region = regionFor(config?.country);
      }
    } catch {
      ok = false;
    }
    services = { at: now(), available: ok, region };
    return services;
  }

  /** { available, minutes } – minutes is null when Waze found no route. */
  async function lookup(destination) {
    const place = typeof destination === 'string' ? destination.trim().slice(0, MAX_DESTINATION) : '';
    if (!place) return { available: false, minutes: null };
    const status = await available();
    if (!status.available) return { available: false, minutes: null };

    const key = place.toLowerCase();
    const hit = cache.get(key);
    if (hit && now() - hit.at < CACHE_MS) return { available: true, minutes: hit.minutes };

    let minutes = null;
    try {
      const response = await deps.haRequest('POST', '/api/services/waze_travel_time/get_travel_times?return_response', {
        origin: 'zone.home',
        destination: place,
        region: status.region,
        realtime: true,
      });
      minutes = minutesFrom(response);
    } catch {
      minutes = null;
    }
    cache.set(key, { at: now(), minutes });
    if (cache.size > 50) cache.delete(cache.keys().next().value);
    return { available: true, minutes };
  }

  return { lookup };
}

module.exports = { createTravelTime, regionFor, minutesFrom };
