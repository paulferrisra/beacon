import { useCallback, useEffect, useState } from 'react';
import { loadData, loadDataSync, saveData } from '../api/beacon-store';
import { useChores } from '../hooks/useChores';
import {
  REDEMPTIONS_KEY,
  REWARDS_KEY,
  newId,
  normalizeRedemptions,
  normalizeRewards,
  type Redemption,
  type Reward,
} from './model';

/**
 * Fork: rewards, redemptions and stars earned. Writes reload the latest copy
 * first, so two screens don't overwrite each other's changes.
 * Pass the screen's own chores so stars move as soon as a chore is ticked.
 */
export function useRewards(starMode = true, shared?: ReturnType<typeof useChores>) {
  const [rewards, setRewards] = useState<Reward[]>(() => normalizeRewards(loadDataSync(REWARDS_KEY, [])));
  const [redemptions, setRedemptions] = useState<Redemption[]>(() => normalizeRedemptions(loadDataSync(REDEMPTIONS_KEY, [])));
  const [earned, setEarned] = useState<Record<string, number>>({});
  const own = useChores();
  const { getEarningsForPeriod, completions } = shared ?? own;

  const refresh = useCallback(async () => {
    const [r, d] = await Promise.all([loadData(REWARDS_KEY, []), loadData(REDEMPTIONS_KEY, [])]);
    setRewards(normalizeRewards(r));
    setRedemptions(normalizeRedemptions(d));
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 60_000);
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  // Stars earned, all time: each chore's star value in star mode (value_cents
  // holds stars × 100), otherwise one star per chore.
  useEffect(() => {
    let cancelled = false;
    getEarningsForPeriod('1970-01-01', '2999-12-31').then((rows) => {
      if (cancelled) return;
      setEarned(Object.fromEntries(rows.map((row) => [
        row.member_id,
        starMode ? Math.round(row.total_cents / 100) : row.chore_count,
      ])));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [getEarningsForPeriod, completions, starMode]);

  const saveReward = useCallback(async (reward: Omit<Reward, 'id'> & { id?: string }) => {
    const latest = normalizeRewards(await loadData(REWARDS_KEY, []));
    const next = reward.id && latest.some((r) => r.id === reward.id)
      ? latest.map((r) => (r.id === reward.id ? { ...reward, id: r.id } : r))
      : [...latest, { ...reward, id: newId('rw') }];
    setRewards(next);
    await saveData(REWARDS_KEY, next, { awaitServer: true });
  }, []);

  const deleteReward = useCallback(async (id: string) => {
    const next = normalizeRewards(await loadData(REWARDS_KEY, [])).filter((r) => r.id !== id);
    setRewards(next);
    await saveData(REWARDS_KEY, next, { awaitServer: true });
  }, []);

  const redeem = useCallback(async (reward: Reward, memberId: string) => {
    const latest = normalizeRedemptions(await loadData(REDEMPTIONS_KEY, []));
    const next = [...latest, {
      id: newId('rd'),
      reward_id: reward.id,
      member_id: memberId,
      name: reward.name,
      emoji: reward.emoji,
      stars: reward.stars,
      at: new Date().toISOString(),
    }];
    setRedemptions(next);
    await saveData(REDEMPTIONS_KEY, next, { awaitServer: true });
  }, []);

  /** Take back a redemption (pressed by mistake). */
  const undoRedemption = useCallback(async (id: string) => {
    const next = normalizeRedemptions(await loadData(REDEMPTIONS_KEY, [])).filter((r) => r.id !== id);
    setRedemptions(next);
    await saveData(REDEMPTIONS_KEY, next, { awaitServer: true });
  }, []);

  return { rewards, redemptions, earned, saveReward, deleteReward, redeem, undoRedemption, refresh };
}
