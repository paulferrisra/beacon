import { useCallback, useEffect, useRef } from 'react';
import { saveData } from '../api/beacon-store';

/**
 * Fork: save a shared list when someone here changes it, and only then.
 * Saving whatever is in memory on opening let a new phone, which starts empty,
 * wipe the shared copy before it had read it. Call the returned function with
 * each copy read from the server, just before putting it in state.
 */
export function useSaveEdits<T>(key: string, value: T): (fromServer: T) => void {
  const saved = useRef<{ value: T; loaded: boolean }>({ value, loaded: false });
  useEffect(() => {
    if (!saved.current.loaded || saved.current.value === value) return;
    saved.current.value = value;
    void saveData(key, value);
  }, [key, value]);
  return useCallback((fromServer: T) => { saved.current = { value: fromServer, loaded: true }; }, []);
}
