import { useState } from 'react';
import { Pencil, Plus, Star } from 'lucide-react';
import { useSettings } from '../hooks/useSettings';
import { STAR_CURRENCY } from '../types/family';
import { useTranslation } from '../i18n';
import { useFamily } from '../hooks/useFamily';
import { verifyFamilyPin } from '../api/verify-pin';
import type { FamilyMember } from '../types/family';
import { rewardsFor, starBalance, type Reward } from './model';
import { useRewards } from './useRewards';

type RewardsApi = ReturnType<typeof useRewards>;

/** Fork: Chores → Rewards. A column per child with what they're saving for. */
export function RewardsBoard({ guestActive = false, person = null }: { guestActive?: boolean; person?: string | null }) {
  const { t } = useTranslation();
  const { members } = useFamily();
  const api = useRewards(useSettings().settings.currencySymbol === STAR_CURRENCY);
  const [editing, setEditing] = useState<Reward | 'new' | null>(null);
  const kids = members.filter((m) => m.role === 'child' && (!person || m.id === person));

  return (
    <div className="rewards-board">
      {kids.length === 0 ? (
        <p className="rewards-empty">{t('rewards.noKids')}</p>
      ) : (
        <div className="rewards-columns">
          {kids.map((kid) => (
            <RewardColumn key={kid.id} member={kid} api={api} onEdit={guestActive ? undefined : setEditing} />
          ))}
        </div>
      )}
      {!guestActive && (
        <button type="button" className="btn btn--primary rewards-add" onClick={() => setEditing('new')}>
          <Plus size={16} strokeWidth={2} /> {t('rewards.add')}
        </button>
      )}
      {editing && (
        <RewardForm
          reward={editing === 'new' ? null : editing}
          kids={kids}
          onSave={async (r) => { await api.saveReward(r); setEditing(null); }}
          onDelete={editing === 'new' ? undefined : async () => { await api.deleteReward(editing.id); setEditing(null); }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function RewardColumn({ member, api, onEdit }: { member: FamilyMember; api: RewardsApi; onEdit?: (r: Reward) => void }) {
  const { t } = useTranslation();
  const balance = starBalance(api.earned[member.id] ?? 0, api.redemptions, member.id);
  const mine = rewardsFor(api.rewards, member.id);
  const [approving, setApproving] = useState<Reward | null>(null);
  const recent = api.redemptions.filter((r) => r.member_id === member.id).slice(-3).reverse();

  return (
    <section className="rewards-column" style={{ '--reward-color': member.color } as React.CSSProperties}>
      <header className="rewards-column-head">
        <span className="rewards-avatar">{member.avatar}</span>
        <span className="rewards-name">{member.name}</span>
        <StarCount count={balance} />
      </header>
      {mine.length === 0 ? <p className="rewards-none">{t('rewards.none')}</p> : (
        <ul className="rewards-list">
          {mine.map((reward) => (
            <li key={reward.id}>
              <RewardCard reward={reward} balance={balance} onGet={() => setApproving(reward)} onEdit={onEdit ? () => onEdit(reward) : undefined} />
            </li>
          ))}
        </ul>
      )}
      {recent.length > 0 && (
        <ul className="rewards-history" aria-label={t('rewards.got')}>
          {recent.map((r) => (
            <li key={r.id}>
              <span>{r.emoji} {r.name}</span>
              {onEdit && (
                <button type="button" className="rewards-undo" onClick={() => { void api.undoRedemption(r.id); }}>
                  {t('rewards.undo')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {approving && (
        <ApproveSheet
          reward={approving}
          member={member}
          onApproved={async () => { await api.redeem(approving, member.id); setApproving(null); }}
          onClose={() => setApproving(null)}
        />
      )}
    </section>
  );
}

export function StarCount({ count }: { count: number }) {
  const { t } = useTranslation();
  return (
    <span className="rewards-stars" aria-label={t('focus.starsEarned', { count })}>
      <Star size={16} fill="currentColor" aria-hidden="true" /> {count}
    </span>
  );
}

export function RewardCard({ reward, balance, onGet, onEdit }: { reward: Reward; balance: number; onGet: () => void; onEdit?: () => void }) {
  const { t } = useTranslation();
  const ready = balance >= reward.stars;
  const fraction = Math.min(1, balance / reward.stars);
  return (
    <div className={`reward-card${ready ? ' reward-card--ready' : ''}`}>
      <span className="reward-emoji" aria-hidden="true">{reward.emoji}</span>
      <span className="reward-name">{reward.name}</span>
      <span className="reward-bar" aria-hidden="true"><span style={{ width: `${fraction * 100}%` }} /></span>
      <span className="reward-progress">
        <Star size={12} fill="currentColor" aria-hidden="true" /> {Math.min(balance, reward.stars)}/{reward.stars}
      </span>
      {ready && (
        <button type="button" className="reward-get" onClick={onGet}>{t('rewards.get')}</button>
      )}
      {onEdit && (
        <button type="button" className="reward-edit" onClick={onEdit} aria-label={t('rewards.edit', { name: reward.name })}>
          <Pencil size={14} />
        </button>
      )}
    </div>
  );
}

/**
 * A grown-up approves spending stars. With a parent PIN set, the PIN is
 * checked by the Beacon server; without one, a plain Approve button.
 */
export function ApproveSheet({ reward, member, onApproved, onClose }: {
  reward: Reward;
  member: FamilyMember;
  onApproved: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { members } = useFamily();
  const parentPin = members.some((m) => m.role === 'parent' && m.pin);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const approve = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (parentPin) {
        const result = await verifyFamilyPin(pin);
        const who = result.status === 'accepted' ? members.find((m) => m.id === result.memberId) : undefined;
        if (!who || who.role !== 'parent') {
          setError(result.status === 'locked' ? t('rewards.pinLocked') : result.status === 'unreachable' ? t('rewards.pinUnreachable') : t('rewards.pinWrong'));
          setPin('');
          return;
        }
      }
      await onApproved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal reward-approve" onClick={(e) => e.stopPropagation()}>
        <div className="reward-approve-emoji" aria-hidden="true">{reward.emoji}</div>
        <h2 className="modal-title">{t('rewards.approveTitle', { name: member.name, reward: reward.name })}</h2>
        <p className="reward-approve-cost"><Star size={16} fill="currentColor" aria-hidden="true" /> {t('rewards.costs', { count: reward.stars })}</p>
        {parentPin && (
          <input
            className="form-input reward-approve-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            placeholder={t('rewards.parentPin')}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
            onKeyDown={(e) => { if (e.key === 'Enter') void approve(); }}
            autoFocus
          />
        )}
        {error && <p className="reward-approve-error" role="alert">{error}</p>}
        <div className="modal-footer">
          <button type="button" className="btn btn--secondary" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="btn btn--primary" disabled={busy || (parentPin && pin.length < 4)} onClick={() => { void approve(); }}>
            {t('rewards.approve')}
          </button>
        </div>
      </div>
    </div>
  );
}

function RewardForm({ reward, kids, onSave, onDelete, onClose }: {
  reward: Reward | null;
  kids: FamilyMember[];
  onSave: (r: Omit<Reward, 'id'> & { id?: string }) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(reward?.name ?? '');
  const [emoji, setEmoji] = useState(reward?.emoji ?? '🎁');
  const [stars, setStars] = useState(String(reward?.stars ?? 20));
  const [who, setWho] = useState<string[]>(reward?.member_ids ?? []);
  const valid = name.trim() !== '' && Number(stars) > 0;
  const toggle = (id: string) => setWho((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{reward ? t('rewards.editTitle') : t('rewards.add')}</h2>
          <button type="button" className="modal-close" onClick={onClose}>&#x2715;</button>
        </div>
        <div className="modal-body">
          <div className="form-row">
            <div className="form-field reward-form-emoji">
              <label className="form-label" htmlFor="reward-emoji">{t('rewards.emoji')}</label>
              <input id="reward-emoji" className="form-input" value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={8} />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="reward-name">{t('rewards.name')}</label>
              <input id="reward-name" className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('rewards.namePlaceholder')} autoFocus />
            </div>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="reward-stars">{t('rewards.stars')}</label>
            <input id="reward-stars" className="form-input" inputMode="numeric" value={stars} onChange={(e) => setStars(e.target.value.replace(/\D/g, '').slice(0, 4))} />
          </div>
          <div className="form-field">
            <span className="form-label">{t('rewards.for')}</span>
            <div className="reward-who">
              <button type="button" className={`reward-who-chip${who.length === 0 ? ' reward-who-chip--on' : ''}`} onClick={() => setWho([])}>
                {t('rewards.everyone')}
              </button>
              {kids.map((kid) => (
                <button key={kid.id} type="button" className={`reward-who-chip${who.includes(kid.id) ? ' reward-who-chip--on' : ''}`} onClick={() => toggle(kid.id)}>
                  {kid.avatar} {kid.name}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="modal-footer">
          {onDelete && <button type="button" className="btn btn--danger" onClick={() => { void onDelete(); }}>{t('common.delete')}</button>}
          <button type="button" className="btn btn--secondary" onClick={onClose}>{t('common.cancel')}</button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!valid}
            onClick={() => { void onSave({ id: reward?.id, name: name.trim(), emoji: emoji.trim() || '🎁', stars: Number(stars), member_ids: who }); }}
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Fork: the kid view's strip – this child's stars and what they're saving for. */
export function RewardStrip({ member }: { member: FamilyMember }) {
  const { t } = useTranslation();
  const api = useRewards(useSettings().settings.currencySymbol === STAR_CURRENCY);
  const [approving, setApproving] = useState<Reward | null>(null);
  const mine = rewardsFor(api.rewards, member.id);
  if (mine.length === 0) return null;
  const balance = starBalance(api.earned[member.id] ?? 0, api.redemptions, member.id);
  return (
    <section className="reward-strip" aria-label={t('rewards.title')}>
      <header className="reward-strip-head">
        <span>{t('rewards.title')}</span>
        <StarCount count={balance} />
      </header>
      <div className="reward-strip-cards">
        {mine.map((reward) => (
          <RewardCard key={reward.id} reward={reward} balance={balance} onGet={() => setApproving(reward)} />
        ))}
      </div>
      {approving && (
        <ApproveSheet
          reward={approving}
          member={member}
          onApproved={async () => { await api.redeem(approving, member.id); setApproving(null); }}
          onClose={() => setApproving(null)}
        />
      )}
    </section>
  );
}
