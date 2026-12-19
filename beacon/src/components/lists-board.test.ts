import { describe, expect, it } from 'vitest';
import { orderLists, type BoardList } from './lists-board';

const l = (id: string): BoardList => ({ id, name: id, source: 'ha' });

describe('Lists board order (fork)', () => {
  it('follows the saved order and puts new lists at the end', () => {
    const out = orderLists([l('packing'), l('shopping'), l('todo'), l('new')], ['shopping', 'todo', 'packing', 'gone']);
    expect(out.map((x) => x.id)).toEqual(['shopping', 'todo', 'packing', 'new']);
  });

  it('keeps the found order when nothing is saved', () => {
    expect(orderLists([l('b'), l('a')], []).map((x) => x.id)).toEqual(['b', 'a']);
  });
});
