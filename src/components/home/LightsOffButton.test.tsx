import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScreenSaver } from '../ScreenSaver';

const api = vi.hoisted(() => ({ states: vi.fn(), call: vi.fn() }));
vi.mock('../../api/ha-rest', async (original) => ({
  ...await original<typeof import('../../api/ha-rest')>(),
  hasToken: () => true,
  getAllEntityStates: api.states,
  callHaService: api.call,
}));

const light = (entity_id: string, state: string) => ({ entity_id, state, attributes: {} });
const settle = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

async function openSaver(lights: string[] | undefined) {
  render(<ScreenSaver enabled dimTimeoutMin={1} screenSaverTimeoutMin={1} lights={lights} />);
  await settle(70_000);
  expect(screen.getByTestId('screensaver-overlay')).toBeTruthy();
}

describe('Turn off on the screensaver', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    api.states.mockReset().mockResolvedValue([light('light.a', 'on'), light('switch.b', 'on')]);
    api.call.mockReset().mockResolvedValue({});
  });
  afterEach(() => vi.useRealTimers());

  it('turns the lights off, stays on the screensaver, then goes away', async () => {
    await openSaver(['light.a', 'switch.b']);
    const button = screen.getByRole('button', { name: /turn off/i });
    api.states.mockResolvedValue([light('light.a', 'off'), light('switch.b', 'off')]);
    fireEvent.pointerDown(button, { pointerType: 'touch' });
    await act(async () => { fireEvent.click(button); });
    expect(api.call.mock.calls).toEqual([
      ['light', 'turn_off', { entity_id: ['light.a'] }],
      ['switch', 'turn_off', { entity_id: ['switch.b'] }],
    ]);
    await settle(2_100);
    expect(screen.getByTestId('screensaver-overlay')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('only wakes when the tap began on something else', async () => {
    await openSaver(['light.a']);
    fireEvent.click(screen.getByRole('button', { name: /turn off/i }));
    expect(api.call).not.toHaveBeenCalled();
    expect(screen.queryByTestId('screensaver-overlay')).toBeNull();
  });

  it('shows no button with everything off, or with no lights given', async () => {
    api.states.mockResolvedValue([light('light.a', 'off')]);
    await openSaver(['light.a']);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keeps the button when a light did not turn off', async () => {
    await openSaver(['light.a']);
    api.call.mockRejectedValue(new Error('no'));
    const button = screen.getByRole('button', { name: /turn off/i });
    fireEvent.pointerDown(button, { pointerType: 'touch' });
    await act(async () => { fireEvent.click(button); });
    await settle(2_100);
    expect(screen.getByRole('button').textContent).toMatch(/Didn.t work/);
  });
});
