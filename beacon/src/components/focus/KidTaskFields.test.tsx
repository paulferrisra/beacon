import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KidTaskFields } from './KidTaskFields';

const PHOTO = 'data:image/png;base64,AAAA';

describe('KidTaskFields', () => {
  it('offers the photo upload unless told not to', () => {
    const { container, rerender } = render(<KidTaskFields icon="🧹" photo="" dueBy="" onChange={vi.fn()} />);
    expect(container.querySelector('input[type="file"]')).not.toBeNull();
    rerender(<KidTaskFields allowPhoto={false} icon="🧹" photo="" dueBy="" onChange={vi.fn()} />);
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(container.querySelector('input[type="time"]')).not.toBeNull();
  });

  it('still lets a saved photo be removed when the upload is hidden', () => {
    const onChange = vi.fn();
    render(<KidTaskFields allowPhoto={false} icon="🧹" photo={PHOTO} dueBy="" onChange={onChange} />);
    screen.getByRole('button', { name: /remove/i }).click();
    expect(onChange).toHaveBeenCalledWith({ photo: '' });
  });
});
