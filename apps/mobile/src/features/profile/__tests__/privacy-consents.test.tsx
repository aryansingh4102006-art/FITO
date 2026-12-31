import type { MeResponse } from '@fito/shared';
import { act, fireEvent, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert, StyleSheet } from 'react-native';
import { meStore } from '@/lib/account/me';
import { ApiClientError } from '@/lib/api/client';
import { session, type AuthorizedRequest } from '@/lib/auth/session';
import { photoImages } from '@/lib/progress/photo-images';
import { renderScreen } from '@/test/render';
import { ProfileScreen } from '../screens/ProfileScreen';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/api/useApiHealth', () => ({
  useApiHealth: () => ({ state: { status: 'checking' }, recheck: jest.fn() }),
}));
jest.mock('@/lib/auth/useSession', () => ({
  useSession: () => ({
    status: 'signedIn',
    user: { id: 'a'.repeat(24), email: 'ada@example.com', emailVerified: true },
  }),
}));

type Field = 'aiFoodPhotos' | 'aiBodyPhotos' | 'storeBodyPhotos';
const CONSENT = { grantedAt: '2026-12-19T09:00:00.000Z', policyVersion: '2026-12' };

/**
 * A stand-in for the FITO API behind `session.authorized`: it keeps the consents, applies
 * PUT /me/consents the way the server does (only the fields sent), and answers GET /me.
 */
const server = {
  consents: {} as Partial<Record<Field, typeof CONSENT | null>>,
  requests: [] as AuthorizedRequest<unknown>[],
  failures: 0,
  gate: null as Promise<void> | null,
};

