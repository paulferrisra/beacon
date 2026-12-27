import { useState } from 'react';
import { ChevronRight, Plus, Star } from 'lucide-react';
import { ChoreForm } from '../components/ChoreForm';
import { formatChoreFrequencyBadge } from '../display/chore-frequency';
import type { useChores } from '../hooks/useChores';
import { useTranslation } from '../i18n';
import { RewardForm } from '../rewards/RewardsBoard';
import type { Reward } from '../rewards/model';
import type { useRewards } from '../rewards/useRewards';
import { formatChoreValue, type Chore, type FamilyMember } from '../types/family';
import { PeopleBar } from './PeopleBar';

interface ManageChoresProps {
  members: FamilyMember[];
  /** Whose chores and rewards to start on. */
  person: string | null;
  choresApi: ReturnType<typeof useChores>;
  rewardsApi: ReturnType<typeof useRewards>;
  currencySymbol: string;
  onDone: () => void;
}

/** Fork: every chore and reward in one place, to add, change or remove. */
export function ManageChores({ members, person, choresApi, rewardsApi, currencySymbol, onDone }: ManageChoresProps) {
  const { t, dateLocale } = useTranslation();
  const [who, setWho] = useState<string | null>(person);
  const [chore, setChore] = useState<Chore | 'new' | null>(null);
  const [reward, setReward] = useState<Reward | 'new' | null>(null);
  const kids = members.filter((m) => m.role === 'child');
  const { weekStartsOn } = choresApi;

  const avatars = (ids: string[], everyone: string) => (
    <span className="manage-who">
      {ids.length === 0 ? everyone : members.filter((m) => ids.includes(m.id)).map((m) => (
        <span key={m.id} className="manage-avatar" style={{ '--person-color': m.color } as React.CSSProperties} title={m.name}>{m.avatar || m.name.slice(0, 1)}</span>
      ))}
    </span>
  );

  // A one-time chore that's ticked off is finished: out of the way, still reachable.
  const finished = (c: Chore) => c.frequency === 'once'
    && !(c.assigned_to.length === 0 ? [null] : c.assigned_to).some((id) => choresApi.isChoreOnChart(c.id, id) && !(id && choresApi.isChoreCompletedToday(c.id, id)));
  const shown = choresApi.storedChores.filter((c) => !who || c.assigned_to.includes(who));
  const current = shown.filter((c) => !finished(c));
  const old = shown.filter(finished);
  const rewards = [...rewardsApi.rewards]
    .filter((r) => !who || (r.member_ids.length === 0 ? kids.some((k) => k.id === who) : r.member_ids.includes(who)))
    .sort((a, b) => a.stars - b.stars || a.name.localeCompare(b.name));
  const got = rewardsApi.redemptions.filter((r) => !who || r.member_id === who).slice(-5).reverse();

  const choreRow = (c: Chore) => (
    <li key={c.id}>
      <button type="button" className="manage-row" onClick={() => setChore(c)} aria-label={t('chores.editChoreAria', { name: c.name })}>
        <span className="manage-icon" aria-hidden="true">{c.icon || '✨'}</span>
        <span className="manage-main">
          <span className="manage-name">{c.name}</span>
          <span className="manage-sub">{formatChoreFrequencyBadge(c, t, dateLocale, weekStartsOn)}</span>
        </span>
        <span className="person-chore-value">{formatChoreValue(c.value_cents, currencySymbol)}</span>
        {avatars(c.assigned_to, t('chores.anyone'))}
        <ChevronRight size={18} className="manage-chevron" aria-hidden="true" />
      </button>
    </li>
  );

  return (
    <div className="person-view">
      <header className="person-head">
        <h1 className="person-name">{t('people.manage')}</h1>
        <button type="button" className="btn btn--primary person-action" onClick={onDone}>{t('common.done')}</button>
      </header>
      <PeopleBar members={members} selected={who} onSelect={setWho} />

      <div className="person-grid">
        <section className="person-card" aria-label={t('chores.title')}>
          <header className="manage-head">
            <h2 className="person-card-title">{t('chores.title')}</h2>
            <button type="button" className="btn btn--secondary person-action" onClick={() => setChore('new')}><Plus size={18} /> {t('chores.addChore')}</button>
          </header>
          {current.length === 0
            ? <p className="person-empty">{t('chores.noChoresAssigned')}</p>
            : <ul className="manage-list">{current.map(choreRow)}</ul>}
          {old.length > 0 && (
            <details className="manage-old">
              <summary>{t('people.finishedChores', { count: old.length })}</summary>
              <ul className="manage-list">{old.map(choreRow)}</ul>
            </details>
          )}
        </section>

        <section className="person-card" aria-label={t('rewards.title')}>
          <header className="manage-head">
            <h2 className="person-card-title">{t('rewards.title')}</h2>
            {kids.length > 0 && (
              <button type="button" className="btn btn--secondary person-action" onClick={() => setReward('new')}><Plus size={18} /> {t('rewards.add')}</button>
            )}
          </header>
          {rewards.length === 0 ? <p className="person-empty">{t(kids.length === 0 ? 'rewards.noKids' : 'rewards.none')}</p> : (
            <ul className="manage-list">
              {rewards.map((r) => (
                <li key={r.id}>
                  <button type="button" className="manage-row" onClick={() => setReward(r)} aria-label={t('rewards.edit', { name: r.name })}>
                    <span className="manage-icon" aria-hidden="true">{r.emoji}</span>
                    <span className="manage-main"><span className="manage-name">{r.name}</span></span>
                    <span className="person-chore-value manage-stars"><Star size={14} fill="currentColor" aria-hidden="true" /> {r.stars}</span>
                    {avatars(r.member_ids, t('rewards.everyone'))}
                    <ChevronRight size={18} className="manage-chevron" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {got.length > 0 && (
            <>
              <h3 className="person-day-label">{t('rewards.got')}</h3>
              <ul className="rewards-history manage-got">
                {got.map((r) => (
                  <li key={r.id}>
                    <span>{members.find((m) => m.id === r.member_id)?.avatar} {r.emoji} {r.name}</span>
                    <button type="button" className="rewards-undo" onClick={() => { void rewardsApi.undoRedemption(r.id); }}>{t('rewards.undo')}</button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      {chore && (
        <ChoreForm
          chore={chore === 'new' ? null : chore}
          members={members}
          presetMemberId={who}
          currencySymbol={currencySymbol}
          weekStartsOn={weekStartsOn}
          onSave={(data) => { void (chore === 'new' ? choresApi.addChore(data) : choresApi.updateChore(chore.id, data)); setChore(null); }}
          onDelete={chore === 'new' ? undefined : () => { void choresApi.removeChore(chore.id); setChore(null); }}
          onClose={() => setChore(null)}
        />
      )}
      {reward && (
        <RewardForm
          reward={reward === 'new' ? null : reward}
          kids={kids}
          onSave={async (r) => { await rewardsApi.saveReward(r); setReward(null); }}
          onDelete={reward === 'new' ? undefined : async () => { await rewardsApi.deleteReward(reward.id); setReward(null); }}
          onClose={() => setReward(null)}
        />
      )}
    </div>
  );
}
