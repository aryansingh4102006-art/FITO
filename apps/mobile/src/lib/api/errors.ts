import { ApiClientError } from './client';

/** A message for any failed request that is safe and useful to show the user. */
export function describeError(error: unknown): string {
  if (!(error instanceof ApiClientError)) return 'Something went wrong. Try again.';
  if (error.isConnectivity) return `${error.message} Check your connection and try again.`;
  switch (error.code) {
    case 'INTERNAL_ERROR':
    case 'INVALID_RESPONSE':
      return 'FITO could not complete that. Try again in a moment.';
    default:
      // Server messages for expected errors are written for users.
      return error.message;
  }
}
