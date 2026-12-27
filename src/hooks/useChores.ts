import { useState, useCallback, useMemo, useEffect, useRef, useSyncExternalStore } from 'react';
import { FamilyStore } from '../api/family';
import { getChoreResetTime, subscribeChoreResetTime } from '../api/chore-reset-time';
import { getChoreWeekStart, subscribeChoreWeekStart } from '../api/chore-week-start';
import { choreDayStatus, chorePeriod, chorePeriodKey, coveringCompletions, isLeftInPeriod, isOnChart, isScheduledOn, normalizeDaysOfWeek, type ChorePeriod } from '../api/chore-due';
import { choreDayKey } from '../api/date-keys';
import { activeHandovers, choresOnDay, type ChoreHandover } from '../api/chore-handover';
import { useTickingNow } from './useLocalCalendarDay';
import { Chore, ChoreCompletion, Streak, MemberEarnings, UNCREDITED_MEMBER_ID } from '../types/family';

/** Fork: fired when a tick finishes a person's chores for the day, the week or the month. */
export const ALL_DONE_EVENT = 'beacon:all-done';
export interface AllDoneDetail { memberId: string; period: ChorePeriod; key: string }

function announceAllDone(detail: AllDoneDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<AllDoneDetail>(ALL_DONE_EVENT, { detail }));
}

/**
 * Fork: each useChores() keeps its own copy, so a change made through one
 * tells the others to reload. Star totals then follow a tick straight away.
 */
const CHORES_CHANGED_EVENT = 'beacon:chores-changed';

