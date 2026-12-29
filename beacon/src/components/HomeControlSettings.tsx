import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { EntityMultiPicker, EntityPicker } from './cards/EntityPicker';
import { spotifyUri } from '../home-control/spotify';
import { RidePhones } from '../rides/RidePhones';
import { useTranslation } from '../i18n';
import {
  LIGHT_DOMAINS,
  PERSON_DOMAINS,
  SCENE_DOMAINS,
  WATCH_DOMAINS,
  emailList,
  type ApplianceRun,
  type HomeControlSettings,
} from '../home-control/settings';

/**
 * Settings → Integrations → Home page (fork). Picks what the Home tab
 * shows. The server only lets the browser switch the entities picked here.
 */
export function HomeControlSettingsGroup({
  value,
  onChange,
}: {
  value: HomeControlSettings;
  onChange: (next: HomeControlSettings) => void;
}) {
  const { t } = useTranslation();
  const patch = (part: Partial<HomeControlSettings>) => onChange({ ...value, ...part });

  const toggleIn = (key: 'lights' | 'scenes' | 'people' | 'watch', domains: readonly string[]) => (entityId: string) => {
    if (!domains.includes(entityId.split('.')[0])) return;
    const list = value[key];
    patch({ [key]: list.includes(entityId) ? list.filter((id) => id !== entityId) : [...list, entityId] });
  };

  // Typed freely; saved as a clean list when the field loses focus.
  const [sendersText, setSendersText] = useState(value.emailImport.senders.join(', '));
  useEffect(() => { setSendersText(value.emailImport.senders.join(', ')); }, [value.emailImport.senders]);

  const setAppliance = (index: number, part: Partial<ApplianceRun>) => {
    patch({ appliances: value.appliances.map((row, i) => (i === index ? { ...row, ...part } : row)) });
  };

  return (
    <div className="settings-group">
      <div className="settings-group-title">{t('settings.home.title')}</div>

      <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
        <div>
          <div className="settings-row-label">{t('settings.home.lightsLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.lightsSublabel')}</div>
        </div>
        <EntityMultiPicker selectedIds={value.lights} domains={LIGHT_DOMAINS} onToggle={toggleIn('lights', LIGHT_DOMAINS)} />
      </div>

      <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
        <div>
          <div className="settings-row-label">{t('settings.home.scenesLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.scenesSublabel')}</div>
        </div>
        <EntityMultiPicker selectedIds={value.scenes} domains={SCENE_DOMAINS} onToggle={toggleIn('scenes', SCENE_DOMAINS)} />
      </div>

      <div className="settings-row">
        <div className="settings-row-label">{t('settings.home.indoorLabel')}</div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-indoor-temp"
            value={value.indoorTemp}
            domains={['sensor']}
            emptyLabel={t('common.none')}
            onChange={(indoorTemp) => patch({ indoorTemp })}
          />
        </div>
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">{t('settings.home.targetLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.targetSublabel')}</div>
        </div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-heating-target"
            value={value.heatingTarget}
            domains={['number', 'input_number']}
            emptyLabel={t('common.none')}
            onChange={(heatingTarget) => patch({ heatingTarget })}
          />
        </div>
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">{t('settings.home.priceLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.priceSublabel')}</div>
        </div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-price-sensor"
            value={value.priceSensor}
            domains={['sensor']}
            emptyLabel={t('common.none')}
            onChange={(priceSensor) => patch({ priceSensor })}
          />
        </div>
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">{t('settings.home.heatStatusLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.heatStatusSublabel')}</div>
        </div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-heating-status"
            value={value.heatingStatus}
            domains={['sensor']}
            emptyLabel={t('common.none')}
            onChange={(heatingStatus) => patch({ heatingStatus })}
          />
        </div>
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">{t('settings.home.lockLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.lockSublabel')}</div>
        </div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-lock"
            value={value.lock}
            domains={['lock']}
            emptyLabel={t('common.none')}
            onChange={(lock) => patch({ lock })}
          />
        </div>
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">{t('settings.home.doorLabel')}</div>
        </div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-door-sensor"
            value={value.doorSensor}
            domains={['binary_sensor']}
            emptyLabel={t('common.none')}
            onChange={(doorSensor) => patch({ doorSensor })}
          />
        </div>
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">{t('settings.home.goodnightLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.goodnightSublabel')}</div>
        </div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-goodnight-scene"
            value={value.goodnightScene}
            domains={['scene']}
            emptyLabel={t('common.none')}
            onChange={(goodnightScene) => patch({ goodnightScene })}
          />
        </div>
      </div>

      <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
        <div>
          <div className="settings-row-label">{t('settings.home.peopleLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.peopleSublabel')}</div>
        </div>
        <EntityMultiPicker selectedIds={value.people} domains={PERSON_DOMAINS} onToggle={toggleIn('people', PERSON_DOMAINS)} />
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">{t('settings.home.vacuumLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.vacuumSublabel')}</div>
        </div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-vacuum"
            value={value.vacuum}
            domains={['vacuum']}
            emptyLabel={t('common.none')}
            onChange={(vacuum) => patch({ vacuum })}
          />
        </div>
      </div>

      <div className="settings-row">
        <div className="settings-row-label">{t('settings.home.vacuumBatteryLabel')}</div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-vacuum-battery"
            value={value.vacuumBattery}
            domains={['sensor']}
            emptyLabel={t('common.none')}
            onChange={(vacuumBattery) => patch({ vacuumBattery })}
          />
        </div>
      </div>

      <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
        <div>
          <div className="settings-row-label">{t('settings.home.watchLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.watchSublabel')}</div>
        </div>
        <EntityMultiPicker selectedIds={value.watch} domains={WATCH_DOMAINS} onToggle={toggleIn('watch', WATCH_DOMAINS)} />
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">{t('settings.home.emailCalendarLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.emailCalendarSublabel')}</div>
        </div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-email-calendar"
            value={value.emailImport.calendar}
            domains={['calendar']}
            emptyLabel={t('common.none')}
            onChange={(calendar) => patch({ emailImport: { ...value.emailImport, calendar } })}
          />
        </div>
      </div>

      <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
        <div>
          <div className="settings-row-label">{t('settings.home.emailSendersLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.emailSendersSublabel')}</div>
        </div>
        <textarea
          className="settings-input"
          rows={2}
          value={sendersText}
          aria-label={t('settings.home.emailSendersLabel')}
          placeholder="robin@example.com, jamie@example.com"
          onChange={(event) => setSendersText(event.target.value)}
          onBlur={() => patch({ emailImport: { ...value.emailImport, senders: emailList(sendersText) } })}
        />
      </div>

      <RidePhones value={value.ridePhones} onChange={(ridePhones) => patch({ ridePhones })} />

      <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
        <div>
          <div className="settings-row-label">{t('settings.home.appliancesLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.appliancesSublabel')}</div>
        </div>
        {value.appliances.map((row, index) => (
          <div key={index} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              className="settings-input"
              type="text"
              value={row.name}
              aria-label={t('settings.home.applianceName')}
              placeholder={t('settings.home.applianceName')}
              onChange={(event) => setAppliance(index, { name: event.target.value })}
              style={{ flex: 1 }}
            />
            <input
              className="settings-input"
              type="number"
              min={0.25}
              max={12}
              step={0.25}
              value={row.minutes / 60}
              aria-label={t('settings.home.applianceHours')}
              onChange={(event) => {
                const hours = Number(event.target.value);
                if (Number.isFinite(hours) && hours > 0) setAppliance(index, { minutes: Math.round(hours * 4) * 15 });
              }}
              style={{ width: 90 }}
            />
            <select
              className="settings-select"
              value={row.mode}
              aria-label={t('settings.home.applianceMode')}
              onChange={(event) => setAppliance(index, { mode: event.target.value === 'finish' ? 'finish' : 'start' })}
            >
              <option value="start">{t('settings.home.modeStart')}</option>
              <option value="finish">{t('settings.home.modeFinish')}</option>
            </select>
            <button
              type="button"
              className="settings-btn"
              aria-label={t('settings.home.removeAppliance')}
              onClick={() => patch({ appliances: value.appliances.filter((_, i) => i !== index) })}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {value.appliances.length < 6 && (
          <button
            type="button"
            className="settings-btn"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => patch({ appliances: [...value.appliances, { name: '', minutes: 120, mode: 'start' }] })}
          >
            {t('settings.home.addAppliance')}
          </button>
        )}
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">{t('settings.home.spotifyLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.spotifySublabel')}</div>
        </div>
        <div style={{ minWidth: 240, maxWidth: 360, flex: 1 }}>
          <EntityPicker
            id="home-spotify-player"
            value={value.spotifyPlayer}
            domains={['media_player']}
            emptyLabel={t('common.none')}
            onChange={(spotifyPlayer) => patch({ spotifyPlayer })}
          />
        </div>
      </div>

      <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
        <div>
          <div className="settings-row-label">{t('settings.home.playlistsLabel')}</div>
          <div className="settings-row-sublabel">{t('settings.home.playlistsSublabel')}</div>
        </div>
        {value.playlists.map((row, index) => (
          <div key={`${row.uri}-${index}`} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ flex: 1 }}>{row.name}</span>
            <button
              type="button"
              className="settings-btn"
              aria-label={t('settings.home.removePlaylist')}
              onClick={() => patch({ playlists: value.playlists.filter((_, i) => i !== index) })}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {value.playlists.length < 12 && (
          <PlaylistAdder onAdd={(row) => patch({ playlists: [...value.playlists, row] })} />
        )}
      </div>
    </div>
  );
}

/** Name plus a pasted Spotify share link; the link is checked before it is saved. */
function PlaylistAdder({ onAdd }: { onAdd: (row: { name: string; uri: string }) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const uri = spotifyUri(link);
  const bad = link.trim() !== '' && !uri;
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <input
        className="settings-input"
        type="text"
        value={name}
        aria-label={t('settings.home.playlistName')}
        placeholder={t('settings.home.playlistName')}
        onChange={(event) => setName(event.target.value)}
        style={{ width: 180 }}
      />
      <input
        className="settings-input"
        type="url"
        value={link}
        aria-label={t('settings.home.playlistLink')}
        aria-invalid={bad}
        placeholder={t('settings.home.playlistLink')}
        onChange={(event) => setLink(event.target.value)}
        style={{ flex: 1, minWidth: 220 }}
      />
      <button
        type="button"
        className="settings-btn"
        disabled={!name.trim() || !uri}
        onClick={() => {
          onAdd({ name: name.trim().slice(0, 40), uri });
          setName('');
          setLink('');
        }}
      >
        {t('settings.home.addPlaylist')}
      </button>
      {bad && <span className="settings-row-sublabel" role="alert">{t('settings.home.playlistBadLink')}</span>}
    </div>
  );
}
