import type { HealthResponse } from '@fito/shared';
import { describeServerStatus } from '../screens/ProfileScreen';

const health = (database: HealthResponse['database']): HealthResponse => ({
  status: 'ok',
  service: 'fito-api',
  version: '0.1.0',
  time: '2026-12-19T00:00:00.000Z',
  database,
});

describe('describeServerStatus', () => {
  it('shows Online only when the database is connected', () => {
    expect(describeServerStatus({ status: 'online', health: health('ok') })).toEqual({
      subtitle: 'Connected · API v0.1.0 · database connected',
      trailing: 'Online',
      tone: 'secondary',
    });
  });

  it.each([
    ['unavailable', 'database unavailable'],
    ['not_configured', 'database not configured'],
  ] as const)('marks a %s database as Limited, in words as well as colour', (database, text) => {
    const view = describeServerStatus({ status: 'online', health: health(database) });
    expect(view.trailing).toBe('Limited');
    expect(view.tone).toBe('warning');
    expect(view.subtitle).toContain(text);
  });

  it('passes through the offline message and shows a neutral checking state', () => {
    expect(
      describeServerStatus({ status: 'offline', message: 'Could not reach the FITO server.' }),
    ).toEqual({
      subtitle: 'Could not reach the FITO server.',
      trailing: 'Offline',
      tone: 'warning',
    });
    expect(describeServerStatus({ status: 'checking' }).trailing).toBe('…');
  });
});