export function useChores() {
  const self = useRef({});
  const announceChange = useCallback(() => {
    window.dispatchEvent(new CustomEvent(CHORES_CHANGED_EVENT, { detail: self.current }));
  }, []);
  const resetTime = useSyncExternalStore(subscribeChoreResetTime, getChoreResetTime, getChoreResetTime);
  const weekStartsOn = useSyncExternalStore(subscribeChoreWeekStart, getChoreWeekStart, getChoreWeekStart);
  const store = useMemo(() => new FamilyStore(), []);
  // As stored. `chores` below is the same list with today's handovers applied.
  const [storedChores, setStoredChores] = useState<Chore[]>(() => store.getChoresSync());
  const [handovers, setHandovers] = useState<ChoreHandover[]>(() => store.getHandoversSync());
  const [completions, setCompletions] = useState<ChoreCompletion[]>(() => store.getCompletionsSync());
  const [streaks, setStreaks] = useState<Streak[]>([]);
  const [loaded, setLoaded] = useState(false);
  // 30s keeps a custom chore-reset time (not just midnight). The tick also
  // jumps on local midnight and when the page wakes, so a wall display does
  // not wait out a suspended timer.
  const now = useTickingNow(30_000);

  const today = choreDayKey(now, null, resetTime);

  const chores = useMemo(
    () => choresOnDay(storedChores, handovers, today, weekStartsOn),
    [storedChores, handovers, today, weekStartsOn],
  );

  const refresh = useCallback(async () => {
    const [c, all, s, h] = await Promise.all([
      store.getChores(),
      store.getCompletions(),
      store.getStreaks(),
      store.getHandovers(),
    ]);
    setStoredChores(c);
    setHandovers(h);
    setCompletions(all);
    setStreaks(s);
  }, [store]);

  useEffect(() => {
    let cancelled = false;
    refresh().finally(() => {
      if (!cancelled) setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  useEffect(() => {
    const onChanged = (event: Event) => {
      if ((event as CustomEvent).detail !== self.current) void refresh();
    };
    window.addEventListener(CHORES_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(CHORES_CHANGED_EVENT, onChanged);
  }, [refresh]);

  const completionsToday = useMemo(
    () => completions.filter((entry) => choreDayKey(entry.completed_at, null, resetTime) === today),
    [completions, resetTime, today],
  );

  const statusFor = useCallback((chore: Chore, memberId: string | null) => {
    return choreDayStatus({
      chore,
      choreDay: today,
      completions,
      memberId,
      timeZone: null,
      resetTime,
      weekStartsOn,
    });
  }, [today, completions, resetTime, weekStartsOn]);

  const addChore = useCallback(
    async (chore: Omit<Chore, 'id'>) => {
      await store.addChore(chore);
      announceChange();
      await refresh();
    },
    [store, refresh, announceChange]
  );

  const updateChore = useCallback(
    async (id: string, data: Partial<Omit<Chore, 'id'>>) => {
      await store.updateChore(id, data);
      announceChange();
      await refresh();
    },
    [store, refresh, announceChange]
  );

  const removeChore = useCallback(
    async (id: string) => {
      await store.removeChore(id);
      announceChange();
      await refresh();
    },
    [store, refresh, announceChange]
  );

  const completeChore = useCallback(
    async (choreId: string, memberId: string, by?: 'guest') => {
      await store.completeChore(choreId, memberId, undefined, resetTime, by);
      announceChange();
      // Fork: read back here (not via refresh) so "all done" is
      // judged on the fresh data, then tell the celebration host.
      const [c, all, st, h] = await Promise.all([store.getChores(), store.getCompletions(), store.getStreaks(), store.getHandovers()]);
      setStoredChores(c);
      setHandovers(h);
      setCompletions(all);
      setStreaks(st);
      // Daily, weekly and monthly chores are celebrated on their own, so a
      // weekly one never holds up the day. One-time chores count as today's.
      const current = choresOnDay(c, h, today, weekStartsOn);
      const period = chorePeriod(current.find((chore) => chore.id === choreId));
      const mine = current.filter((chore) => chore.assigned_to.includes(memberId) && chorePeriod(chore) === period);
      const left = mine.some((chore) => isLeftInPeriod({
        chore, choreDay: today, completions: all, memberId, timeZone: null, resetTime, weekStartsOn,
      }));
      if (!left && mine.some((chore) => chore.id === choreId)) {
        announceAllDone({ memberId, period, key: chorePeriodKey(period, today, weekStartsOn) });
      }
    },
    [store, resetTime, today, weekStartsOn, announceChange]
  );

  /** Fork: pass a chore to someone else for today ('' = from nobody). False when they already have it. */
  const handOverChore = useCallback(
    async (choreId: string, from: string, to: string) => {
      const moved = await store.handOverChore(choreId, from, to, resetTime);
      if (moved) announceChange();
      await refresh();
      return moved;
    },
    [store, refresh, resetTime, announceChange]
  );

  /** Fork: whose chore this person is doing today ('' = nobody's), or null when it's their own. */
  const handedFrom = useCallback(
    (choreId: string, memberId: string): string | null => {
      const chore = storedChores.find((entry) => entry.id === choreId);
      if (!chore) return null;
      return activeHandovers(chore, handovers, today, weekStartsOn).find((entry) => entry.to === memberId)?.from ?? null;
    },
    [storedChores, handovers, today, weekStartsOn]
  );

  const uncompleteChore = useCallback(
    async (choreId: string, memberId: string) => {
      await store.uncompleteChore(choreId, memberId, resetTime);
      announceChange();
      await refresh();
    },
    [store, refresh, resetTime, announceChange]
  );

  const isChoreCompletedToday = useCallback(
    (choreId: string, memberId: string): boolean => {
      const chore = chores.find((entry) => entry.id === choreId);
      if (!chore) return false;
      return statusFor(chore, memberId).state === 'done';
    },
    [chores, statusFor]
  );

  const isChoreOnChart = useCallback(
    (choreId: string, memberId: string | null): boolean => {
      const chore = chores.find((entry) => entry.id === choreId);
      if (!chore) return false;
      return isOnChart(statusFor(chore, memberId).state);
    },
    [chores, statusFor]
  );

  const isChoreCheckedByGuest = useCallback(
    (choreId: string, memberId: string | null): boolean => {
      const chore = chores.find((entry) => entry.id === choreId);
      if (!chore) return false;
      return coveringCompletions({
        chore,
        choreDay: today,
        completions,
        memberId,
        timeZone: null,
        resetTime,
        weekStartsOn,
      }).some((entry) => entry.by === 'guest');
    },
    [chores, completions, today, resetTime, weekStartsOn]
  );

  const getStreakForMember = useCallback(
    (memberId: string): Streak => {
      return (
        streaks.find((s) => s.member_id === memberId) ?? {
          member_id: memberId,
          current: 0,
          longest: 0,
          last_completed: '',
        }
      );
    },
    [streaks]
  );

  const getChoresForMember = useCallback(
    (memberId: string): Chore[] => {
      return chores.filter((chore) => (
        chore.assigned_to.includes(memberId) && isOnChart(statusFor(chore, memberId).state)
      ));
    },
    [chores, statusFor]
  );

  /** Fork: how the day is going. Only today's chores count, unless there are none. */
  const getMemberProgress = useCallback(
    (memberId: string): { completed: number; total: number } => {
      const mine = getChoresForMember(memberId);
      const todays = mine.filter((chore) => chorePeriod(chore) === 'daily');
      const counted = todays.length > 0 ? todays : mine;
      const completed = counted.filter((chore) => statusFor(chore, memberId).state === 'done').length;
      return { completed, total: counted.length };
    },
    [getChoresForMember, statusFor]
  );

  const chartChores = useMemo(() => chores.filter((chore) => {
    if (chore.assigned_to.length === 0) return isOnChart(statusFor(chore, null).state);
    return chore.assigned_to.some((memberId) => isOnChart(statusFor(chore, memberId).state));
  }), [chores, statusFor]);

  /** Chores with days of the week that do not run today, for editing (#319). */
  const offDayChores = useMemo(() => chores.filter((chore) => (
    normalizeDaysOfWeek(chore.daysOfWeek).length > 0 && !isScheduledOn(chore, today)
  )), [chores, today]);

  const getEarningsForPeriod = useCallback(
    async (startDate: string, endDate: string): Promise<MemberEarnings[]> => {
      const period = await store.getCompletionsForPeriod(startDate, endDate);
      const choreMap = new Map(chores.map((c) => [c.id, c]));
      const earningsMap = new Map<string, MemberEarnings>();

      for (const comp of period) {
        if (comp.member_id === UNCREDITED_MEMBER_ID) continue;
        // A deleted chore's value is kept on its completions.
        const value = choreMap.get(comp.chore_id)?.value_cents ?? comp.value_cents;
        if (value === undefined) continue;

        const existing = earningsMap.get(comp.member_id) ?? {
          member_id: comp.member_id,
          total_cents: 0,
          chore_count: 0,
        };
        existing.total_cents += value;
        existing.chore_count += 1;
        earningsMap.set(comp.member_id, existing);
      }

      return Array.from(earningsMap.values()).sort(
        (a, b) => b.total_cents - a.total_cents
      );
    },
    [chores, store]
  );

  return {
    /** Today's chores: `assigned_to` is who has each one now. */
    chores,
    /** As stored, for editing. */
    storedChores,
    handOverChore,
    handedFrom,
    chartChores,
    offDayChores,
    weekStartsOn,
    completions,
    completionsToday,
    streaks,
    loaded,
    addChore,
    updateChore,
    removeChore,
    completeChore,
    uncompleteChore,
    isChoreCompletedToday,
    isChoreOnChart,
    isChoreCheckedByGuest,
    getStreakForMember,
    getChoresForMember,
    getMemberProgress,
    getEarningsForPeriod,
    refresh,
  };
}
