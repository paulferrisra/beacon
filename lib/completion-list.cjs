'use strict';

/** Fork: put ticks in or take them out of a completion list. Used by the hub and the screens. */

const keyOf = (entry) => `${entry.chore_id}|${entry.member_id}|${entry.completed_at}`;

function applyCompletionChanges(list, changes) {
  const next = [...list];
  for (const { op, entry } of changes) {
    const key = keyOf(entry);
    const index = next.findIndex((row) => row && keyOf(row) === key);
    if (op === 'remove') {
      if (index !== -1) next.splice(index, 1);
    } else if (index === -1) next.push(entry);
    else next[index] = entry;
  }
  return next;
}

module.exports = { applyCompletionChanges };
