import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { AccountDeletion } from '@/lib/account/delete-account';
import { ApiClientError } from '@/lib/api/client';
import { session } from '@/lib/auth/session';
import { renderScreen } from '@/test/render';
import { describeAuthFailure } from '../errors';
import {
  PENDING_DELETION_NOTE,
  SessionUnavailableScreen,
} from '../screens/SessionUnavailableScreen';
import { SignInScreen } from '../screens/SignInScreen';
import { SignUpScreen } from '../screens/SignUpScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) },
}));

const PASSWORD = 'correct horse battery';

afterEach(() => jest.restoreAllMocks());

describe('describeAuthFailure', () => {
  it('maps server validation details onto form fields', () => {
    const error = new ApiClientError(
      'VALIDATION_ERROR',
      'The request body is invalid.',
      400,
      'r',
      undefined,
      [
        { path: 'body.email', message: 'Enter a valid email address.' },
        { path: 'body.unknown', message: 'ignored' },
      ],
    );
    expect(describeAuthFailure(error, ['email', 'password'] as const)).toEqual({
      message: 'Check the highlighted fields.',
      fields: { email: 'Enter a valid email address.' },
    });
  });

  it('explains connectivity problems and hides internal failures', () => {
    expect(
      describeAuthFailure(
        new ApiClientError('NETWORK_ERROR', 'Could not reach the FITO server.'),
        [],
      ).message,
    ).toBe('Could not reach the FITO server. Check your connection and try again.');
    expect(
      describeAuthFailure(new ApiClientError('INTERNAL_ERROR', 'stack trace here', 500), [])
        .message,
    ).toBe('FITO could not complete that. Try again in a moment.');
    expect(describeAuthFailure(new Error('boom'), []).message).toBe(
      'Something went wrong. Try again.',
    );
  });

  it('passes through user-facing server messages (wrong password, rate limit)', () => {
    const wrong = new ApiClientError('UNAUTHENTICATED', 'Email or password is incorrect.', 401);
    expect(describeAuthFailure(wrong, []).message).toBe('Email or password is incorrect.');
    const limited = new ApiClientError(
      'RATE_LIMITED',
      'Too many attempts. Try again in 15 minutes.',
      429,
    );
    expect(describeAuthFailure(limited, []).message).toBe(
      'Too many attempts. Try again in 15 minutes.',
    );
  });
});

describe('SignInScreen', () => {
  it('validates the form before calling the server', async () => {
    const signIn = jest.spyOn(session, 'signIn');
    const user = userEvent.setup();
    await renderScreen(<SignInScreen />);
    await user.type(screen.getByTestId('sign-in-email'), 'not-an-email');
    await user.press(screen.getByTestId('sign-in-submit'));
    expect(await screen.findByText('Enter a valid email address.')).toBeOnTheScreen();
    expect(screen.getByText('Enter your password.')).toBeOnTheScreen();
    expect(signIn).not.toHaveBeenCalled();
  });

  it('signs in with a normalised email', async () => {
    const signIn = jest.spyOn(session, 'signIn').mockResolvedValue();
    const user = userEvent.setup();
    await renderScreen(<SignInScreen />);
    await user.type(screen.getByTestId('sign-in-email'), '  Ada@Example.com ');
    await user.type(screen.getByTestId('sign-in-password'), PASSWORD);
    await user.press(screen.getByTestId('sign-in-submit'));
    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith({ email: 'ada@example.com', password: PASSWORD }),
    );
  });

  it('shows the server error when the credentials are wrong', async () => {
    jest
      .spyOn(session, 'signIn')
      .mockRejectedValue(
        new ApiClientError('UNAUTHENTICATED', 'Email or password is incorrect.', 401),
      );
    const user = userEvent.setup();
    await renderScreen(<SignInScreen />);
    await user.type(screen.getByTestId('sign-in-email'), 'ada@example.com');
    await user.type(screen.getByTestId('sign-in-password'), 'wrong password');
    await user.press(screen.getByTestId('sign-in-submit'));
    expect(await screen.findByText('Email or password is incorrect.')).toBeOnTheScreen();
  });

  it('shows why the previous session ended', async () => {
    await renderScreen(<SignInScreen notice="Your session has ended. Sign in again." />);
    expect(screen.getByText('Your session has ended. Sign in again.')).toBeOnTheScreen();
  });
});

