import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RewardForm } from './RewardsBoard';

describe('RewardForm (fork)', () => {
  it('saves the emoji picked from the grid', () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<RewardForm reward={null} kids={[]} onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: '🎁' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('Reward'), { target: { value: 'Cinema' } });
    fireEvent.click(screen.getByRole('button', { name: '🎬' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Cinema', emoji: '🎬' }));
  });

  it('keeps an older emoji that is not in the grid', () => {
    const reward = { id: 'r1', name: 'Rocket', emoji: '🚀', stars: 10, member_ids: [] };
    render(<RewardForm reward={reward} kids={[]} onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: '🚀' })).toHaveAttribute('aria-pressed', 'true');
  });
});
