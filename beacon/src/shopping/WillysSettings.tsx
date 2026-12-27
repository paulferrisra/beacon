import { useEffect, useState } from 'react';
import { BeaconActionError } from '../api/ha-rest';
import { localDayKey } from '../api/date-keys';
import { useTranslation } from '../i18n';
import { readShopping } from './store';
import { importWillysOrders, willysForget, willysLogin, willysStatus, type WillysStatus } from './willys';

/**
 * Settings: the Willys login. It goes to the hub once and stays there; this
 * page can only ask whether there is one.
 */
export function WillysSettings() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<WillysStatus | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const refresh = () => willysStatus().then(setStatus).catch(() => setStatus(null));
  useEffect(() => { void refresh(); }, []);
  // Only the hub can keep a login, so there's nothing to set up without one.
  if (!status) return null;

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    setNote('');
    try {
      setNote(await job());
    } catch (err) {
      const code = err instanceof BeaconActionError ? err.code : null;
      setNote(t(code === 'unreachable' ? 'willys.unreachable'
        : code === 'bad_request' ? 'willys.badNumber'
          : code === 'bad_login' ? 'willys.wrong' : 'willys.failed'));
    } finally {
      setBusy(false);
      await refresh();
    }
  };
  const signedIn = status.saved && !status.refused;

  return (
    <div className="settings-group">
      <div className="settings-group-title">Willys</div>
      {signedIn ? (
        <div className="settings-row">
          <div className="settings-row-label">{t('willys.saved')}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="settings-btn"
              disabled={busy}
              onClick={() => { void run(async () => t('willys.gotOrders', { count: await importWillysOrders(await readShopping(), localDayKey()) })); }}
            >
              {t('willys.getOrders')}
            </button>
            <button type="button" className="settings-btn" disabled={busy} onClick={() => { void run(async () => { await willysForget(); return ''; }); }}>
              {t('willys.forget')}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="settings-row"
          style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const { checked } = await willysLogin(username, password);
              setUsername('');
              setPassword('');
              return t(checked ? 'willys.signedIn' : 'willys.unchecked');
            });
          }}
        >
          <div className="settings-row-sublabel">{t('willys.where')}</div>
          <input className="settings-input" style={{ width: '100%', maxWidth: 360 }} type="text" inputMode="numeric" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t('willys.number')} aria-label={t('willys.number')} />
          <input className="settings-input" style={{ width: '100%', maxWidth: 360 }} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('willys.password')} aria-label={t('willys.password')} />
          <button type="submit" className="settings-btn" style={{ alignSelf: 'flex-start' }} disabled={busy || !username.trim() || !password}>{t('willys.signIn')}</button>
        </form>
      )}
      {(note || status.refused) && <div className="settings-row"><div className="settings-row-sublabel" role="status">{note || t('willys.wrong')}</div></div>}
    </div>
  );
}
