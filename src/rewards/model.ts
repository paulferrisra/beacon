/**
 * Fork: rewards to save stars towards. One completed chore earns one star.
 * Spending is a list of redemptions, so a balance is never stored and can't drift.
 */

export interface Reward {
  id: string;
  name: string;
  emoji: string;
  /** Stars it costs. */
  stars: number;
  /** Who can get it. Empty means every child. */
  member_ids: string[];
}

export interface Redemption {
  id: string;
  reward_id: string;
  member_id: string;
  /** Copied when redeemed, so history survives the reward being edited or deleted. */
  name: string;
  emoji: string;
  stars: number;
  at: string;
}

/** Pictures for rewards: outings, activities, treats, things to buy, time together. */
export const REWARD_EMOJIS = [
  '🎁', '🎬', '🍿', '🎡', '🎢', '🎪', '🎭', '🦁', '🏰', '🏖️', '⛺', '🚂',
  '🎨', '🎳', '🏊', '⛸️', '🛷', '⛷️', '⚽', '🚴', '🐴', '🎣', '🎤', '💃',
  '🍦', '🍕', '🍔', '🍣', '🥞', '🍩', '🍫', '🍬',
  '🛍️', '💰', '📚', '👟', '👗', '🎧', '🤖', '🎀',
  '🎮', '📺', '📱', '🎲', '👫', '🌙', '💅', '🎉',
];

export const REWARDS_KEY = 'beacon_rewards';
export const REDEMPTIONS_KEY = 'beacon_reward_redemptions';

export function normalizeRewards(value: unknown): Reward[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): Reward[] => {
    if (!raw || typeof raw !== 'object') return [];
    const r = raw as Record<string, unknown>;
    const stars = Math.round(Number(r.stars));
    if (typeof r.id !== 'string' || typeof r.name !== 'string' || !r.name.trim() || !(stars > 0)) return [];
    return [{
      id: r.id,
      name: r.name.trim(),
      emoji: typeof r.emoji === 'string' && r.emoji.trim() ? r.emoji.trim() : '🎁',
      stars,
      member_ids: Array.isArray(r.member_ids) ? r.member_ids.filter((m): m is string => typeof m === 'string') : [],
    }];
  });
}

export function normalizeRedemptions(value: unknown): Redemption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): Redemption[] => {
    if (!raw || typeof raw !== 'object') return [];
    const r = raw as Record<string, unknown>;
    const stars = Math.round(Number(r.stars));
    if (typeof r.id !== 'string' || typeof r.member_id !== 'string' || !(stars > 0)) return [];
    return [{
      id: r.id,
      reward_id: typeof r.reward_id === 'string' ? r.reward_id : '',
      member_id: r.member_id,
      name: typeof r.name === 'string' ? r.name : '',
      emoji: typeof r.emoji === 'string' ? r.emoji : '🎁',
      stars,
      at: typeof r.at === 'string' ? r.at : '',
    }];
  });
}

/** Rewards this person can get, cheapest first. */
export function rewardsFor(rewards: Reward[], memberId: string): Reward[] {
  return rewards
    .filter((r) => r.member_ids.length === 0 || r.member_ids.includes(memberId))
    .sort((a, b) => a.stars - b.stars || a.name.localeCompare(b.name));
}

/** The one to show when there's room for one: the best they can get now, else the closest to reach. */
export function nextReward(rewards: Reward[], balance: number): Reward | undefined {
  const byStars = [...rewards].sort((a, b) => a.stars - b.stars);
  return byStars.filter((r) => r.stars <= balance).pop() ?? byStars[0];
}

export function starsSpent(redemptions: Redemption[], memberId: string): number {
  return redemptions.filter((r) => r.member_id === memberId).reduce((sum, r) => sum + r.stars, 0);
}

/** Stars left: earned minus spent, never below zero. */
export function starBalance(earned: number, redemptions: Redemption[], memberId: string): number {
  return Math.max(0, earned - starsSpent(redemptions, memberId));
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
