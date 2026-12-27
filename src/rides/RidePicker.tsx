import { useState } from 'react';
import { useTranslation } from '../i18n';
import type { FamilyMember } from '../types/family';
import { LEGS, type Leg, type RideLegs } from '../../lib/rides.cjs';

type T = ReturnType<typeof useTranslation>['t'];

/** "Robin", "Bus", "On their own"… */
export function rideText(value: string, members: Pick<FamilyMember, 'id' | 'name'>[], t: T): string {
  if (value === 'bus' || value === 'self' || value === 'none') return t(`rides.${value}`);
  if (value.startsWith('t:')) return value.slice(2);
  return members.find((m) => `m:${m.id}` === value)?.name ?? '?';
}

/** "There: Robin · Home: Bus", leaving out legs with no lift. Empty when there's nothing to say. */
export function ridesLine(legs: RideLegs, members: Pick<FamilyMember, 'id' | 'name'>[], t: T): string {
  return LEGS.filter((leg) => legs[leg] && legs[leg] !== 'none')
    .map((leg) => `${t(`rides.${leg}`)}: ${rideText(legs[leg]!, members, t)}`).join(' · ');
}

/** Fork: who takes a child there, and who brings them home. */
export function RidePicker({ legs, members, onChange }: {
  legs: RideLegs;
  members: FamilyMember[];
  onChange: (legs: RideLegs) => void;
}) {
  const { t } = useTranslation();
  const [naming, setNaming] = useState<Leg | null>(null);
  const put = (leg: Leg, value: string) => {
    const next = { ...legs };
    if (value) next[leg] = value; else delete next[leg];
    onChange(next);
  };
  return (
    <div className="ride-picker">
      {LEGS.map((leg) => {
        const value = legs[leg] ?? '';
        const typed = naming === leg || value.startsWith('t:');
        const label = t(`rides.${leg}`);
        return (
          <div key={leg} className="ride-leg">
            <label className="ride-leg-label">
              <span>{label}</span>
              <select
                className="form-select"
                value={typed ? 'other' : value}
                onChange={(e) => {
                  setNaming(e.target.value === 'other' ? leg : null);
                  put(leg, e.target.value === 'other' ? '' : e.target.value);
                }}
              >
                <option value="">–</option>
                {members.filter((m) => m.role === 'parent').map((m) => <option key={m.id} value={`m:${m.id}`}>{m.name}</option>)}
                <option value="bus">{t('rides.bus')}</option>
                <option value="self">{t('rides.self')}</option>
                <option value="other">{t('rides.other')}</option>
                <option value="none">{t('rides.none')}</option>
              </select>
            </label>
            {typed && (
              <input
                className="form-input"
                type="text"
                maxLength={60}
                aria-label={`${label}: ${t('rides.name')}`}
                placeholder={t('rides.name')}
                defaultValue={value.slice(2)}
                autoFocus={naming === leg}
                onChange={(e) => { setNaming(leg); put(leg, e.target.value.trim() ? `t:${e.target.value.trim()}` : ''); }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
