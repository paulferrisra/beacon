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
