/** Fork: one short line saying why a dinner is suggested. */
import type { useTranslation } from '../../i18n';
import { dayNumber } from './choices';
import type { Suggestion, SuggestionReason } from './suggest';

type T = ReturnType<typeof useTranslation>['t'];

export function agoText(days: number, t: T): string {
  if (days <= 0) return t('common.today');
  if (days === 1) return t('dinners.yesterday');
  return days < 14 ? t('dinners.daysAgo', { n: days }) : t('dinners.weeksAgo', { n: Math.round(days / 7) });
}

export function oftenText(every: number | undefined, t: T): string {
  return every === 14 ? t('dinners.often14') : every === 28 ? t('dinners.often28') : t('dinners.oftenNone');
}

/**
 * Ages count from today, not from the day being planned. A dish whose last
 * time is today or later is on the plan, not eaten: say which day.
 */
export function reasonText(reason: SuggestionReason, t: T, today: string, locale: string): string {
  const now = dayNumber(today);
  const ago = (lastDay: number) => now - lastDay;
  const plannedFor = (lastDay: number) => t('dinners.plannedFor', {
    day: new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(lastDay * 86_400_000)),
  });
  if ((reason.kind === 'gap' || reason.kind === 'missed') && reason.lastDay != null && reason.lastDay >= now) {
    return plannedFor(reason.lastDay);
  }
  switch (reason.kind) {
    case 'due': return t(reason.every === 28 ? 'dinners.due28' : 'dinners.due14');
    case 'missed': return reason.lastDay == null ? t('dinners.missedNever') : t('dinners.missed', { n: Math.floor(ago(reason.lastDay) / 7) });
    case 'new': return reason.from ? t('dinners.newFrom', { name: reason.from }) : t('dinners.new');
    case 'gap': return reason.lastDay == null ? t('dinners.notYet') : t('dinners.lastHad', { when: agoText(ago(reason.lastDay), t) });
  }
}

/** The reason, with "Winter" or "Summer" in front for a seasonal dish. */
export function suggestionText(s: Suggestion, t: T, today: string, locale: string): string {
  const reason = reasonText(s.reason, t, today, locale);
  return s.season ? `${t(s.season === 'winter' ? 'dinners.winter' : 'dinners.summer')} · ${reason}` : reason;
}

/** "With Naan, Raita", or '' when it goes with nothing. */
export function withText(names: string[], t: T): string {
  return names.length ? t('dinners.withDishes', { names: names.join(', ') }) : '';
}
