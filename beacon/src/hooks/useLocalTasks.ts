import { useState, useCallback, useEffect } from 'react';
import { loadData, loadDataSync, saveData } from '../api/beacon-store';
import { useSaveEdits } from './useSaveEdits';

/**
 * Built-in local task/todo list synced via beacon-store.
 * Server is source of truth in add-on mode; localStorage is offline cache.
 */

export interface LocalTask {
  id: string;
  summary: string;
  status: 'needs_action' | 'completed';
  listId: string;
  createdAt: string;
  completedAt?: string;
}

export interface LocalTaskList {
  id: string;
  name: string;
}

const STORAGE_KEY = 'beacon-local-tasks';
const LISTS_KEY = 'beacon-local-task-lists';
/** Fork: how often an open screen looks for changes made elsewhere. */
const REFRESH_MS = 30_000;

/** Fork: one edit at a time, across every part of the screen that shows a list. */
let saving: Promise<unknown> = Promise.resolve();

/** Fork: keeps what's there when nothing changed, so the screen isn't drawn again. */
const unlessSame = <T,>(next: T) => (prev: T): T => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next);

// Default built-in lists
const DEFAULT_LISTS: LocalTaskList[] = [
  { id: 'beacon-todo', name: 'To-Do' },
  { id: 'beacon-shopping', name: 'Shopping List' },
];

export function useLocalTasks() {
  // Initialize with localStorage data immediately
  const [lists, setLists] = useState<LocalTaskList[]>(() =>
    loadDataSync<LocalTaskList[]>(LISTS_KEY, DEFAULT_LISTS)
  );
  const [tasks, setTasks] = useState<LocalTask[]>(() =>
    loadDataSync<LocalTask[]>(STORAGE_KEY, [])
  );

  // Fork: persist edits, never just opening.
  const listsLoaded = useSaveEdits(LISTS_KEY, lists);

  /**
   * Fork: shows the edit at once, and saves it onto the stored copy rather than
   * this screen's. Another phone or Claude may have changed the list since.
   */
  const editTasks = useCallback((change: (tasks: LocalTask[]) => LocalTask[]) => {
    setTasks(change);
    saving = saving.then(async () => {
      await saveData(STORAGE_KEY, change(await loadData<LocalTask[]>(STORAGE_KEY, [])), { awaitServer: true });
    }).catch(() => { /* saving is best-effort */ });
  }, []);

  /** Re-fetch tasks and lists from server. */
  const refresh = useCallback(async () => {
    // Fork: wait for edits being saved, and read again if one was made meanwhile.
    for (let edits: unknown = null; edits !== saving;) {
      edits = saving;
      await saving;
      const [serverLists, serverTasks] = await Promise.all([
        loadData<LocalTaskList[]>(LISTS_KEY, DEFAULT_LISTS),
        loadData<LocalTask[]>(STORAGE_KEY, []),
      ]);
      if (edits !== saving) continue;
      listsLoaded(serverLists);
      setLists(unlessSame(serverLists));
      setTasks(unlessSame(serverTasks));
    }
  }, [listsLoaded]);

  // Fetch from server on mount
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Re-fetch when the app becomes visible (mirror ha-entity-store pattern)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refresh]);

  // Fork: the kitchen screen is never hidden, so it looks now and then too.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      void refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const getTasksForList = useCallback((listId: string) => {
    return tasks.filter(t => t.listId === listId);
  }, [tasks]);

  const addTask = useCallback((listId: string, summary: string) => {
    const task: LocalTask = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      summary,
      status: 'needs_action',
      listId,
      createdAt: new Date().toISOString(),
    };
    editTasks(prev => [...prev, task]);
    return task;
  }, [editTasks]);

  const toggleTask = useCallback((taskId: string) => {
    // What the tap meant on this screen, so a tick elsewhere isn't undone by it.
    const done = tasks.find(t => t.id === taskId)?.status === 'needs_action';
    const completedAt = done ? new Date().toISOString() : undefined;
    editTasks(prev => prev.map(t =>
      t.id === taskId ? { ...t, status: done ? 'completed' : 'needs_action', completedAt } : t
    ));
  }, [editTasks, tasks]);

  const removeTask = useCallback((taskId: string) => {
    editTasks(prev => prev.filter(t => t.id !== taskId));
  }, [editTasks]);

  const addList = useCallback((name: string) => {
    const list: LocalTaskList = {
      id: `beacon-${Date.now()}`,
      name,
    };
    setLists(prev => [...prev, list]);
    return list;
  }, []);

  const removeList = useCallback((listId: string) => {
    setLists(prev => prev.filter(l => l.id !== listId));
    editTasks(prev => prev.filter(t => t.listId !== listId));
  }, [editTasks]);

  return {
    lists,
    tasks,
    getTasksForList,
    addTask,
    toggleTask,
    removeTask,
    addList,
    removeList,
    refresh,
  };
}
