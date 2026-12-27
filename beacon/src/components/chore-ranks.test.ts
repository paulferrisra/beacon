import { describe, expect, it } from 'vitest';
import { choreWeekRange, rankMembers } from './chore-ranks';

const e = (member_id: string, total_cents: number, chore_count: number) => ({ member_id, total_cents, chore_count });

describe('rankMembers', () => {
  it('shares first place on a tie, whatever the order, and skips second', () => {
    const tied = [e('robin', 100, 1), e('milo', 200, 2), e('ivy', 200, 2)];
    for (const list of [tied, [...tied].reverse()]) {
      const ranks = rankMembers(list);
      expect([ranks.get('milo'), ranks.get('ivy'), ranks.get('robin')]).toEqual([1, 1, 3]);
    }
  });

  it('splits equal earnings by chores done', () => {
    const ranks = rankMembers([e('milo', 200, 1), e('ivy', 200, 2)]);
    expect([ranks.get('ivy'), ranks.get('milo')]).toEqual([1, 2]);
  });
});

describe('choreWeekRange', () => {
  it('follows the week-start setting', () => {
    const sunday = new Date(2026, 10, 22, 12);
    expect(choreWeekRange(sunday, 1)).toEqual(['2026-11-16', '2026-11-22']);
    expect(choreWeekRange(sunday, 0)).toEqual(['2026-11-22', '2026-11-28']);
    expect(choreWeekRange(new Date(2026, 10, 23, 0, 5), 1)).toEqual(['2026-11-23', '2026-11-29']);
  });
});
