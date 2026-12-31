import { router, type ErrorBoundaryProps } from 'expo-router';
import { ErrorFallback } from './ErrorFallback';

/**
 * Expo Router error boundary. Every route file re-exports it as `ErrorBoundary`
 * (`export { ErrorBoundary } from '@/features/errors'`), so a screen that throws while rendering
 * shows this fallback in its own place. The tab bar and the rest of the app keep working. The root
 * layout exports it too, as the last resort for an error in a layout.
 *
 * It catches render and lifecycle errors only. Errors in event handlers and promises are handled
 * where they happen (each screen's own error and retry states).
 */
export function RouteErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <ErrorFallback
      error={error}
      onRetry={retry}
      onHome={async () => {
        // Leave the broken route first, then clear the error so whatever is mounted re-renders.
        router.replace('/');
        await retry();
      }}
    />
  );
}
