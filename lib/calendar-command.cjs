'use strict';

/**
 * Fork: turn a /beacon-action/calendar-event body into a Home Assistant
 * command. 'update_one' and 'delete_one' are for one day of a repeating
 * series and must name it: with only a uid, Home Assistant takes them all.
 */
const OPS = { create: 'create', update: 'update', delete: 'delete', update_one: 'update', delete_one: 'delete' };

function calendarCommand(body) {
  const { op: sent, entity_id, uid, event, recurrence_id } = body || {};
  if (!sent || !entity_id) return { error: 'Missing op or entity_id' };
  const op = Object.hasOwn(OPS, sent) ? OPS[sent] : null;
  if (!op) return { error: 'op must be "create", "update", or "delete"' };
  if (op !== 'create' && !uid) return { error: 'Missing uid for update/delete' };
  if (op !== 'delete' && (!event || typeof event !== 'object')) return { error: `Missing event payload for ${op}` };
  const one = sent !== op;
  if (one && (typeof recurrence_id !== 'string' || !recurrence_id)) return { error: 'Missing recurrence_id' };
  return {
    command: {
      type: `calendar/event/${op}`,
      entity_id,
      ...(op === 'create' ? {} : { uid }),
      ...(op === 'delete' ? {} : { event }),
      ...(one ? { recurrence_id } : {}),
    },
  };
}

module.exports = { calendarCommand };
