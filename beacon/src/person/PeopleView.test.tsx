import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CalendarEvent } from '../types';
import type { FamilyMember } from '../types/family';
import { PeopleView } from './PeopleView';

const members = [
  { id: 'robin', name: 'Robin', avatar: '🦊', color: '#3b82f6', role: 'parent' },
  { id: 'milo', name: 'Milo', avatar: '🐨', color: '#22c55e', role: 'child' },
] as FamilyMember[];

function setup(props: Partial<React.ComponentProps<typeof PeopleView>> = {}) {
  const onPerson = vi.fn();
  const onManaging = vi.fn();
  const view = render(
    <PeopleView
      members={members}
      person={null}
      onPerson={onPerson}
      managing={false}
      onManaging={onManaging}
      events={[]}
      timeFormat="24h"
      currencySymbol="⭐"
      presenceIds={[]}
      {...props}
    />,
  );
  return { ...view, onPerson, onManaging };
}

describe('PeopleView (fork)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    localStorage.setItem('beacon_family_members', JSON.stringify(members));
    localStorage.setItem('beacon_chores', JSON.stringify([
      { id: 'c1', name: 'Read', value_cents: 100, frequency: 'daily', assigned_to: ['milo'], icon: '📖' },
      { id: 'c2', name: 'Water plants', value_cents: 100, frequency: 'daily', assigned_to: [], icon: '🪴' },
    ]));
    localStorage.setItem('beacon_rewards', JSON.stringify([{ id: 'r1', name: 'Movie night', emoji: '🍿', stars: 20, member_ids: [] }]));
  });

  it('shows everyone with their chores, open chores and next reward', () => {
    setup();
    expect(screen.getByRole('button', { name: /Read/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Water plants')).toBeInTheDocument();
    expect(screen.getAllByText('Movie night')).toHaveLength(1);
  });

  it('ticks a chore and counts it on the leaderboard', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Read/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Read/ })).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(screen.getByText(/^1 chore ·/)).toBeInTheDocument());
  });

  it('opens a person from their tile and goes back to everyone', () => {
    const { onPerson, unmount } = setup();
    fireEvent.click(screen.getByRole('button', { name: /Milo/ }));
    expect(onPerson).toHaveBeenCalledWith('milo');
    unmount();
    const second = setup({ person: 'milo' });
    fireEvent.click(screen.getByRole('button', { name: 'Everyone' }));
    expect(second.onPerson).toHaveBeenCalledWith(null);
  });

  it('lists every chore and reward to edit, and hides the editor from guests', () => {
    const { unmount } = setup({ managing: true });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Read' }));
    expect(screen.getByDisplayValue('Read')).toBeInTheDocument();
    expect(screen.queryByText('Due by')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit Movie night' })).toBeInTheDocument();
    unmount();
    const { container } = setup({ managing: true, guestActive: true });
    expect(within(container).queryByText('Chores and rewards')).toBeNull();
  });

  const column = (id: string) => document.querySelector<HTMLElement>(`[data-member="${id}"]`)!;
  const drag = (name: RegExp, to: string, pointerType = 'mouse') => {
    document.elementsFromPoint = () => [column(to)];
    const init = { pointerId: 1, pointerType, button: 0, bubbles: true };
    const event = (type: string, x: number) => Object.assign(new MouseEvent(type, { ...init, clientX: x, clientY: 200 }), { pointerId: 1, pointerType });
    fireEvent(screen.getByRole('button', { name }), event('pointerdown', 10));
    fireEvent(window, event('pointermove', 200));
    fireEvent(window, event('pointerup', 200));
    // The browser's click after the drag, which must not tick anything.
    if (pointerType === 'mouse') fireEvent.click(column(to).querySelector('.person-chore') ?? document.body);
  };

  it('hands a chore to someone else for today when dragged, and gives it back', async () => {
    setup();
    drag(/Read/, 'robin');
    await waitFor(() => expect(within(column('robin')).getByText('from Milo')).toBeInTheDocument());
    expect(within(column('milo')).queryByRole('button', { name: /Read/ })).toBeNull();
    // The chore itself still belongs to Milo.
    expect(JSON.parse(localStorage.getItem('beacon_chores')!)[0].assigned_to).toEqual(['milo']);

    drag(/Read/, 'milo');
    await waitFor(() => expect(within(column('milo')).getByRole('button', { name: /Read/ })).toBeInTheDocument());
    expect(screen.queryByText('from Milo')).toBeNull();
  });

  it('leaves the chore alone when a finger swipes instead of holding', () => {
    setup();
    drag(/Read/, 'robin', 'touch');
    expect(within(column('milo')).getByRole('button', { name: /Read/ })).toHaveAttribute('aria-pressed', 'false');
    expect(localStorage.getItem('beacon_chore_handovers')).toBeNull();
  });

  it('claims an open chore for today only', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Claim' }));
    fireEvent.click(document.querySelectorAll('.chores-assign-btn')[1]);
    await waitFor(() => expect(within(column('milo')).getByRole('button', { name: /Water plants/ })).toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem('beacon_chores')!)[1].assigned_to).toEqual([]);
  });

  it("shows each person's next event, without their name in it", () => {
    const now = new Date();
    const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString();
    // On now, so it's today whatever time the test runs.
    const event = { id: 'e1', title: 'Milo – Football', start: at(-1), end: at(60), allDay: false, calendarId: 'c' } as CalendarEvent;
    setup({ events: [event] });
    expect(within(column('milo')).getByText('Football')).toBeInTheDocument();
    expect(within(column('robin')).queryByText('Football')).toBeNull();
  });
});
