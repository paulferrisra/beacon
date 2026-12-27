import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { useChores } from '../hooks/useChores';
import type { Chore } from '../types/family';
import { ChoreGroups } from './ChoreGroups';

const chore = (name: string, frequency: Chore['frequency']): Chore => ({ id: name, name, frequency, value_cents: 0, assigned_to: ['milo'] });
const api = {
  isChoreCompletedToday: (id: string) => id === 'Read',
  isChoreCheckedByGuest: () => false,
  handedFrom: () => null,
  completeChore: vi.fn(),
  uncompleteChore: vi.fn(),
} as unknown as ReturnType<typeof useChores>;

describe('ChoreGroups (fork)', () => {
  it('puts chores under their own period, one-time ones under Today, and leaves out empty groups', () => {
    render(<ChoreGroups chores={[chore('Bins', 'weekly'), chore('Shelf', 'once'), chore('Read', 'daily'), chore('Dishes', 'daily')]} memberId="milo" members={[]} api={api} currencySymbol="⭐" />);
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Today', 'This week']);
    const today = within(screen.getByRole('region', { name: 'Today' }));
    expect(today.getByText('1/3')).toBeInTheDocument();
    expect(today.getByText('Shelf')).toBeInTheDocument();
    expect(today.queryByText('Bins')).toBeNull();
  });
});
