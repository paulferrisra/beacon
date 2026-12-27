import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { FamilyMember } from '../types/family';
import { ApproveSheet } from './RewardsBoard';

const reward = { id: 'r1', name: 'Cinema', emoji: '🎬', stars: 10, member_ids: [] };

function setup(parentHasPin: boolean, verify: unknown = { ok: false }) {
  const members = [
    { id: 'robin', name: 'Robin', avatar: '🦊', color: '#3b82f6', role: 'parent', hasPin: parentHasPin, kidDisplayStyle: 'younger' },
    { id: 'milo', name: 'Milo', avatar: '🐨', color: '#22c55e', role: 'child', hasPin: true, kidDisplayStyle: 'younger' },
  ] as FamilyMember[];
  localStorage.setItem('beacon_family_members', JSON.stringify(members));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).includes('/beacon-auth/verify-pin')) return new Response(JSON.stringify(verify), { status: 200 });
    throw new Error('offline');
  }));
  const onApproved = vi.fn().mockResolvedValue(undefined);
  render(<ApproveSheet reward={reward} member={members[1]} onApproved={onApproved} onClose={vi.fn()} />);
  return onApproved;
}

const enterPin = () => {
  fireEvent.change(screen.getByPlaceholderText('Parent PIN'), { target: { value: '1234' } });
  fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
};

describe('ApproveSheet (fork)', () => {
  beforeEach(() => localStorage.clear());

  it('is a plain button when no parent has a PIN', async () => {
    const onApproved = setup(false);
    expect(screen.queryByPlaceholderText('Parent PIN')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onApproved).toHaveBeenCalledOnce());
  });

  it('asks for the PIN once a parent has one, and accepts a parent', async () => {
    const onApproved = setup(true, { ok: true, memberId: 'robin' });
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    enterPin();
    await waitFor(() => expect(onApproved).toHaveBeenCalledOnce());
  });

  it.each([['a wrong PIN', { ok: false }], ["a child's PIN", { ok: true, memberId: 'milo' }]])('refuses %s', async (_, verify) => {
    const onApproved = setup(true, verify);
    enterPin();
    expect(await screen.findByRole('alert')).toHaveTextContent("That's not a parent PIN");
    expect(onApproved).not.toHaveBeenCalled();
  });
});