describe('SignUpScreen', () => {
  it('requires a strong enough password and explicit terms acceptance', async () => {
    const register = jest.spyOn(session, 'register');
    const user = userEvent.setup();
    await renderScreen(<SignUpScreen />);
    await user.type(screen.getByTestId('sign-up-email'), 'ada@example.com');
    await user.type(screen.getByTestId('sign-up-password'), 'short');
    await user.press(screen.getByTestId('sign-up-submit'));
    expect(await screen.findByText('Use at least 10 characters.')).toBeOnTheScreen();
    expect(screen.getByText('Accept the terms to create an account.')).toBeOnTheScreen();
    expect(register).not.toHaveBeenCalled();
  });

  it('registers once the form is valid', async () => {
    const register = jest.spyOn(session, 'register').mockResolvedValue();
    const user = userEvent.setup();
    await renderScreen(<SignUpScreen />);
    await user.type(screen.getByTestId('sign-up-email'), 'ada@example.com');
    await user.type(screen.getByTestId('sign-up-password'), PASSWORD);
    await user.press(screen.getByTestId('sign-up-terms'));
    expect(screen.getByTestId('sign-up-terms')).toBeChecked();
    await user.press(screen.getByTestId('sign-up-submit'));
    await waitFor(() =>
      expect(register).toHaveBeenCalledWith({
        email: 'ada@example.com',
        password: PASSWORD,
        acceptTerms: true,
      }),
    );
  });

  it('shows the server message when the email is already registered', async () => {
    jest
      .spyOn(session, 'register')
      .mockRejectedValue(
        new ApiClientError('CONFLICT', 'An account with this email already exists.', 409),
      );
    const user = userEvent.setup();
    await renderScreen(<SignUpScreen />);
    await user.type(screen.getByTestId('sign-up-email'), 'ada@example.com');
    await user.type(screen.getByTestId('sign-up-password'), PASSWORD);
    await user.press(screen.getByTestId('sign-up-terms'));
    await user.press(screen.getByTestId('sign-up-submit'));
    expect(await screen.findByText('An account with this email already exists.')).toBeOnTheScreen();
  });
});

describe('WelcomeScreen and SessionUnavailableScreen', () => {
  it('offers the development preview only in development builds', async () => {
    const enterPreview = jest.spyOn(session, 'enterPreview').mockImplementation(() => undefined);
    const user = userEvent.setup();
    await renderScreen(<WelcomeScreen />);
    // Jest runs with __DEV__ = true.
    await user.press(screen.getByTestId('welcome-preview'));
    expect(enterPreview).toHaveBeenCalled();
  });

  it('retries the session from the unavailable screen', async () => {
    const bootstrap = jest.spyOn(session, 'bootstrap').mockResolvedValue();
    const user = userEvent.setup();
    await renderScreen(<SessionUnavailableScreen deletion={records(async () => false)} />);
    await user.press(screen.getByTestId('session-retry'));
    expect(bootstrap).toHaveBeenCalled();
  });
});

/** A deletion module that only answers whether this phone holds an unfinished request. */
const records = (hasLocalDeletions: () => Promise<boolean>) =>
  ({ hasLocalDeletions: jest.fn(hasLocalDeletions) }) as unknown as AccountDeletion;
const SAFE = /Your account is safe/;

describe('SessionUnavailableScreen and deletions requested on this phone', () => {
  it('says the account is safe when no deletion was requested on this phone', async () => {
    await renderScreen(<SessionUnavailableScreen deletion={records(async () => false)} />);
    expect(await screen.findByText(SAFE)).toBeOnTheScreen();
    expect(screen.queryByText(new RegExp(PENDING_DELETION_NOTE))).toBeNull();
  });

  it('with an unconfirmed deletion, says so instead, and never that the account is safe', async () => {
    await renderScreen(<SessionUnavailableScreen deletion={records(async () => true)} />);
    expect(await screen.findByText(new RegExp(PENDING_DELETION_NOTE))).toBeOnTheScreen();
    expect(screen.queryByText(SAFE)).toBeNull();
    // Neutral: it does not claim the deletion happened either.
    expect(screen.queryByText(/has been deleted|was deleted/)).toBeNull();
    expect(screen.getByTestId('session-retry')).toBeOnTheScreen();
  });

  it('promises nothing when the records cannot be read, or before they have been', async () => {
    let fail!: (error: unknown) => void;
    const pending = new Promise<boolean>((_, reject) => {
      fail = reject;
    });
    await renderScreen(<SessionUnavailableScreen deletion={records(() => pending)} />);
    expect(screen.getByText(/Check your connection, then try again\.$/)).toBeOnTheScreen();
    expect(screen.queryByText(SAFE)).toBeNull();

    await act(async () => {
      fail(new Error('unreadable'));
      await pending.catch(() => undefined);
    });
    expect(screen.getByText(/Check your connection, then try again\.$/)).toBeOnTheScreen();
    expect(screen.queryByText(SAFE)).toBeNull();
    expect(screen.queryByText(new RegExp(PENDING_DELETION_NOTE))).toBeNull();
  });
});
