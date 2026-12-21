import type { HealthResponse } from '@fito/shared';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, getHealth } from './client';

export type ApiHealthState =
  | { status: 'checking' }
  | { status: 'online'; health: HealthResponse }
  | { status: 'offline'; message: string };

/** Live connectivity check against GET /api/v1/health. */
export function useApiHealth(): { state: ApiHealthState; recheck: () => void } {
  const [state, setState] = useState<ApiHealthState>({ status: 'checking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((health) => {
        if (!cancelled) setState({ status: 'online', health });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof ApiClientError ? error.message : 'Could not reach the FITO server.';
        setState({ status: 'offline', message });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const recheck = useCallback(() => {
    setState({ status: 'checking' });
    setAttempt((n) => n + 1);
  }, []);
  return { state, recheck };
}
