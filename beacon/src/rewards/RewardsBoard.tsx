import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, Star } from 'lucide-react';
import type { useChores } from '../hooks/useChores';
import { useSettings } from '../hooks/useSettings';
import { STAR_CURRENCY } from '../types/family';
import { useTranslation } from '../i18n';
import { useFamily } from '../hooks/useFamily';
import { verifyFamilyPin } from '../api/verify-pin';
import type { FamilyMember } from '../types/family';
import { REWARD_EMOJIS, rewardsFor, starBalance, type Reward } from './model';
import { useRewards } from './useRewards';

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
  const parentPin = members.some((m) => m.role === 'parent' && m.hasPin);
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

  // On the body, so a phone's tab bar can't cover Approve.
  return createPortal(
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
    </div>,
    document.body,
  );
}

export function RewardForm({ reward, kids, onSave, onDelete, onClose }: {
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
  // An emoji typed before the grid existed stays on offer.
  const choices = reward && !REWARD_EMOJIS.includes(reward.emoji) ? [reward.emoji, ...REWARD_EMOJIS] : REWARD_EMOJIS;
  const valid = name.trim() !== '' && Number(stars) > 0;
  const toggle = (id: string) => setWho((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  // On the body, so a phone's tab bar can't cover Save.
  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{reward ? t('rewards.editTitle') : t('rewards.add')}</h2>
          <button type="button" className="modal-close" onClick={onClose}>&#x2715;</button>
        </div>
        <div className="modal-body">
          <div className="form-row">
            <div className="form-field">
              <label className="form-label" htmlFor="reward-name">{t('rewards.name')}</label>
              <input id="reward-name" className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('rewards.namePlaceholder')} autoFocus />
            </div>
            <div className="form-field reward-form-stars">
              <label className="form-label" htmlFor="reward-stars">{t('rewards.stars')}</label>
              <input id="reward-stars" className="form-input" inputMode="numeric" value={stars} onChange={(e) => setStars(e.target.value.replace(/\D/g, '').slice(0, 4))} />
            </div>
          </div>
          <div className="form-field">
            <span className="form-label">{t('rewards.emoji')}</span>
            <div className="kid-task-emojis reward-form-emojis" role="group" aria-label={t('rewards.emoji')}>
              {choices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  className={`fm-avatar-option${emoji === choice ? ' fm-avatar-option--selected' : ''}`}
                  aria-pressed={emoji === choice}
                  onClick={() => setEmoji(choice)}
                >
                  {choice}
                </button>
              ))}
            </div>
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
            onClick={() => { void onSave({ id: reward?.id, name: name.trim(), emoji, stars: Number(stars), member_ids: who }); }}
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Fork: the kid view's strip – this child's stars and what they're saving for. */
export function RewardStrip({ member, choresApi }: { member: FamilyMember; choresApi?: ReturnType<typeof useChores> }) {
  const { t } = useTranslation();
  const api = useRewards(useSettings().settings.currencySymbol === STAR_CURRENCY, choresApi);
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
