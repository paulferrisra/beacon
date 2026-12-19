import { CardDefinition } from '../../types/dashboard-cards';
import { ClockWeatherCard } from './ClockWeatherCard';
import { FamilyCalendarCard } from './FamilyCalendarCard';
import { AgendaTodayCard } from './AgendaTodayCard';
import { AgendaWeekCard } from './AgendaWeekCard';
import { MenuCard } from './MenuCard';
import { TasksCard } from './TasksCard';
import { ShoppingCard } from './ShoppingCard';
import { HaEntityCard } from './HaEntityCard';
import { HaEntitiesListCard } from './HaEntitiesListCard';
import { HaToggleCard } from './HaToggleCard';
import { HomeSensorsCard } from './HomeSensorsCard';
import { HomeCard } from './HomeCard';
import { NextUpCard } from './NextUpCard';
import { PeopleCard } from './PeopleCard';
import { PhotoCard } from './PhotoCard';
import { ChoreRingsCard } from './ChoreRingsCard';
import { ShoppingGlanceCard } from './ShoppingGlanceCard';
import { FamilyCard } from './FamilyCard';
import { DashListsCard } from './DashListsCard';

export const cardRegistry: Record<string, CardDefinition> = {
  'clock-weather': {
    type: 'clock-weather',
    displayNameKey: 'cards.clockWeather.displayName',
    icon: '🕐',
    component: ClockWeatherCard,
    defaultConfig: {},
    defaultSize: 'lg',
    allowedRegions: ['topbar', 'main', 'sidebar'],
  },
  'family-calendar': {
    type: 'family-calendar',
    displayNameKey: 'cards.familyCalendar.displayName',
    icon: '📅',
    component: FamilyCalendarCard,
    defaultConfig: { show_other: true },
    defaultSize: 'lg',
    configFields: [
      {
        type: 'toggle',
        key: 'show_other',
        labelKey: 'cards.familyCalendar.showOtherLabel',
        descriptionKey: 'cards.familyCalendar.showOtherDescription',
      },
    ],
    allowedRegions: ['main'],
  },
  'agenda-today': {
    type: 'agenda-today',
    displayNameKey: 'cards.agendaToday.displayName',
    icon: '📋',
    component: AgendaTodayCard,
    defaultConfig: {},
    defaultSize: 'md',
    allowedRegions: ['main'],
  },
  'agenda-week': {
    type: 'agenda-week',
    displayNameKey: 'cards.agendaWeek.displayName',
    icon: '🗓️',
    component: AgendaWeekCard,
    defaultConfig: {},
    defaultSize: 'md',
    allowedRegions: ['main'],
  },
  menu: {
    type: 'menu',
    displayNameKey: 'cards.menu.displayName',
    icon: '🍽️',
    component: MenuCard,
    defaultConfig: {},
    defaultSize: 'sm',
    allowedRegions: ['sidebar'],
  },
  tasks: {
    type: 'tasks',
    displayNameKey: 'cards.tasks.displayName',
    icon: '✅',
    component: TasksCard,
    defaultConfig: {},
    defaultSize: 'sm',
    allowedRegions: ['sidebar'],
  },
  shopping: {
    type: 'shopping',
    displayNameKey: 'cards.shopping.displayName',
    icon: '🛒',
    component: ShoppingCard,
    defaultConfig: { shoppingEntity: '' },
    defaultSize: 'sm',
    configFields: [
      { type: 'entity', key: 'shoppingEntity', labelKey: 'cards.shopping.entityLabel' },
    ],
    allowedRegions: ['sidebar'],
  },
  'ha-entity': {
    type: 'ha-entity',
    displayNameKey: 'cards.haEntity.displayName',
    icon: '📟',
    component: HaEntityCard,
    defaultConfig: { entity_id: '', title: '', subtitle: '' },
    defaultSize: 'sm',
    configFields: [
      { type: 'entity', key: 'entity_id', labelKey: 'cards.common.entityLabel' },
      { type: 'text', key: 'title', labelKey: 'cards.common.titleLabel' },
      { type: 'text', key: 'subtitle', labelKey: 'cards.common.subtitleLabel' },
    ],
    allowedRegions: ['topbar', 'sidebar', 'main'],
  },
  'ha-entities-list': {
    type: 'ha-entities-list',
    displayNameKey: 'cards.haEntitiesList.displayName',
    icon: '📶',
    component: HaEntitiesListCard,
    defaultConfig: { title: '', subtitle: '', entity_ids: [] },
    defaultSize: 'sm',
    configFields: [
      { type: 'text', key: 'title', labelKey: 'cards.common.titleLabel' },
      { type: 'text', key: 'subtitle', labelKey: 'cards.common.subtitleLabel' },
      { type: 'entity-list', key: 'entity_ids', labelKey: 'cards.common.entitiesLabel' },
    ],
    allowedRegions: ['topbar', 'sidebar', 'main'],
  },
  'ha-toggle': {
    type: 'ha-toggle',
    displayNameKey: 'cards.haToggle.displayName',
    icon: '💡',
    component: HaToggleCard,
    defaultConfig: { entity_ids: [], title: '', subtitle: '' },
    defaultSize: 'sm',
    configFields: [
      { type: 'entity-list', key: 'entity_ids', labelKey: 'cards.common.entitiesLabel', legacyKey: 'entity_id' },
      { type: 'text', key: 'title', labelKey: 'cards.common.titleLabel' },
      { type: 'text', key: 'subtitle', labelKey: 'cards.common.subtitleLabel' },
    ],
    allowedRegions: ['topbar', 'sidebar', 'main'],
  },
  'home-sensors': {
    type: 'home-sensors',
    displayNameKey: 'cards.homeSensors.displayName',
    icon: '🌡️',
    component: HomeSensorsCard,
    defaultConfig: {},
    defaultSize: 'md',
    allowedRegions: ['topbar', 'sidebar', 'main'],
  },
  // Fork: Today dashboard cards.
  'next-up': {
    type: 'next-up',
    displayNameKey: 'cards.nextUp.displayName',
    icon: '⏱️',
    component: NextUpCard,
    defaultConfig: {},
    defaultSize: 'md',
    allowedRegions: ['main', 'sidebar'],
  },
  people: {
    type: 'people',
    displayNameKey: 'cards.people.displayName',
    icon: '🏡',
    component: PeopleCard,
    defaultConfig: {},
    defaultSize: 'sm',
    allowedRegions: ['sidebar', 'main'],
  },
  photo: {
    type: 'photo',
    displayNameKey: 'cards.photo.displayName',
    icon: '🖼️',
    component: PhotoCard,
    defaultConfig: {},
    defaultSize: 'md',
    allowedRegions: ['sidebar', 'main'],
  },
  'chore-rings': {
    type: 'chore-rings',
    displayNameKey: 'cards.choreRings.displayName',
    icon: '⭕',
    component: ChoreRingsCard,
    defaultConfig: {},
    defaultSize: 'sm',
    allowedRegions: ['sidebar', 'main'],
  },
  // Fork: a tile per person (chores ring, home/out, next event) – opens their page.
  family: {
    type: 'family',
    displayNameKey: 'cards.family.displayName',
    icon: '👪',
    component: FamilyCard,
    defaultConfig: {},
    defaultSize: 'sm',
    allowedRegions: ['sidebar', 'main'],
  },
  // Fork: open items from lists marked "Show on dashboard".
  'dash-lists': {
    type: 'dash-lists',
    displayNameKey: 'cards.dashLists.displayName',
    icon: '📝',
    component: DashListsCard,
    defaultConfig: {},
    defaultSize: 'sm',
    allowedRegions: ['sidebar', 'main'],
  },
  'shopping-glance': {
    type: 'shopping-glance',
    displayNameKey: 'cards.shoppingGlance.displayName',
    icon: '🛒',
    component: ShoppingGlanceCard,
    defaultConfig: {},
    defaultSize: 'sm',
    allowedRegions: ['sidebar', 'main'],
  },
  // Fork: heating, scenes, lights and electricity from Settings → Home page.
  home: {
    type: 'home',
    displayNameKey: 'cards.home.displayName',
    icon: '🏠',
    component: HomeCard,
    defaultConfig: { show_heating: true, show_door: true, show_scenes: true, show_lights: true, show_prices: true },
    defaultSize: 'md',
    configFields: [
      { type: 'toggle', key: 'show_heating', labelKey: 'cards.home.showHeating' },
      { type: 'toggle', key: 'show_scenes', labelKey: 'cards.home.showScenes' },
      { type: 'toggle', key: 'show_lights', labelKey: 'cards.home.showLights' },
      { type: 'toggle', key: 'show_prices', labelKey: 'cards.home.showPrices' },
      { type: 'toggle', key: 'show_door', labelKey: 'cards.home.showDoor' },
    ],
    allowedRegions: ['sidebar', 'main'],
  },
};

export function getCardDefinition(type: string): CardDefinition | undefined {
  return cardRegistry[type];
}
