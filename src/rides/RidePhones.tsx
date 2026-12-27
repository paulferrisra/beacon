import { useEffect, useState } from 'react';
import { callBeaconAction, getBeaconAction } from '../api/ha-rest';
import { useFamily } from '../hooks/useFamily';
import { useTranslation } from '../i18n';

/** Settings: which phone each parent's drop-off and pick-up reminders go to. */
export function RidePhones({ value, onChange }: { value: Record<string, string>; onChange: (next: Record<string, string>) => void }) {
  const { t } = useTranslation();
  const { members } = useFamily();
  const [phones, setPhones] = useState<Array<{ id: string; name: string }> | null>(null);
  const [sent, setSent] = useState('');
  useEffect(() => {
    getBeaconAction('/beacon-action/ride-phones')
      .then((data) => {
        const list = (data as { phones?: Array<{ id: string; name: string }> } | null)?.phones;
        setPhones(Array.isArray(list) ? list : []);
      })
      .catch(() => setPhones([]));
  }, []);
  const parents = members.filter((m) => m.role === 'parent');
  if (parents.length === 0) return null;
  return (
    <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
      <div>
        <div className="settings-row-label">{t('settings.home.ridePhonesLabel')}</div>
        <div className="settings-row-sublabel">{t(phones?.length === 0 ? 'settings.home.ridePhonesNone' : 'settings.home.ridePhonesSublabel')}</div>
      </div>
      {phones && phones.length > 0 && parents.map((m) => {
        const phone = value[m.id] ?? '';
        return (
          <div key={m.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label htmlFor={`ride-phone-${m.id}`} style={{ flex: 1 }}>{m.name}</label>
            <select
              id={`ride-phone-${m.id}`}
              className="settings-select"
              value={phone}
              onChange={(e) => {
                const next = { ...value };
                if (e.target.value) next[m.id] = e.target.value; else delete next[m.id];
                onChange(next);
              }}
            >
              <option value="">{t('common.none')}</option>
              {phone && !phones.some((p) => p.id === phone) && <option value={phone}>{phone}</option>}
              {phones.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button
              type="button"
              className="settings-btn"
              disabled={!phone}
              onClick={() => { callBeaconAction('/beacon-action/ride-phones', { phone }).then(() => setSent(m.id)).catch(() => setSent('')); }}
            >
              {t(sent === m.id ? 'settings.home.ridePhonesSent' : 'settings.home.ridePhonesTest')}
            </button>
          </div>
        );
      })}
    </div>
  );
}
