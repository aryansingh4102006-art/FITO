/**
 * The signed-in user's profile and targets (GET/PATCH /me), shared by onboarding and Home.
 * Cleared whenever the session leaves `signedIn`, so one account's data never shows for another.
 */
import { meResponseSchema, type MeResponse, type UpdateMeRequest } from '@fito/shared';
import { useSyncExternalStore } from 'react';
import { describeError } from '../api/errors';
import { session, type AuthorizedRequest, type SessionState } from '../auth/session';

export type MeState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; me: MeResponse }
  | { status: 'error'; message: string };

export interface MeStoreDeps {
  authorized: <T>(req: AuthorizedRequest<T>) => Promise<T>;
  getSession: () => SessionState;
  subscribeSession: (listener: () => void) => () => void;
  /** Called with the user from each response, to keep the session's copy current. */
  onUser: (user: MeResponse['user']) => void;
}

export function createMeStore(deps: MeStoreDeps) {
  let state: MeState = { status: 'idle' };
  let ownerId: string | null = null;
  let generation = 0;
  const listeners = new Set<() => void>();

  const setState = (next: MeState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  const currentUserId = () => {
    const s = deps.getSession();
    return s.status === 'signedIn' ? s.user.id : null;
  };

  deps.subscribeSession(() => {
    const userId = currentUserId();
    if (userId !== ownerId) {
      ownerId = userId;
      generation += 1; // drop responses for the previous account
      if (state.status !== 'idle') setState({ status: 'idle' });
    }
  });

  function adopt(me: MeResponse, startedAt: number): MeResponse {
    if (startedAt === generation) {
      ownerId = me.user.id;
      setState({ status: 'ready', me });
      deps.onUser(me.user);
    }
    return me;
  }

  return {
    getState: (): MeState => state,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Loads /me. Keeps showing the last value while refreshing. */
    async load(): Promise<void> {
      const startedAt = generation;
      if (state.status !== 'ready') setState({ status: 'loading' });
      try {
        const me = await deps.authorized({
          method: 'GET',
          path: '/api/v1/me',
          schema: meResponseSchema,
        });
        adopt(me, startedAt);
      } catch (error) {
        if (startedAt === generation && state.status !== 'ready') {
          setState({ status: 'error', message: describeError(error) });
        }
      }
    },

    /** Saves sections of the profile. Throws ApiClientError on failure; the state is unchanged. */
    async update(
      patch: UpdateMeRequest,
      options: { syncUser?: boolean } = {},
    ): Promise<MeResponse> {
      const startedAt = generation;
      const me = await deps.authorized({
        method: 'PATCH',
        path: '/api/v1/me',
        body: patch,
        schema: meResponseSchema,
      });
      if (options.syncUser === false) {
        // The caller shows a result first and adopts later (onboarding's plan reveal).
        if (startedAt === generation) {
          ownerId = me.user.id;
          setState({ status: 'ready', me });
        }
        return me;
      }
      return adopt(me, startedAt);
    },

    /** Applies a response obtained earlier with `syncUser: false`. */
    commit(me: MeResponse): void {
      adopt(me, generation);
    },
  };
}

export type MeStore = ReturnType<typeof createMeStore>;

export const meStore: MeStore = createMeStore({
  authorized: (req) => session.authorized(req),
  getSession: session.getState,
  subscribeSession: session.subscribe,
  onUser: (user) => session.setUser(user),
});

export function useMe(): MeState {
  return useSyncExternalStore(meStore.subscribe, meStore.getState, meStore.getState);
}
