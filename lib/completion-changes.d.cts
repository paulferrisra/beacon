import type { CompletionChange } from './completion-list.cjs';

export const CHANGES_PATH: string;
export function inTurn<T>(work: () => Promise<T>): Promise<T>;
export function saveCompletionChanges(dataDir: string, changes: CompletionChange[]): Promise<void>;
export function handleCompletionChanges(req: unknown, res: unknown, deps: { dataDir: string; collectBody: (req: never) => Promise<Buffer | null> }): Promise<void>;
