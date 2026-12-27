import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useAfterPaint } from './useAfterPaint';

describe('useAfterPaint', () => {
  it('keeps the old value for the first render, then catches up', async () => {
    const { result, rerender } = renderHook(({ v }) => useAfterPaint(v), { initialProps: { v: 'a' } });
    rerender({ v: 'b' });
    expect(result.current).toBe('a');
    await waitFor(() => expect(result.current).toBe('b'));
  });

  it('lands on the last of several quick changes', async () => {
    const { result, rerender } = renderHook(({ v }) => useAfterPaint(v), { initialProps: { v: 1 } });
    rerender({ v: 2 });
    rerender({ v: 3 });
    await waitFor(() => expect(result.current).toBe(3));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(result.current).toBe(3);
  });
});
