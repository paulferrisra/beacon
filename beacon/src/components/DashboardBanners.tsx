/**
 * Fork: the strip above the dashboard calendar. Countdown bars (events
 * someone chose to count down to, and birthdays a month and a half out),
 * then events added from forwarded emails, each with an Undo.
 */
import { useCallback, useEffect, useState } from 'react';
import { Cake, CalendarHeart, Mail, X } from 'lucide-react';
import { callBeaconAction, getBeaconAction } from '../api/ha-rest';
import { localDayKey } from '../api/date-keys';
import { countdownBars, type CountdownBar } from '../countdowns/model';
import { useCountdowns } from '../countdowns/useCountdowns';
import { useTranslation } from '../i18n';
import type { FamilyMember } from '../types/family';

interface EmailImport {
  id: string;
  at: string;
  from: string;
  subject: string;
  status: 'added' | 'nothing' | 'failed';
  events: { index: number; title: string; date: string; allDay: boolean; start: string; undone: boolean }[];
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

  if (imports.length === 0) return null;
  return (
    <ul className="email-imports" aria-label={t('emailImport.title')}>
      {imports.map((item) => {
        const head = item.status === 'added'
          ? t('emailImport.added', { name: item.from })
          : item.status === 'failed'
            ? t('emailImport.failed', { name: item.from })
            : t('emailImport.nothing', { name: item.from });
        return (
          <li key={item.id} className={`email-import email-import--${item.status}`}>
            <Mail size={20} className="email-import-icon" aria-hidden="true" />
            <div className="email-import-body">
              <div className="email-import-head">
                <span>{head}</span>
                {item.subject && <span className="email-import-subject">{item.subject}</span>}
              </div>
              {item.events.map((e) => (
                <div key={e.index} className={`email-import-event ${e.undone ? 'email-import-event--undone' : ''}`}>
                  <span className="email-import-event-title">{e.title}</span>
                  <span className="email-import-event-when">{eventWhen(e, locale)}</span>
                  {e.undone ? (
                    <span className="email-import-removed">{t('emailImport.removed')}</span>
                  ) : (
                    <button
                      type="button"
                      className="email-import-undo"
                      disabled={busy !== ''}
                      onClick={() => act(`${item.id}:${e.index}`, { op: 'undo', id: item.id, index: e.index })}
                    >
                      {t('emailImport.undo')}
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              className="email-import-dismiss"
              aria-label={t('emailImport.dismiss')}
              disabled={busy !== ''}
              onClick={() => act(item.id, { op: 'dismiss', id: item.id })}
            >
              <X size={18} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function DashboardBanners({ members }: { members: FamilyMember[] }) {
  const countdowns = useCountdowns();
  const today = localDayKey(new Date());
  const bars = countdownBars(countdowns, members, today);
  return (
    <div className="dash-banners">
      {bars.length > 0 && (
        <ul className="countdowns">
          {bars.map((bar) => <CountdownRow key={bar.id} bar={bar} />)}
        </ul>
      )}
      <EmailImports />
    </div>
  );
}
