import { useState } from 'react';
import { Chore, FamilyMember, STAR_CURRENCY } from '../types/family';
import { useTranslation } from '../i18n';
import { choreDaysToSave, formatChoreDays, weekdayName, weekdayOrder } from '../display/chore-days';
import { KidTaskFields } from './focus/KidTaskFields';

interface ChoreFormProps {
  /** The chore being edited, or null for a new one. */
  chore: Chore | null;
  members: FamilyMember[];
  /** Ticked under "Assign to" on a new chore. */
  presetMemberId?: string | null;
  currencySymbol: string;
  weekStartsOn: number;
  onSave: (chore: Omit<Chore, 'id'>) => void;
  onDelete?: () => void;
  onClose: () => void;
}

/** Fork: add or edit a chore. */
export function ChoreForm({ chore, members, presetMemberId = null, currencySymbol, weekStartsOn, onSave, onDelete, onClose }: ChoreFormProps) {
  const { t, dateLocale } = useTranslation();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draft, setDraft] = useState(() => ({
    name: chore?.name ?? '',
    value_cents: chore?.value_cents ?? 100,
    frequency: chore?.frequency ?? ('daily' as Chore['frequency']),
    daysOfWeek: [...(chore?.daysOfWeek ?? [])],
    assigned_to: chore ? [...chore.assigned_to] : presetMemberId ? [presetMemberId] : [],
    icon: chore?.icon || '✨',
    photo: chore?.photo || '',
  }));

  const save = () => {
    if (!draft.name.trim()) return;
    onSave({
      ...draft,
      name: draft.name.trim(),
      daysOfWeek: choreDaysToSave(draft.daysOfWeek),
      photo: draft.photo || undefined,
      // No due times on chores: saving clears one set elsewhere.
      dueBy: undefined,
    });
  };

  const remove = () => {
    if (confirmDelete) onDelete?.();
    else setConfirmDelete(true);
  };

  const toggleAssigned = (memberId: string) => {
    setDraft((prev) => ({
      ...prev,
      assigned_to: prev.assigned_to.includes(memberId)
        ? prev.assigned_to.filter((id) => id !== memberId)
        : [...prev.assigned_to, memberId],
    }));
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{chore ? t('chores.editChore') : t('chores.newChore')}</h2>
          <button type="button" className="modal-close" onClick={onClose}>
            {'\u00D7'}
          </button>
        </div>

        <div className="modal-body chores-add-form">
          {/* Icon picker */}
          <div className="form-field">
            <label className="form-label">{t('chores.icon')}</label>
            <KidTaskFields
              allowPhoto={false}
              icon={draft.icon}
              photo={draft.photo}
              dueBy=""
              allowDue={false}
              onChange={(patch) => setDraft((current) => ({ ...current, icon: patch.icon ?? current.icon, photo: patch.photo ?? current.photo}))}
            />
          </div>

          <div className="form-field">
            <label className="form-label">{t('chores.name')}</label>
            <input
              type="text"
              className="form-input"
              value={draft.name}
              onChange={(e) => setDraft((f) => ({ ...f, name: e.target.value }))}
              placeholder={t('chores.namePlaceholder')}
              autoFocus
            />
          </div>

          <div className="form-field">
            <label className="form-label">{currencySymbol === STAR_CURRENCY ? t('rewards.stars') : t('chores.value')}</label>
            <div className="chores-value-input">
              <span className="chores-value-prefix">
                {currencySymbol === STAR_CURRENCY ? STAR_CURRENCY : '$'}
              </span>
              <input
                type="number"
                className="form-input"
                value={
                  currencySymbol === STAR_CURRENCY
                    ? Math.round(draft.value_cents / 100).toString()
                    : (draft.value_cents / 100).toFixed(2)
                }
                onChange={(e) =>
                  setDraft((f) => ({
                    ...f,
                    value_cents:
                      currencySymbol === STAR_CURRENCY
                        ? Math.round(parseFloat(e.target.value || '0')) * 100
                        : Math.round(parseFloat(e.target.value || '0') * 100),
                  }))
                }
                step={currencySymbol === STAR_CURRENCY ? '1' : '0.25'}
                min="0"
              />
            </div>
          </div>

          <div className="form-field">
            <label className="form-label">{t('chores.frequency')}</label>
            <select
              className="form-select"
              value={draft.frequency}
              onChange={(e) =>
                setDraft((f) => ({ ...f, frequency: e.target.value as Chore['frequency'] }))
              }
            >
              <option value="daily">{t('chores.daily')}</option>
              <option value="weekly">{t('chores.weekly')}</option>
              <option value="monthly">{t('chores.monthly')}</option>
              <option value="once">{t('chores.oneTime')}</option>
            </select>
          </div>

          <div className="form-field">
            <span className="form-label" id="chore-days-label">{t('chores.days')}</span>
            <div className="chores-days-grid" role="group" aria-labelledby="chore-days-label">
              {weekdayOrder(weekStartsOn).map((day) => {
                const active = draft.daysOfWeek.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    className={`chores-assign-btn chores-day-btn ${active ? 'chores-assign-btn--active' : ''}`}
                    aria-pressed={active}
                    aria-label={weekdayName(day, dateLocale, 'long')}
                    onClick={() =>
                      setDraft((f) => ({
                        ...f,
                        daysOfWeek: active ? f.daysOfWeek.filter((d) => d !== day) : [...f.daysOfWeek, day],
                      }))
                    }
                  >
                    {weekdayName(day, dateLocale)}
                  </button>
                );
              })}
            </div>
            <p className="chores-days-hint">
              {formatChoreDays(draft.daysOfWeek, dateLocale, weekStartsOn)
                ? t('chores.daysHintSome', { days: formatChoreDays(draft.daysOfWeek, dateLocale, weekStartsOn) })
                : t('chores.daysHintEvery')}
            </p>
          </div>

          <div className="form-field">
            <label className="form-label">{t('chores.assignTo')}</label>
            <div className="chores-assign-grid">
              {members.map((m: FamilyMember) => (
                <button
                  key={m.id}
                  type="button"
                  className={`chores-assign-btn ${draft.assigned_to.includes(m.id) ? 'chores-assign-btn--active' : ''}`}
                  onClick={() => toggleAssigned(m.id)}
                  style={
                    draft.assigned_to.includes(m.id)
                      ? { borderColor: m.color, backgroundColor: m.color + '15' }
                      : {}
                  }
                >
                  <span>{m.avatar}</span>
                  <span>{m.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          {chore && (
            <button
              type="button"
              className="btn btn--danger"
              onClick={remove}
            >
              {confirmDelete ? t('common.sure') : t('common.delete')}
            </button>
          )}
          <div className="modal-footer-right">
            <button type="button" className="btn btn--secondary" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={save}
              disabled={!draft.name.trim()}
            >
              {chore ? t('chores.saveChanges') : t('chores.addChore')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
