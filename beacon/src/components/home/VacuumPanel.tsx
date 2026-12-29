/** Fork: the robot vacuum – what it's doing, its battery, and Start, Pause and Dock. */
import { useState } from 'react';
import { Bot, House, Pause, Play, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../../i18n';
import type { VacuumAction, VacuumStatus } from '../../home-control/vacuum';

const ICONS = { start: Play, pause: Pause, return_to_base: House } as const;

export function VacuumPanel({ status, onAction }: {
  status: VacuumStatus;
  onAction: (action: VacuumAction) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const run = async (action: VacuumAction) => {
    setBusy(true);
    setFailed(false);
    try {
      await onAction(action);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const tone = status.kind === 'error' ? 'alert' : status.kind === 'cleaning' ? 'ok' : 'idle';
  const Icon = status.kind === 'error' ? TriangleAlert : Bot;
  const label = (action: VacuumAction) => (
    action === 'start' && status.kind === 'paused' ? t('vacuum.resume') : t(`vacuum.do.${action}`)
  );
  const sub = failed ? t('door.failed') : status.problem;

  return (
    <div className={`home-door home-door--${tone}`}>
      <div className="home-door-state home-vacuum">
        <span className="home-door-icon"><Icon size={32} strokeWidth={1.75} /></span>
        <div className="home-door-text">
          <span className="home-door-lock">
            {t(`vacuum.state.${status.kind}`)}{status.battery !== null ? ` · ${status.battery}%` : ''}
          </span>
          {sub && <span className="home-door-sub">{sub}</span>}
        </div>
        {status.actions.length > 0 && (
          <div className="home-door-actions home-vacuum-actions">
            {status.actions.map((action, index) => {
              const ActionIcon = ICONS[action];
              return (
                <button
                  key={action}
                  type="button"
                  className={`home-door-btn ${index > 0 ? 'home-door-btn--quiet' : ''}`}
                  disabled={busy}
                  onClick={() => { void run(action); }}
                >
                  <ActionIcon size={18} /> {label(action)}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
