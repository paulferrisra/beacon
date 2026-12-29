/**
 * Fork: the strip above the dashboard calendar. Countdown bars (events
 * someone chose to count down to, and birthdays a month and a half out),
 * then events and recipes added from forwarded emails, each with an Undo.
 */
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Cake, CalendarHeart, CalendarPlus, ChefHat, ChevronRight, Mail, X } from 'lucide-react';
import { callBeaconAction, getBeaconAction } from '../api/ha-rest';
import { localDayKey } from '../api/date-keys';
import { countdownBars, type CountdownBar } from '../countdowns/model';
import { useCountdowns } from '../countdowns/useCountdowns';
import type { HomeControlSettings } from '../home-control/settings';
import { useTranslation } from '../i18n';
import { RidesBanner } from '../rides/RidesBanner';
import type { CalendarEvent } from '../types';
import type { FamilyMember } from '../types/family';
import { AttentionLine } from './home/AttentionLine';

interface EmailImport {
  id: string;
  at: string;
  from: string;
  subject: string;
  status: 'added' | 'nothing' | 'failed';
  events: { index: number; title: string; date: string; allDay: boolean; start: string; undone: boolean }[];
  recipes?: { index: number; id: string; name: string; updated: boolean; undone: boolean }[];
  /** Recipe links the hub couldn't read (sites that block it). */
  missedLinks?: { host: string }[];
}

function useLocale() {
  const { lang } = useTranslation();
  return lang === 'en' ? 'en-GB' : lang;
}

function CountdownRow({ bar }: { bar: CountdownBar }) {
  const { t } = useTranslation();
  const when = bar.days === 0
    ? t('countdown.today')
    : bar.days === 1 ? t('countdown.tomorrow') : t('countdown.inDays', { count: bar.days });
  const title = bar.kind === 'birthday'
    ? (bar.age ? t('countdown.turns', { name: bar.title, age: bar.age }) : t('countdown.birthday', { name: bar.title }))
    : bar.title;
  const Icon = bar.kind === 'birthday' ? Cake : CalendarHeart;
  return (
    <li className={`countdown ${bar.days === 0 ? 'countdown--today' : ''}`} style={bar.color ? { ['--countdown-color' as string]: bar.color } : undefined}>
      <div className="countdown-fill" style={{ width: `${Math.max(4, bar.progress * 100)}%` }} aria-hidden="true" />
      <Icon size={20} className="countdown-icon" aria-hidden="true" />
      <span className="countdown-title">{title}</span>
      <span className="countdown-when">{when}</span>
    </li>
  );
}

