import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Zap,
  Users,
  Calendar,
  ListChecks,
  ClipboardList,
  Trophy,
  Music,
  Image,
  Settings,
  Timer as TimerIcon,
  CloudSun,
  ChefHat, UtensilsCrossed,
  MoreHorizontal,
  X,
} from 'lucide-react';
import { useTranslation, type TranslationKey } from '../i18n';
import { isTabHidden, splitMobileTabs, type HideableTab } from '../display/hidden-tabs';

export type SidebarView = HideableTab | 'settings';

interface SidebarProps {
  activeView: SidebarView;
  onChangeView: (view: SidebarView) => void;
  position?: 'left' | 'right' | 'bottom';
  /** Guest mode hides Settings. Family and reward edits live there. */
  showSettings?: boolean;
  /** Tabs switched off under Settings → Appearance. Settings itself always shows. */
  hiddenTabs?: readonly string[];
}

const ICON_SIZE = 24;
const STROKE_WIDTH = 1.5;

export interface NavItem {
  id: HideableTab;
  icon: React.ReactNode;
  labelKey: TranslationKey;
}

/**
 * Fork: views reached from inside another view rather than the menu. Timer
 * opens from the + button, or from the running-timer chip at the bottom.
 * Tasks and shopping are one Lists view now (the `grocery` item). Chores are
 * part of People.
 */
export const IN_OTHER_VIEWS = new Set<SidebarView>(['leaderboard', 'chores', 'recipes', 'timer', 'tasks']);

