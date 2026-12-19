import { useCallback } from 'react';
import type { BeaconSettings } from '../hooks/useSettings';
import { useFamily } from '../hooks/useFamily';
import type { CalendarEvent } from '../types';
import { HiddenCornerGesture } from '../components/HiddenCornerGesture';
import { ScreenSaver } from '../components/ScreenSaver';
import { GuestBadge } from '../components/GuestBadge';
import { kioskHotCorner } from '../display/hidden-gesture';
import { PersonView } from './PersonView';

interface KidPersonDisplayProps {
  memberId: string;
  settings: BeaconSettings;
  events: CalendarEvent[];
  onExit: () => void;
  guestActive?: boolean;
  onEnterGuest?: () => void;
  onExitGuest?: () => void;
}

/**
 * Fork: the Kid Display is the person page, locked to one person. Hold or
 * triple-tap the hidden corner (a parent PIN when one is set) to leave.
 */
export function KidPersonDisplay({ memberId, settings, events, onExit, guestActive = false, onEnterGuest, onExitGuest }: KidPersonDisplayProps) {
  const { members } = useFamily();
  const member = members.find((m) => m.id === memberId);
  const handleGranted = useCallback((granted: boolean) => {
    if (granted && !guestActive) onExit();
  }, [guestActive, onExit]);

  return (
    <div className="person-kiosk">
      <PersonView
        memberId={memberId}
        members={members}
        events={events}
        timeFormat={settings.timeFormat === '24h' ? '24h' : '12h'}
        currencySymbol={settings.currencySymbol || '$'}
        guestActive={guestActive}
      />
      {guestActive && <GuestBadge />}
      <HiddenCornerGesture
        purpose="kid-display"
        memberName={member?.name ?? ''}
        corner={kioskHotCorner(settings.sidebarPosition || 'left')}
        members={members}
        guestPin={settings.guestPin}
        guestActive={guestActive}
        onEnterGuest={onEnterGuest}
        onExitGuest={onExitGuest}
        onGrantedChange={handleGranted}
      />
      <ScreenSaver
        enabled={settings.screenSaverEnabled}
        dimTimeoutMin={settings.dimTimeout}
        screenSaverTimeoutMin={settings.screenSaverTimeout}
        mode={settings.screenSaverMode}
        photoDirectory={settings.photoDirectory}
        photoInterval={settings.photoInterval}
        photoTransition={settings.photoTransition}
      />
    </div>
  );
}