function eventWhen(e: EmailImport['events'][number], locale: string): string {
  const day = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${e.date}T00:00:00Z`));
  return e.allDay || !e.start ? day : `${day} ${e.start}`;
}

function EmailImports() {
  const { t } = useTranslation();
  const locale = useLocale();
  const [imports, setImports] = useState<EmailImport[]>([]);
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await getBeaconAction('/beacon-action/email-imports') as { imports?: EmailImport[] };
      setImports(Array.isArray(data?.imports) ? data.imports : []);
    } catch {
      /* standalone or offline: nothing to show */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 60_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const act = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    try {
      await callBeaconAction('/beacon-action/email-imports', body);
    } finally {
      setBusy('');
      void refresh();
    }
  };

  // Close the list once everything in it is gone, so the next email doesn't open it.
  useEffect(() => { if (imports.length === 0) setOpen(false); }, [imports.length]);

  if (imports.length === 0) return null;
  // One line on the dashboard, so the calendar keeps its room; tap it for the list with Undo.
  const senders = [...new Set(imports.map((item) => item.from))];
  const title = senders.length === 1 ? t('emailImport.fromName', { name: senders[0] }) : t('emailImport.title');
  const names = imports.flatMap((item) => [
    ...item.events.filter((e) => !e.undone).map((e) => e.title),
    ...(item.recipes ?? []).filter((r) => !r.undone).map((r) => r.name),
  ]);
  const problems = imports.some((item) => item.status === 'failed' || (item.missedLinks ?? []).length > 0);
  const summary = names.length ? names.join(', ') : t('emailImport.nothingShort');
  const dismissAll = async () => {
    setBusy('all');
    try {
      for (const item of imports) await callBeaconAction('/beacon-action/email-imports', { op: 'dismiss', id: item.id });
    } finally {
      setBusy('');
      setOpen(false);
      void refresh();
    }
  };
  const undoButton = (key: string, body: Record<string, unknown>) => (
    <button type="button" className="email-import-undo" disabled={busy !== ''} onClick={() => act(key, body)}>
      {t('emailImport.undo')}
    </button>
  );
  return (
    <>
      <div className={`email-imports ${problems ? 'email-imports--problem' : ''}`}>
        <button type="button" className="email-imports-open" onClick={() => setOpen(true)}>
          <Mail size={18} className="email-import-icon" aria-hidden="true" />
          <span className="email-imports-title">{title}</span>
          <span className="email-imports-summary">{summary}</span>
          <ChevronRight size={18} className="email-import-icon" aria-hidden="true" />
        </button>
        <button type="button" className="email-import-dismiss" aria-label={t('emailImport.dismiss')} disabled={busy !== ''} onClick={() => { void dismissAll(); }}>
          <X size={18} />
        </button>
      </div>
      {open && createPortal(
        <div className="recipe-dialog-backdrop" onClick={() => setOpen(false)}>
          <div className="recipe-dialog email-import-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
            <header className="recipe-dialog-head">
              <h2>{title}</h2>
              <button type="button" className="cook-icon-btn" onClick={() => setOpen(false)} aria-label={t('common.close')}><X size={20} /></button>
            </header>
            <ul className="email-import-rows">
              {imports.map((item) => {
                const who = senders.length > 1 ? item.from : '';
                if (item.status !== 'added' && (item.missedLinks ?? []).length === 0) {
                  return (
                    <li key={item.id} className="email-import-row email-import-row--note">
                      {item.status === 'failed' ? t('emailImport.failed', { name: item.from }) : t('emailImport.nothing', { name: item.from })}
                      {item.subject ? ` – ${item.subject}` : ''}
                    </li>
                  );
                }
                return [
                  ...item.events.map((e) => (
                    <li key={`${item.id}:e${e.index}`} className={`email-import-row ${e.undone ? 'email-import-row--undone' : ''}`}>
                      <CalendarPlus size={18} className="email-import-row-icon" aria-hidden="true" />
                      <span className="email-import-row-title">{e.title}</span>
                      <span className="email-import-row-meta">{[eventWhen(e, locale), who].filter(Boolean).join(' · ')}</span>
                      {e.undone ? <span className="email-import-removed">{t('emailImport.removed')}</span> : undoButton(`${item.id}:${e.index}`, { op: 'undo', id: item.id, index: e.index })}
                    </li>
                  )),
                  ...(item.recipes ?? []).map((r) => (
                    <li key={`${item.id}:r${r.index}`} className={`email-import-row ${r.undone ? 'email-import-row--undone' : ''}`}>
                      <ChefHat size={18} className="email-import-row-icon" aria-hidden="true" />
                      <span className="email-import-row-title">{r.name}</span>
                      <span className="email-import-row-meta">{[r.updated ? t('emailImport.recipeUpdated') : '', who].filter(Boolean).join(' · ')}</span>
                      {r.updated ? null : r.undone
                        ? <span className="email-import-removed">{t('emailImport.removed')}</span>
                        : undoButton(`${item.id}:r${r.index}`, { op: 'undo-recipe', id: item.id, index: r.index })}
                    </li>
                  )),
                  ...(item.missedLinks ?? []).map((l, i) => (
                    <li key={`${item.id}:l${i}`} className="email-import-row email-import-row--note">{t('emailImport.missedLink', { host: l.host })}</li>
                  )),
                ];
              })}
            </ul>
            <footer className="recipe-dialog-foot">
              <button type="button" className="recipe-secondary" disabled={busy !== ''} onClick={() => { void dismissAll(); }}>{t('emailImport.clear')}</button>
              <button type="button" className="recipes-add" onClick={() => setOpen(false)}>{t('common.done')}</button>
            </footer>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

export function DashboardBanners({ members, events = [], timeFormat = '24h', rides = false, homeControl }: {
  members: FamilyMember[];
  events?: CalendarEvent[];
  timeFormat?: string;
  /** Show the drop-off and pick-up line. Off for guests. */
  rides?: boolean;
  /** Show the "something's wrong" line. Left out for guests. */
  homeControl?: HomeControlSettings;
}) {
  const countdowns = useCountdowns();
  const today = localDayKey(new Date());
  const bars = countdownBars(countdowns, members, today);
  return (
    <div className="dash-banners">
      {homeControl && <AttentionLine settings={homeControl} />}
      {bars.length > 0 && (
        <ul className="countdowns">
          {bars.map((bar) => <CountdownRow key={bar.id} bar={bar} />)}
        </ul>
      )}
      {rides && <RidesBanner events={events} members={members} timeFormat={timeFormat} />}
      <EmailImports />
    </div>
  );
}
