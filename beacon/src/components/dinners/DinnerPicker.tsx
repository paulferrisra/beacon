/**
 * Fork: choose a dinner. Search first; then Suggested for this day,
 * Regulars, Recent, Not had in a while and All recipes. Favourites and
 * Quick filter every section.
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, Heart, Search, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { formatMinutes } from '../../recipes/model';
import { recipeThumbUrl } from '../recipes/image';
import { matches, QUICK_MINUTES, type DinnerChoice, type RecentDinner } from './choices';
import { agoText, oftenText, suggestionText, withText } from './reason';
import type { Suggestion } from './suggest';

const A_WHILE_DAYS = 42;

export function DinnerPicker({ title, choices, recent, since, today, locale, suggested, current, onPick, onRemove, onClose }: {
  title: string;
  choices: DinnerChoice[];
  recent: RecentDinner[];
  /** recipe id → days since last planned. */
  since: Map<string, number>;
  today: string;
  locale: string;
  suggested: Suggestion[];
  /** The dinner already planned, if any. */
  current?: string;
  onPick: (choice: DinnerChoice) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [quick, setQuick] = useState(false);
  const [favourites, setFavourites] = useState(false);
  const [other, setOther] = useState('');

  const filter = (choice: DinnerChoice) => matches(choice, query)
    && (!favourites || choice.favourite === true)
    && (!quick || (choice.totalMinutes != null && choice.totalMinutes > 0 && choice.totalMinutes <= QUICK_MINUTES));
  const shown = useMemo(() => choices.filter(filter), [choices, query, quick, favourites]); // eslint-disable-line react-hooks/exhaustive-deps
  const browsing = !query.trim();
  const suggestedShown = browsing ? suggested.filter((s) => filter(s.choice)) : [];
  const regulars = browsing ? shown.filter((choice) => choice.every) : [];
  const recentShown = browsing ? recent.filter((item) => filter(item.choice)).slice(0, 8) : [];
  const aWhile = browsing
    ? shown.filter((choice) => !choice.every && (since.get(choice.id) ?? 0) >= A_WHILE_DAYS)
      .sort((a, b) => (since.get(b.id) ?? 0) - (since.get(a.id) ?? 0)).slice(0, 8)
    : [];
  const ago = (days: number) => agoText(days, t);
  const lastHad = (choice: DinnerChoice) => {
    const days = since.get(choice.id);
    return days == null ? undefined : t('dinners.lastHad', { when: ago(days) });
  };

  // On <body>, so it sits above the voice buttons and the sidebar.
  return createPortal(
    <div className="recipe-dialog-backdrop" onClick={onClose}>
      <div className="recipe-dialog dinner-picker" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="recipe-dialog-head">
          <h2>{title}</h2>
          <button type="button" className="cook-icon-btn" onClick={onClose} aria-label={t('recipes.cancel')}><X size={20} /></button>
        </header>

        <div className="dinner-picker-tools">
          <label className="recipes-search dinner-picker-search">
            <Search size={18} aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('recipes.search')} aria-label={t('recipes.search')} />
          </label>
          <button type="button" className={`cook-chip ${quick ? 'cook-chip--on' : ''}`} aria-pressed={quick} onClick={() => setQuick((v) => !v)}>
            <Clock size={16} /> {t('dinners.quick')}
          </button>
          <button type="button" className={`cook-chip ${favourites ? 'cook-chip--on' : ''}`} aria-pressed={favourites} onClick={() => setFavourites((v) => !v)}>
            <Heart size={16} /> {t('dinners.favourites')}
          </button>
        </div>

        <div className="dinner-picker-list">
          {suggestedShown.length > 0 && (
            <Section title={t('dinners.suggested')}>
              {suggestedShown.map((s) => (
                <li key={s.choice.id}><ChoiceRow choice={s.choice} note={[withText(s.extras.map((c) => c.name), t), suggestionText(s, t, today, locale)].filter(Boolean).join(' · ')} current={current} onPick={onPick} /></li>
              ))}
            </Section>
          )}
          {regulars.length > 0 && (
            <Section title={t('dinners.regulars')}>
              {regulars.map((choice) => (
                <li key={choice.id}>
                  <ChoiceRow choice={choice} note={[oftenText(choice.every, t), lastHad(choice)].filter(Boolean).join(' · ')} current={current} onPick={onPick} />
                </li>
              ))}
            </Section>
          )}
          {recentShown.length > 0 && (
            <section>
              <h3 className="cook-heading">{t('dinners.recent')}</h3>
              <ul className="dinner-choices">
                {recentShown.map((item) => (
                  <li key={`${item.choice.id}-${item.choice.name}`}>
                    <ChoiceRow choice={item.choice} note={ago(item.daysAgo)} current={current} onPick={onPick} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {aWhile.length > 0 && (
            <Section title={t('dinners.whileAgo')}>
              {aWhile.map((choice) => (
                <li key={choice.id}><ChoiceRow choice={choice} note={lastHad(choice)} current={current} onPick={onPick} /></li>
              ))}
            </Section>
          )}

          <section>
            <h3 className="cook-heading">{query.trim() ? t('dinners.matches') : t('dinners.all')}</h3>
            {shown.length === 0 ? (
              <p className="recipe-note">{t('recipes.noMatch')}</p>
            ) : (
              <ul className="dinner-choices">
                {shown.map((choice) => (
                  <li key={choice.id}>
                    <ChoiceRow choice={choice} current={current} onPick={onPick} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <form
          className="dinner-picker-other"
          onSubmit={(e) => {
            e.preventDefault();
            const name = other.trim();
            if (name) onPick({ id: '', name: name.slice(0, 120), ingredients: [], cookable: false });
          }}
        >
          <input className="recipe-input" value={other} onChange={(e) => setOther(e.target.value)} placeholder={t('dinners.otherPlaceholder')} aria-label={t('dinners.other')} />
          <button type="submit" className="recipe-secondary" disabled={!other.trim()}>{t('dinners.set')}</button>
          {onRemove && <button type="button" className="recipe-secondary dinner-remove" onClick={onRemove}>{t('dinners.remove')}</button>}
        </form>
      </div>
    </div>,
    document.body,
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="cook-heading">{title}</h3>
      <ul className="dinner-choices">{children}</ul>
    </section>
  );
}

function ChoiceRow({ choice, note, current, onPick }: {
  choice: DinnerChoice;
  note?: string;
  current?: string;
  onPick: (choice: DinnerChoice) => void;
}) {
  const isCurrent = current != null && current.toLowerCase() === choice.name.toLowerCase();
  const meta = [note, formatMinutes(choice.totalMinutes)].filter(Boolean).join(' · ');
  return (
    <button type="button" className={`dinner-choice ${isCurrent ? 'dinner-choice--current' : ''}`} onClick={() => onPick(choice)}>
      {choice.image ? (
        <img className="dinner-choice-image" src={recipeThumbUrl(choice.image)} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="dinner-choice-image dinner-choice-image--blank" aria-hidden="true">{choice.name.slice(0, 1)}</span>
      )}
      <span className="dinner-choice-text">
        <span className="dinner-choice-name">
          {choice.name}
          {choice.favourite && <Heart size={15} className="dinner-choice-heart" aria-label="" fill="currentColor" />}
        </span>
        {meta && <span className="dinner-choice-meta">{meta}</span>}
      </span>
    </button>
  );
}