function meFromServer(): MeResponse {
  return {
    user: {
      id: 'a'.repeat(24),
      email: 'ada@example.com',
      emailVerified: true,
      onboardingCompleted: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    profile: null,
    fitness: null,
    diet: null,
    preferences: { units: 'metric' },
    consents: {
      healthData: CONSENT,
      aiFoodPhotos: server.consents.aiFoodPhotos ?? null,
      aiBodyPhotos: server.consents.aiBodyPhotos ?? null,
      storeBodyPhotos: server.consents.storeBodyPhotos ?? null,
    },
    targets: null,
  };
}

beforeEach(() => {
  jest.restoreAllMocks();
  server.consents = { aiFoodPhotos: null, aiBodyPhotos: null, storeBodyPhotos: null };
  server.requests = [];
  server.failures = 0;
  server.gate = null;
  jest.spyOn(session, 'authorized').mockImplementation(async (req) => {
    server.requests.push(req as AuthorizedRequest<unknown>);
    if (server.gate) await server.gate;
    if (server.failures > 0) {
      server.failures -= 1;
      throw new ApiClientError('NETWORK_ERROR', 'offline');
    }
    if (req.method === 'PUT' && req.path === '/api/v1/me/consents') {
      const body = req.body as Partial<Record<Field, boolean>>;
      for (const [field, granted] of Object.entries(body) as [Field, boolean][])
        server.consents[field] = granted
          ? (server.consents[field] ?? { ...CONSENT, grantedAt: '2026-12-21T10:00:00.000Z' })
          : null;
    }
    if (!req.schema) throw new Error(`unexpected request without a schema: ${req.path}`);
    return req.schema.parse(meFromServer());
  });
});

const consentPuts = () =>
  server.requests.filter((r) => r.path === '/api/v1/me/consents').map((r) => r.body);

async function open() {
  meStore.commit(meFromServer());
  await renderScreen(<ProfileScreen />);
}

const toggle = (id: string) => screen.getByTestId(`${id}-toggle`);
const status = (id: string) => screen.getByTestId(`${id}-status`);

/** The withdrawal warning of one permission card, and its parts. */
const dialog = (id: string) => ({
  root: () => screen.queryByTestId(`${id}-confirm`),
  title: () => screen.getByTestId(`${id}-confirm-title`),
  message: () => screen.getByTestId(`${id}-confirm-message`),
  cancel: () => screen.getByTestId(`${id}-confirm-cancel`),
  confirm: () => screen.getByTestId(`${id}-confirm-confirm`),
  // Hidden from screen readers on purpose: they dismiss with Cancel or Back.
  backdrop: () => screen.getByTestId(`${id}-confirm-backdrop`, { includeHiddenElements: true }),
});

/** Turns the permission on, then opens its withdrawal warning. */
async function openWarning(id: string, user: ReturnType<typeof userEvent.setup>) {
  await user.press(toggle(id));
  await waitFor(() => expect(toggle(id)).toBeChecked());
  await user.press(toggle(id));
  expect(dialog(id).root()).toBeTruthy();
}

describe('Profile → Privacy permissions', () => {
  it('shows the explanation first, then three separate switches with their own state', async () => {
    server.consents.aiFoodPhotos = CONSENT;
    await open();
    expect(screen.getByText('Your health data stays yours')).toBeTruthy();
    expect(toggle('ai-food-consent')).toBeChecked();
    expect(toggle('ai-body-consent')).not.toBeChecked();
    expect(toggle('photo-storage-consent')).not.toBeChecked();
    expect(status('ai-food-consent')).toHaveTextContent(/^On since/);
    expect(status('ai-body-consent')).toHaveTextContent('Off');
    expect(screen.getByTestId('ai-food-consent')).toHaveTextContent(/analysed, not stored/);
    expect(screen.getByTestId('ai-body-consent')).toHaveTextContent(/deletes unsaved body scan/);
    expect(screen.getByTestId('photo-storage-consent')).toHaveTextContent(/encrypted/);
    // No old-style consent buttons remain.
    expect(screen.queryByText('Withdraw consent')).toBeNull();
  });

  it('turns food analysis on and off, sending only its own field', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    await open();
    const user = userEvent.setup();
    await user.press(toggle('ai-food-consent'));
    await waitFor(() => expect(toggle('ai-food-consent')).toBeChecked());
    expect(status('ai-food-consent')).toHaveTextContent(/^On since/);
    expect(screen.getByTestId('ai-food-consent-success')).toHaveTextContent(/is on/);

    await user.press(toggle('ai-food-consent'));
    await waitFor(() => expect(toggle('ai-food-consent')).not.toBeChecked());
    // Withdrawing food consent deletes nothing, so there is nothing to confirm.
    expect(alert).not.toHaveBeenCalled();
    expect(consentPuts()).toEqual([{ aiFoodPhotos: true }, { aiFoodPhotos: false }]);
    expect(toggle('ai-body-consent')).not.toBeChecked();
  });

  it("warns in FITO's dialog before withdrawing body analysis; Cancel changes nothing", async () => {
    server.consents.aiFoodPhotos = CONSENT;
    const alert = jest.spyOn(Alert, 'alert');
    await open();
    const user = userEvent.setup();
    await openWarning('ai-body-consent', user);
    const d = dialog('ai-body-consent');
    expect(d.title()).toHaveTextContent('Turn off AI body analysis?');
    expect(d.message()).toHaveTextContent(/Unsaved body scan results are deleted/);
    expect(d.message()).toHaveTextContent(/Saved results in your history are kept/);

    await user.press(d.cancel());
    expect(d.root()).toBeNull();
    expect(toggle('ai-body-consent')).toBeChecked();
    expect(consentPuts()).toEqual([{ aiBodyPhotos: true }]);
    expect(alert).not.toHaveBeenCalled();
  });

  it('withdraws body analysis on Confirm, through the existing consent API only', async () => {
    server.consents.aiFoodPhotos = CONSENT;
    await open();
    const user = userEvent.setup();
    await openWarning('ai-body-consent', user);
    await user.press(dialog('ai-body-consent').confirm());
    expect(dialog('ai-body-consent').root()).toBeNull();
    await waitFor(() => expect(toggle('ai-body-consent')).not.toBeChecked());
    expect(screen.getByTestId('ai-body-consent-success')).toHaveTextContent(/Unsaved results/);
    expect(consentPuts()).toEqual([{ aiBodyPhotos: true }, { aiBodyPhotos: false }]);
    // Food consent was never part of either request and is still on.
    expect(toggle('ai-food-consent')).toBeChecked();
  });

  it('warns before photo storage is withdrawn, and deletes only after Confirm', async () => {
    await open();
    const user = userEvent.setup();
    await openWarning('photo-storage-consent', user);
    const d = dialog('photo-storage-consent');
    expect(d.title()).toHaveTextContent('Delete all photos?');
    expect(d.message()).toHaveTextContent(/permanently deleted/);

    const clear = jest.spyOn(photoImages, 'clear');
    await user.press(d.confirm());
    await waitFor(() => expect(toggle('photo-storage-consent')).not.toBeChecked());
    expect(clear).toHaveBeenCalled();
    expect(consentPuts()).toEqual([{ storeBodyPhotos: true }, { storeBodyPhotos: false }]);
    expect(toggle('ai-food-consent')).not.toBeChecked();
    expect(toggle('ai-body-consent')).not.toBeChecked();
  });

  it('cancels on the Android Back button and on a tap outside the card', async () => {
    await open();
    const user = userEvent.setup();
    const clear = jest.spyOn(photoImages, 'clear');
    await openWarning('photo-storage-consent', user);
    await act(async () => {
      fireEvent(screen.getByTestId('photo-storage-consent-confirm'), 'requestClose');
    });
    expect(dialog('photo-storage-consent').root()).toBeNull();

    await user.press(toggle('photo-storage-consent'));
    await user.press(dialog('photo-storage-consent').backdrop());
    expect(dialog('photo-storage-consent').root()).toBeNull();

    expect(toggle('photo-storage-consent')).toBeChecked();
    expect(clear).not.toHaveBeenCalled();
    expect(consentPuts()).toEqual([{ storeBodyPhotos: true }]);
  });

  it('keeps error and retry for a confirmed withdrawal that fails', async () => {
    await open();
    const user = userEvent.setup();
    await openWarning('ai-body-consent', user);
    server.failures = 1;
    await user.press(dialog('ai-body-consent').confirm());
    expect(await screen.findByTestId('ai-body-consent-error')).toBeTruthy();
    expect(toggle('ai-body-consent')).toBeChecked();

    // Retrying a withdrawal warns again before sending.
    await user.press(screen.getByTestId('ai-body-consent-retry'));
    await user.press(dialog('ai-body-consent').confirm());
    await waitFor(() => expect(toggle('ai-body-consent')).not.toBeChecked());
    expect(consentPuts()).toEqual([
      { aiBodyPhotos: true },
      { aiBodyPhotos: false },
      { aiBodyPhotos: false },
    ]);
  });

  it('gives the warning a heading and two labelled buttons for screen readers', async () => {
    await open();
    const user = userEvent.setup();
    await openWarning('ai-body-consent', user);
    const d = dialog('ai-body-consent');
    expect(d.title().props.accessibilityRole).toBe('header');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    const confirm = screen.getByRole('button', { name: 'Turn off' });
    expect(confirm.props.accessibilityHint).toMatch(/cannot be undone/);
    for (const button of [d.cancel(), d.confirm()]) {
      const style = StyleSheet.flatten(
        typeof button.props.style === 'function'
          ? button.props.style({ pressed: false })
          : button.props.style,
      ) as { minHeight: number };
      expect(style.minHeight).toBeGreaterThanOrEqual(48);
    }
  });

  it('keeps the server value when a request fails, and retries the same change', async () => {
    await open();
    server.failures = 1;
    const user = userEvent.setup();
    await user.press(toggle('ai-food-consent'));
    expect(await screen.findByTestId('ai-food-consent-error')).toBeTruthy();
    // Nothing was granted: the switch still shows the server's "off".
    expect(toggle('ai-food-consent')).not.toBeChecked();
    expect(server.consents.aiFoodPhotos).toBeNull();

    await user.press(screen.getByTestId('ai-food-consent-retry'));
    await waitFor(() => expect(toggle('ai-food-consent')).toBeChecked());
    expect(screen.queryByTestId('ai-food-consent-error')).toBeNull();
    expect(consentPuts()).toEqual([{ aiFoodPhotos: true }, { aiFoodPhotos: true }]);
  });

  it('ignores repeated taps while a change is being saved', async () => {
    await open();
    let release = () => undefined as void;
    server.gate = new Promise<void>((resolve) => (release = resolve));
    const user = userEvent.setup();
    await user.press(toggle('ai-food-consent'));
    expect(toggle('ai-food-consent')).toBeBusy();
    expect(toggle('ai-food-consent')).toBeDisabled();
    expect(status('ai-food-consent')).toHaveTextContent('Saving…');
    await user.press(toggle('ai-food-consent'));
    await user.press(toggle('ai-food-consent'));
    await act(async () => {
      server.gate = null;
      release();
    });
    await waitFor(() => expect(toggle('ai-food-consent')).toBeChecked());
    expect(consentPuts()).toEqual([{ aiFoodPhotos: true }]);
  });

  it('shows what the server has after the app is closed and opened again', async () => {
    await open();
    const user = userEvent.setup();
    await user.press(toggle('ai-body-consent'));
    await waitFor(() => expect(toggle('ai-body-consent')).toBeChecked());
    await screen.unmount();

    // A fresh start: the phone's copy is stale until /me is loaded from the server.
    meStore.commit({ ...meFromServer(), consents: { healthData: CONSENT } });
    await act(async () => meStore.load());
    await renderScreen(<ProfileScreen />);
    expect(toggle('ai-body-consent')).toBeChecked();
    expect(toggle('ai-food-consent')).not.toBeChecked();
    expect(toggle('photo-storage-consent')).not.toBeChecked();
  });

  it('is usable with a screen reader and has a comfortable touch target', async () => {
    server.consents.storeBodyPhotos = CONSENT;
    await open();
    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(3);
    const storage = within(screen.getByTestId('photo-storage-consent')).getByRole('switch', {
      name: 'Progress photo storage',
    });
    expect(storage).toBeChecked();
    expect(storage.props.accessibilityHint).toMatch(/withdraw/);
    const style = StyleSheet.flatten(storage.props.style) as {
      minHeight: number;
      minWidth: number;
    };
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
    expect(style.minWidth).toBeGreaterThanOrEqual(48);
  });
});

describe('Profile → Privacy documents', () => {
  it('lets each permission be read in full before it is switched on, without changing it', async () => {
    await open();
    const user = userEvent.setup();
    for (const [card, document] of [
      ['ai-food-consent', 'ai-food-scan-consent'],
      ['ai-body-consent', 'ai-body-scan-consent'],
      ['photo-storage-consent', 'progress-photo-consent'],
    ] as const) {
      await user.press(screen.getByTestId(`${card}-details`));
      expect(router.push).toHaveBeenLastCalledWith({
        pathname: '/legal/[id]',
        params: { id: document },
      });
      expect(toggle(card)).not.toBeChecked();
    }
    expect(consentPuts()).toEqual([]);
  });

  it('lists the policies under Privacy', async () => {
    await open();
    const list = screen.getByTestId('legal-documents');
    for (const title of [
      'Privacy Policy',
      'Terms & Conditions',
      'AI Food Scan Consent',
      'AI Body Scan Consent',
      'Progress Photo Storage Consent',
      'Account Deletion and Data Retention',
    ])
      expect(within(list).getByText(title)).toBeOnTheScreen();
  });
});
