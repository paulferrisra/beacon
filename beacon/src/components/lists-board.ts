/** Fork: one list on the Lists board. */
export interface BoardList {
  id: string;
  name: string;
  source: 'ha' | 'local';
}

/**
 * Lists in the saved order. Lists not in it yet (a new Keep list, say) go at
 * the end in the order they were found; ids for lists that are gone are ignored.
 */
export function orderLists(lists: BoardList[], order: string[]): BoardList[] {
  const rank = new Map(order.map((id, i) => [id, i]));
  return lists
    .map((list, found) => ({ list, found, at: rank.get(list.id) }))
    .sort((a, b) => {
      if (a.at !== undefined && b.at !== undefined) return a.at - b.at;
      if (a.at !== undefined) return -1;
      if (b.at !== undefined) return 1;
      return a.found - b.found;
    })
    .map((x) => x.list);
}
