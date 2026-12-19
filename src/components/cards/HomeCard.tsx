import { useTranslation } from '../../i18n';
import { hasToken } from '../../api/ha-rest';
import { DEFAULT_HOME_CONTROL } from '../../home-control/settings';
import { useHomeControl } from '../../home-control/useHomeControl';
import type { DashboardCardProps } from '../../types/dashboard-cards';
import { ElectricityPanel, HeatingPanel, LightTiles, SceneButtons } from '../HomeView';
import { doorStatus } from '../../home-control/door';
import { DoorPanel } from '../home/DoorPanel';

/**
 * Dashboard card (fork): the Home tab in a sidebar-sized column. Each part
 * can be switched off in the card's settings. Uses Settings → Home page.
 */
export function HomeCard({ config, context }: DashboardCardProps) {
  const { t } = useTranslation();
  const settings = context.homeControl ?? DEFAULT_HOME_CONTROL;
  const home = useHomeControl(settings);
  if (!hasToken() || home.entities.length === 0) return null;

  const show = (key: string, fallback: boolean) => (typeof config[key] === 'boolean' ? config[key] as boolean : fallback);
  const indoor = settings.indoorTemp ? home.states[settings.indoorTemp] : undefined;
  const target = settings.heatingTarget ? home.states[settings.heatingTarget] : undefined;
  const price = settings.priceSensor ? home.states[settings.priceSensor] : undefined;

  return (
    <section className="dash-sidebar-section home-dash-card" aria-label={t('cards.home.displayName')}>
      <h3 className="dash-sidebar-heading">{t('cards.home.displayName')}</h3>
      {show('show_heating', true) && (
        <HeatingPanel indoor={indoor} target={target} readOnly onSetTarget={home.setTarget} />
      )}
      {show('show_door', true) && (settings.lock || settings.doorSensor) && (
        <DoorPanel
          compact
          status={doorStatus(
            settings.lock ? home.states[settings.lock] : undefined,
            settings.doorSensor ? home.states[settings.doorSensor] : undefined,
            home.now,
          )}
          onLock={home.lockDoor}
        />
      )}
      {show('show_scenes', true) && (
        <SceneButtons
          scenes={settings.scenes}
          states={home.states}
          onScene={home.activateScene}
          onGoodnight={settings.goodnightScene ? home.goodnight : undefined}
        />
      )}
      {show('show_lights', true) && (
        <LightTiles lights={settings.lights} states={home.states} onToggle={home.toggleLight} onDim={home.setBrightness} compact />
      )}
      {show('show_prices', true) && price && (
        <ElectricityPanel
          sensor={price}
          appliances={settings.appliances}
          now={home.now}
          formatTime={home.formatTime}
          compact
          showRuns={false}
        />
      )}
    </section>
  );
}
