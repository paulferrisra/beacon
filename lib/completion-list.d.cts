export interface CompletionRow { chore_id: string; member_id: string; completed_at: string }
export interface CompletionChange<T extends CompletionRow = CompletionRow> { op: 'add' | 'remove'; entry: T }
export function applyCompletionChanges<T extends CompletionRow>(list: readonly T[], changes: ReadonlyArray<CompletionChange<T>>): T[];
