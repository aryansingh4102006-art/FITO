import { ApiClientError } from '@/lib/api/client';

export interface FormFailure<Field extends string> {
  /** Message for the whole form (shown in a banner). */
  message: string;
  /** Messages for specific fields, from the server's validation details. */
  fields: Partial<Record<Field, string>>;
}

/**
 * Turns any failure from an auth request into what the form should show. Server validation
 * details (paths like "body.email") are mapped onto the form's own field names.
 */
export function describeAuthFailure<Field extends string>(
  error: unknown,
  fieldNames: readonly Field[],
): FormFailure<Field> {
  if (!(error instanceof ApiClientError)) {
    return { message: 'Something went wrong. Try again.', fields: {} };
  }

  const fields: Partial<Record<Field, string>> = {};
  for (const detail of error.details ?? []) {
    const { path, message } = (detail ?? {}) as { path?: unknown; message?: unknown };
    if (typeof path !== 'string' || typeof message !== 'string') continue;
    const name = path.replace(/^body\./, '').split('.')[0] as Field;
    if (fieldNames.includes(name) && !fields[name]) fields[name] = message;
  }

  switch (error.code) {
    case 'NETWORK_ERROR':
    case 'TIMEOUT':
    case 'NOT_CONFIGURED':
      return { message: `${error.message} Check your connection and try again.`, fields };
    case 'RATE_LIMITED':
      return { message: error.message, fields };
    case 'SERVICE_UNAVAILABLE':
      return { message: error.message, fields };
    case 'INTERNAL_ERROR':
    case 'INVALID_RESPONSE':
      return { message: 'FITO could not complete that. Try again in a moment.', fields };
    default:
      // Auth messages from the server are written for users (e.g. "Email or password is incorrect.").
      return {
        message: Object.keys(fields).length > 0 ? 'Check the highlighted fields.' : error.message,
        fields,
      };
  }
}
