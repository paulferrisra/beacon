import { useCallback, useEffect, useRef, useState } from 'react';
import type { BeaconSettings } from '../hooks/useSettings';
import { useFamily } from '../hooks/useFamily';
import type { CalendarEvent } from '../types';
import { HiddenCornerGesture, type HiddenCornerGestureHandle } from '../components/HiddenCornerGesture';
import { GuestBadge } from '../components/GuestBadge';
import { kioskHotCorner } from '../display/hidden-gesture';
import { useTranslation } from '../i18n';
import { PersonView } from './PersonView';

interface KidPersonDisplayProps {
  memberId: string;
  settings: BeaconSettings;
  events: CalendarEvent[];
  onExit: () => void;
  /** Opens Beacon Settings in place. Kid Display stays assigned. */
  onOpenSettings?: () => void;
  /** Settings overlay is covering Kid Display. */
  settingsOpen?: boolean;
  guestActive?: boolean;
  onEnterGuest?: () => void;
  onExitGuest?: () => void;
  /** Bumped when voice or text finishes a chore, so the list reloads. */
  choresTick?: number;
}

/**
 * Fork: the Kid Display is the person page, locked to one person. Hold or
 * triple-tap the hidden corner (a parent PIN when one is set) for the parent
 * menu: Settings or leave. The app runs the screensaver.
 */
export function KidPersonDisplay({ memberId, settings, events, onExit, onOpenSettings, settingsOpen = false, guestActive = false, onEnterGuest, onExitGuest, choresTick = 0 }: KidPersonDisplayProps) {
  const { t } = useTranslation();
  const { members } = useFamily();
  const member = members.find((m) => m.id === memberId);
  const gestureRef = useRef<HiddenCornerGestureHandle>(null);
  const [parentMenuOpen, setParentMenuOpen] = useState(false);
  const handleGranted = useCallback((granted: boolean) => {
    if (!granted || guestActive) return;
    setParentMenuOpen(true);
    gestureRef.current?.reset();
  }, [guestActive]);
  const closeParentMenu = useCallback(() => setParentMenuOpen(false), []);

  useEffect(() => {
    if (!parentMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat) return;
      event.preventDefault();
      setParentMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [parentMenuOpen]);

  return (
    <div className="person-kiosk">
      <PersonView
        memberId={memberId}
        members={members}
        events={events}
        timeFormat={settings.timeFormat === '24h' ? '24h' : '12h'}
        currencySymbol={settings.currencySymbol || '$'}
        guestActive={guestActive}
        presenceIds={settings.homeControl?.people}
        choresTick={choresTick}
      />
      {guestActive && <GuestBadge />}
      {parentMenuOpen ? (
        <div className="kiosk-reveal-backdrop" onClick={closeParentMenu}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="kid-parent-title"
            className="kiosk-reveal-dialog focus-parent-dialog"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="kid-parent-title" className="kiosk-reveal-title">{t('focus.parentTitle')}</h2>
            <p className="kiosk-reveal-copy">{t('focus.parentBody', { name: member?.name ?? '' })}</p>
            <div className="kiosk-reveal-actions focus-parent-actions">
              <button type="button" className="settings-btn settings-btn--primary" onClick={() => { closeParentMenu(); onOpenSettings?.(); }}>
                {t('focus.openSettings')}
              </button>
              <button type="button" className="settings-btn" onClick={() => { closeParentMenu(); onExit(); }}>
                {t('focus.exitKidDisplay')}
              </button>
              <button type="button" className="settings-btn" onClick={closeParentMenu}>
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {!parentMenuOpen && !settingsOpen ? (
        <HiddenCornerGesture
          ref={gestureRef}
          purpose="kid-display"
          memberName={member?.name ?? ''}
          corner={kioskHotCorner(settings.sidebarPosition || 'left')}
          members={members}
          guestPin={settings.guestPin}
          guestActive={guestActive}
          onEnterGuest={onEnterGuest}
          onExitGuest={onExitGuest}
          onGrantedChange={handleGranted}
          parentMenu
        />
      ) : null}
    </div>
  );
}
