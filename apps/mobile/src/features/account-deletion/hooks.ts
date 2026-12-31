import { useCallback, useEffect, useRef, useState } from 'react';
import {
  accountDeletion,
  type AccountDeletion,
  type LocalDeletion,
  type SettledDeletion,
} from '@/lib/account/delete-account';

/**
 * Unfinished deletions on this phone (null while loading), and those confirmed and cleaned up in
 * the background in this app run, kept current as they change. Reads can finish out of order:
 * only the latest one started is shown, so an older read never replaces a newer result.
 */
export function useLocalDeletions(deletion: AccountDeletion = accountDeletion) {
  const [items, setItems] = useState<LocalDeletion[] | null>(null);
  const [settled, setSettled] = useState<SettledDeletion[]>([]);
  /** Counts reads started; a read is applied only if no later one has started since. */
  const latest = useRef(0);
  const mounted = useRef(true);

  const read = useCallback(async () => {
    const mine = ++latest.current;
    const next = await deletion.localDeletions();
    if (!mounted.current || mine !== latest.current) return;
    setItems(next);
    setSettled(deletion.settledDeletions());
  }, [deletion]);

  useEffect(() => {
    mounted.current = true;
    void read();
    const unsubscribe = deletion.subscribe(() => void read());
    return () => {
      mounted.current = false;
      unsubscribe();
    };
  }, [deletion, read]);

  return { items, settled, reload: read };
}