export const NAV_ITEMS: NavItem[] = [
  // Fork: to-do sits with chores; the timer sits under meals. Recipes and the
  // leaderboard live inside Meals and Chores, so the menu skips them.
  { id: 'dashboard', icon: <LayoutDashboard size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.dashboard' },
  // Fork: lights, heating, door and power – a bolt reads less like "the main page" than a house.
  { id: 'home', icon: <Zap size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.home' },
  { id: 'people', icon: <Users size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.people' },
  { id: 'calendar', icon: <Calendar size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.calendar' },
  { id: 'chores', icon: <ListChecks size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.chores' },
  { id: 'tasks', icon: <ClipboardList size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.tasks' },
  { id: 'grocery', icon: <ClipboardList size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.grocery' },
  { id: 'meals', icon: <UtensilsCrossed size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.meals' },
  { id: 'timer', icon: <TimerIcon size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.timer' },
  { id: 'recipes', icon: <ChefHat size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.recipes' },
  { id: 'leaderboard', icon: <Trophy size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.leaderboard' },
  { id: 'music', icon: <Music size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.music' },
  { id: 'photos', icon: <Image size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.photos' },
  { id: 'weather', icon: <CloudSun size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />, labelKey: 'nav.weather' },
];

export function Sidebar({
  activeView,
  onChangeView,
  position = 'left',
  showSettings = true,
  hiddenTabs = [],
}: SidebarProps) {
  const { t } = useTranslation();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  // Fork: the tapped button lights up at once, and the view it opens is drawn straight after.
  // (startTransition draws the view in small slices, which takes the kitchen frame longer.)
  const [pressed, setPressed] = useState<SidebarView | null>(null);
  const lit = pressed ?? activeView;
  const changeView = useRef(onChangeView);
  changeView.current = onChangeView;
  useEffect(() => {
    if (!pressed) return undefined;
    const open = () => {
      changeView.current(pressed);
      setPressed(null);
    };
    let timer = 0;
    const frame = requestAnimationFrame(() => { timer = window.setTimeout(open, 0); });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [pressed]);
  const go = (view: SidebarView) => setPressed(view);

  // Fork: the leaderboard lives on Chores and recipes on Meals, not in the menu.
  const navItems = NAV_ITEMS.filter((item) => !IN_OTHER_VIEWS.has(item.id) && !isTabHidden(hiddenTabs, item.id));
  const mobileSplit = splitMobileTabs(navItems.map((item) => item.id));
  const mobileTabItems = navItems.filter((item) => mobileSplit.bar.includes(item.id));
  const mobileOverflowItems = navItems.filter((item) => mobileSplit.more.includes(item.id));
  const showMore = mobileOverflowItems.length > 0 || showSettings;

  const handleMobileNav = (view: SidebarView) => {
    go(view);
    setMobileMoreOpen(false);
  };

  return (
    <>
      {/* Desktop sidebar */}
      <nav
        className={`sidebar sidebar--desktop sidebar--${position}`}
        aria-label={t('nav.mainNavigation')}
        style={position === 'bottom' ? { display: 'none' } : undefined}
      >

        {/* Main nav icons */}
        <div className="sidebar-nav-group">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`sidebar-icon ${lit === item.id ? 'sidebar-icon--active' : ''}`}
              onClick={() => go(item.id)}
              title={t(item.labelKey)}
              aria-label={t(item.labelKey)}
            >
              {item.icon}
              {/* Fork: a short label under the icon where there's room (the kitchen frame). */}
              <span className="sidebar-icon-label" aria-hidden="true">{t(item.labelKey)}</span>
            </button>
          ))}
        </div>

        {/* Divider */}
        <div className="sidebar-divider" />

        {/* Bottom utility icons */}
        {showSettings && (
        <div className="sidebar-nav-group sidebar-nav-group--bottom">
          <button
            type="button"
            className={`sidebar-icon ${lit === 'settings' ? 'sidebar-icon--active' : ''}`}
            onClick={() => go('settings')}
            title={t('nav.settings')}
            aria-label={t('nav.settings')}
          >
            <Settings size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />
            <span className="sidebar-icon-label" aria-hidden="true">{t('nav.settings')}</span>
          </button>
        </div>
        )}
      </nav>

      {/* Slot above the bottom nav. The Call button docks here when this bar is the layout in use. */}
      <div className="intercom-dock" data-intercom-dock="" />

      {/* Mobile bottom tab bar (hidden on desktop via CSS) */}
      <nav className="mobile-tab-bar" aria-label={t('nav.mainNavigation')}>
        {mobileTabItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-tab ${lit === item.id ? 'mobile-tab--active' : ''}`}
            onClick={() => handleMobileNav(item.id)}
            aria-label={t(item.labelKey)}
          >
            {item.icon}
            <span className="mobile-tab-label">{t(item.labelKey)}</span>
          </button>
        ))}
        {/* More button */}
        {showMore && (
        <button
          type="button"
          className={`mobile-tab ${mobileMoreOpen ? 'mobile-tab--active' : ''}`}
          onClick={() => setMobileMoreOpen((prev) => !prev)}
          aria-label={t('nav.more')}
        >
          <MoreHorizontal size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />
          <span className="mobile-tab-label">{t('nav.more')}</span>
        </button>
        )}

        {/* Overflow menu */}
        {mobileMoreOpen && (
          <>
            <div
              className="mobile-more-backdrop"
              onClick={() => setMobileMoreOpen(false)}
            />
            <div className="mobile-more-menu">
              <div className="mobile-more-header">
                <span className="mobile-more-title">{t('nav.more')}</span>
                <button
                  type="button"
                  className="mobile-more-close"
                  onClick={() => setMobileMoreOpen(false)}
                  aria-label={t('nav.closeMenu')}
                >
                  <X size={20} strokeWidth={2} />
                </button>
              </div>
              {mobileOverflowItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mobile-more-item ${lit === item.id ? 'mobile-more-item--active' : ''}`}
                  onClick={() => handleMobileNav(item.id)}
                >
                  {item.icon}
                  <span>{t(item.labelKey)}</span>
                </button>
              ))}
              {showSettings && (
              <button
                type="button"
                className={`mobile-more-item ${lit === 'settings' ? 'mobile-more-item--active' : ''}`}
                onClick={() => handleMobileNav('settings')}
              >
                <Settings size={ICON_SIZE} strokeWidth={STROKE_WIDTH} />
                <span>{t('nav.settings')}</span>
              </button>
              )}
            </div>
          </>
        )}
      </nav>
    </>
  );
}
