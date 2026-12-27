import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Chore, FamilyMember, UNCREDITED_MEMBER_ID, formatChoreValue } from '../types/family';
import { useTranslation } from '../i18n';
import {
  formatChoreFrequencyBadge,
  shouldShowChoreFrequencyBadge,
} from '../display/chore-frequency';

interface UnassignedChoreCardProps {
  chore: Chore;
  members: FamilyMember[];
  onClaim: (choreId: string, memberId: string) => void;
  onComplete: (choreId: string, memberId: string) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  allowClaim?: boolean;
  /** Guest check-off of this open chore, stored with no family member. */
  checkedOffByGuest?: boolean;
  currencySymbol?: string;
  weekStartsOn?: number;
}

export function UnassignedChoreCard({
  chore,
  members,
  onClaim,
  onComplete,
  onEdit,
  onDelete,
  allowClaim = true,
  checkedOffByGuest = false,
  currencySymbol = '$',
  weekStartsOn = 0,
}: UnassignedChoreCardProps) {
  const { t, dateLocale } = useTranslation();
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [pickerAction, setPickerAction] = useState<'claim' | 'complete'>('claim');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleMemberSelect = (memberId: string) => {
    if (pickerAction === 'claim') {
      onClaim(chore.id, memberId);
    } else {
      onComplete(chore.id, memberId);
    }
    setShowMemberPicker(false);
  };

  const handleDeleteClick = () => {
    if (confirmDelete) {
      onDelete?.();
      setConfirmDelete(false);
    } else {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3000);
    }
  };

  const value = formatChoreValue(chore.value_cents, currencySymbol);
  const showFrequency = shouldShowChoreFrequencyBadge(chore);

  return (
    <div className="unassigned-chore-card">
      <div className="chore-card-body">
        <span className="chore-card-name">
          {chore.icon && <span className="chore-card-icon">{chore.icon}</span>}
          <span className="chore-card-title">{chore.name}</span>
        </span>
        {showFrequency && (
          <span className="chore-card-frequency">
            {formatChoreFrequencyBadge(chore, t, dateLocale, weekStartsOn)}
          </span>
        )}
        {value && <span className="chore-card-value">{value}</span>}
        {checkedOffByGuest && (
          <span className="guest-checked-label">{t('chores.checkedOffByGuest')}</span>
        )}
      </div>

      <div className="chore-card-actions">
        {allowClaim && (
        <button
          type="button"
          className="btn btn--sm btn--secondary"
          onClick={() => {
            setPickerAction('claim');
            setShowMemberPicker(true);
          }}
        >
          {t('chores.claim')}
        </button>
        )}
        <button
          type="button"
          className="btn btn--sm btn--primary"
          onClick={() => {
            if (!allowClaim) {
              onComplete(chore.id, UNCREDITED_MEMBER_ID);
              return;
            }
            setPickerAction('complete');
            setShowMemberPicker(true);
          }}
        >
          {t('chores.complete')}
        </button>
        {onEdit && (
        <button
          type="button"
          className="chore-card-action-btn"
          onClick={onEdit}
          aria-label={t('chores.editChoreAria', { name: chore.name })}
        >
          <Pencil size={15} />
        </button>
        )}
        {onDelete && (
        <button
          type="button"
          className="chore-card-action-btn chore-card-action-btn--danger"
          onClick={handleDeleteClick}
          aria-label={t('chores.deleteChoreAria', { name: chore.name })}
        >
          {confirmDelete ? (
            <span className="chore-card-action-confirm">{t('common.sure')}</span>
          ) : (
            <Trash2 size={15} />
          )}
        </button>
        )}
      </div>

      {showMemberPicker && (
        <div className="modal-overlay" onClick={() => setShowMemberPicker(false)}>
          <div className="modal modal--sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">
                {pickerAction === 'claim' ? t('chores.whoClaims') : t('chores.whoCompleted')}
              </h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setShowMemberPicker(false)}
              >
                {'\u00D7'}
              </button>
            </div>
            <div className="modal-body">
              <div className="chores-assign-grid">
                {members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="chores-assign-btn"
                    onClick={() => handleMemberSelect(m.id)}
                    style={{ borderColor: m.color, backgroundColor: m.color + '15' }}
                  >
                    <span>{m.avatar}</span>
                    <span>{m.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
