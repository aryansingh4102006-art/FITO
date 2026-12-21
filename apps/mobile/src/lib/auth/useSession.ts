import { useSyncExternalStore } from 'react';
import { session, type SessionState } from './session';

/** The current session state; re-renders when it changes. */
export function useSession(): SessionState {
  return useSyncExternalStore(session.subscribe, session.getState, session.getState);
}
