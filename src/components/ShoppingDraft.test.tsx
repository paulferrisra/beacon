import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { addCalendarDays, localDayKey } from '../api/date-keys';
import { lookForTicks } from '../shopping/ticks';
import { ShoppingDraft } from './ShoppingDraft';

const today = localDayKey();
const put = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));
const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');

function open() {
  put('beacon-local-tasks', [
    { id: 'a', summary: 'Eggs', status: 'needs_action', listId: 'beacon-shopping' },
    { id: 'b', summary: 'Salt', status: 'needs_action', listId: 'beacon-shopping' },
  ]);
  put('fork_shopping', { fromDinners: { eggs: today }, orders: [21, 14, 7].map((d) => ({ date: addCalendarDays(today, -d), items: [{ key: 'milk', name: 'Milk', product: { name: 'Mellanmjölk 1,5 l' } }] })) });
  render(<ShoppingDraft listId="beacon-shopping" getClient={() => null} aiTaskEntityId="" locale="en-AU" onBack={vi.fn()} onListChanged={vi.fn()} />);
}

it('moves an item, picks a product, saves the order and undoes it', async () => {
  open();
  const status = () => stored('beacon-local-tasks').map((task: { status: string }) => task.status);
  const buy = await screen.findByRole('region', { name: 'Buy' });
  await within(buy).findByText('Eggs');
  expect(within(buy).getByText(/about every 7 days/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Have it: Salt' }));
  expect(within(screen.getByRole('region', { name: 'Have' })).getByText('Salt')).toBeInTheDocument();

  const milk = within(buy).getByText('Milk').closest('li')!;
  fireEvent.click(within(milk).getByText('Pick product'));
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Mellanmjölk 1,5 l'));
  expect(within(milk).getByText('Mellanmjölk 1,5 l')).toBeInTheDocument();
  await waitFor(() => expect(stored('fork_shopping').products.milk).toEqual({ name: 'Mellanmjölk 1,5 l' }));

  fireEvent.click(screen.getByRole('button', { name: 'One more: Milk' }));
  expect(within(screen.getByRole('group', { name: 'How many: Milk' })).getByText('2')).toBeInTheDocument();

  fireEvent.click(screen.getByText('Order placed'));
  expect(stored('fork_shopping').orders).toHaveLength(3);
  fireEvent.click(screen.getByText('Save 2 as bought?'));
  await screen.findByText('2 saved as bought');
  await waitFor(() => expect(status()).toEqual(['completed', 'completed']));
  expect(stored('fork_shopping').orders[3].items.map((item: { key: string }) => item.key).sort()).toEqual(['eggs', 'milk']);

  expect(stored('fork_shopping').orders[3].items.find((item: { key: string }) => item.key === 'milk').qty).toBe(2);
  expect(stored('fork_shopping').fromDinners).toEqual({});
  // Its own ticks aren't a second shop.
  await lookForTicks('beacon-shopping');
  expect(stored('fork_shopping').orders).toHaveLength(4);

  fireEvent.click(screen.getByText('Undo'));
  await waitFor(() => expect(status()).toEqual(['needs_action', 'needs_action']));
  await waitFor(() => expect(stored('fork_shopping').orders).toHaveLength(3));
  expect(stored('fork_shopping').fromDinners).toEqual({ eggs: today });
});
