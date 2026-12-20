import { describe, expect, it } from 'vitest';
import { withFamilyCard } from './useDashboardLayout';
import type { DashboardRegionLayout } from '../types/dashboard-cards';

const c = (id: string, y: number) => ({ id, type: id, size: 'sm' as const, config: {}, layout: { x: 0, y, w: 12, h: 3 } });

describe('family card (fork)', () => {
  it("replaces who's home and the chore rings, with the lists card under it", () => {
    const regions: DashboardRegionLayout = { topbar: [], main: [], sidebar: [c('people', 0), c('chore-rings', 4), c('home', 7)] };
    const out = withFamilyCard(regions);
    const order = [...out.sidebar].sort((a, b) => (a.layout?.y ?? 0) - (b.layout?.y ?? 0)).map((x) => x.type);
    expect(order).toEqual(['family', 'dash-lists', 'home']);
  });

  it('leaves a layout that already has the family card alone', () => {
    const regions: DashboardRegionLayout = { topbar: [], main: [], sidebar: [c('family', 0), c('people', 5)] };
    expect(withFamilyCard(regions)).toBe(regions);
  });
});

describe('lists under the calendar (fork)', () => {
  it('moves the lists card from the side to under the calendar, once', async () => {
    const { withListsUnderCalendar, LISTS_MOVED } = await import('./useDashboardLayout');
    const main = [{ ...c('next-up', 0), layout: { x: 0, y: 0, w: 24, h: 6 } }, { ...c('family-calendar', 6), layout: { x: 0, y: 6, w: 24, h: 10 } }];
    const regions: DashboardRegionLayout = { topbar: [], main, sidebar: [c('family', 0), c('dash-lists', 5), c('home', 7)] };
    const out = withListsUnderCalendar(regions);
    expect(out.sidebar.map((x) => x.type)).toEqual(['family', 'home']);
    const lists = out.main.find((x) => x.type === 'dash-lists')!;
    expect(lists.layout).toEqual({ x: 0, y: 16, w: 24, h: 3 });
    expect(lists.config[LISTS_MOVED]).toBe(true);

    // Moved back to the side in Edit Dashboard: it stays there.
    const back: DashboardRegionLayout = { ...out, main: out.main.filter((x) => x !== lists), sidebar: [...out.sidebar, lists] };
    expect(withListsUnderCalendar(back)).toBe(back);
  });
});
