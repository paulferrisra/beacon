import { describe, expect, it } from 'vitest';
import { nextReward, normalizeRedemptions, normalizeRewards, rewardsFor, starBalance } from './model';

describe('rewards (fork)', () => {
  const rewards = normalizeRewards([
    { id: 'a', name: 'Pottery painting', emoji: '🎨', stars: 50, member_ids: [] },
    { id: 'b', name: 'Movie night', stars: 20, member_ids: ['milo'] },
    { id: 'c', name: '', stars: 5 },
    { id: 'd', name: 'Free', stars: 0 },
  ]);

  it('drops rewards with no name or price and defaults the emoji', () => {
    expect(rewards.map((r) => r.id)).toEqual(['a', 'b']);
    expect(rewards[1].emoji).toBe('🎁');
  });

  it('lists what each child can get, cheapest first', () => {
    expect(rewardsFor(rewards, 'milo').map((r) => r.id)).toEqual(['b', 'a']);
    expect(rewardsFor(rewards, 'ivy').map((r) => r.id)).toEqual(['a']);
  });

  it('takes spent stars off what was earned, never below zero', () => {
    const spent = normalizeRedemptions([
      { id: 'r1', reward_id: 'b', member_id: 'milo', stars: 20, name: 'Movie night' },
      { id: 'r2', reward_id: 'b', member_id: 'ivy', stars: 20 },
    ]);
    expect(starBalance(32, spent, 'milo')).toBe(12);
    expect(starBalance(5, spent, 'ivy')).toBe(0);
  });

  it('shows the best reward within reach, else the closest one', () => {
    expect(nextReward(rewards, 5)?.id).toBe('b');
    expect(nextReward(rewards, 30)?.id).toBe('b');
    expect(nextReward(rewards, 60)?.id).toBe('a');
    expect(nextReward([], 60)).toBeUndefined();
  });
});
