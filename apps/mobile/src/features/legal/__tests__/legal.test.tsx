import {
  LEGAL_DOCUMENTS,
  LEGAL_DOCUMENT_IDS,
  findPlaceholders,
  type LegalDocumentId,
} from '@fito/shared';
import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import LegalDocumentRoute from '@/app/legal/[id]';
import { SignUpScreen } from '@/features/auth/screens/SignUpScreen';
import { BodyScanConsent } from '@/features/body-scan/components/BodyScanConsent';
import { ScanConsent } from '@/features/scan/components/ScanConsent';
import { session } from '@/lib/auth/session';
import { colors } from '@/theme';
import { renderScreen } from '@/test/render';
import { LegalDocumentList, LegalDocumentScreen, LegalLink } from '..';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

const mockParams: { id?: string } = {};
const mockRouter = {
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));

const opened = () =>
  (router.push as jest.Mock).mock.calls.map(
    ([href]) => (href as { params: { id: LegalDocumentId } }).params.id,
  );

beforeEach(() => {
  jest.clearAllMocks();
  delete mockParams.id;
});
afterEach(() => jest.restoreAllMocks());

describe('LegalDocumentScreen', () => {
  it('shows every section, with headings for screen readers', async () => {
    const doc = LEGAL_DOCUMENTS['privacy-policy'];
    const onBack = jest.fn();
    await renderScreen(<LegalDocumentScreen document={doc} onBack={onBack} />);
    expect(screen.getByRole('header', { name: doc.title })).toBeOnTheScreen();
    for (const section of doc.sections)
      expect(screen.getByRole('header', { name: section.heading })).toBeOnTheScreen();
    expect(screen.getByText(doc.summary)).toBeOnTheScreen();
    expect(screen.getByTestId('legal-version')).toHaveTextContent(`Version ${doc.version}`, {
      exact: false,
    });
  });

  it('says it is a draft and highlights every missing detail', async () => {
    const doc = LEGAL_DOCUMENTS.terms;
    await renderScreen(<LegalDocumentScreen document={doc} onBack={jest.fn()} />);
    expect(screen.getByTestId('legal-draft-banner')).toHaveTextContent('Draft for legal review', {
      exact: false,
    });
    for (const missing of findPlaceholders(doc)) {
      const marks = screen.getAllByText(`[[TO BE PROVIDED: ${missing}]]`);
      for (const mark of marks)
        expect(StyleSheet.flatten(mark.props.style)).toMatchObject({ color: colors.warning });
    }
  });

  it('goes back', async () => {
    const onBack = jest.fn();
    await renderScreen(<LegalDocumentScreen document={LEGAL_DOCUMENTS.terms} onBack={onBack} />);
    await userEvent.setup().press(screen.getByTestId('header-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('/legal/[id] route', () => {
  it.each(LEGAL_DOCUMENT_IDS)('opens %s by id', async (id) => {
    mockParams.id = id;
    await renderScreen(<LegalDocumentRoute />);
    expect(screen.getByRole('header', { name: LEGAL_DOCUMENTS[id].title })).toBeOnTheScreen();
  });

  it('shows "not found" for an unknown id, and goes back from it', async () => {
    mockParams.id = '../../secrets';
    await renderScreen(<LegalDocumentRoute />);
    expect(screen.getByText('Document not found')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByText('Go back'));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe('links to the documents', () => {
  it('a link opens its document', async () => {
    await renderScreen(<LegalLink document="account-deletion" />);
    await userEvent
      .setup()
      .press(screen.getByRole('link', { name: 'Account Deletion and Data Retention' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/legal/[id]',
      params: { id: 'account-deletion' },
    });
  });

  it('Profile → Privacy lists every document, each opening its own', async () => {
    const user = userEvent.setup();
    await renderScreen(<LegalDocumentList />);
    for (const id of LEGAL_DOCUMENT_IDS) await user.press(screen.getByTestId(`legal-row-${id}`));
    expect(opened()).toEqual([...LEGAL_DOCUMENT_IDS]);
  });
});

describe('sign-up', () => {
  it('links to the terms and privacy policy without ticking the acceptance box', async () => {
    const user = userEvent.setup();
    const register = jest.spyOn(session, 'register').mockResolvedValue(undefined);
    await renderScreen(<SignUpScreen />);

    await user.press(screen.getByRole('link', { name: 'Read the Terms & Conditions' }));
    await user.press(screen.getByRole('link', { name: 'Read the Privacy Policy' }));
    expect(opened()).toEqual(['terms', 'privacy-policy']);
    expect(screen.getByTestId('sign-up-terms')).not.toBeChecked();

    // Acceptance is still an explicit, separate choice.
    await user.type(screen.getByTestId('sign-up-email'), 'ada@example.com');
    await user.type(screen.getByTestId('sign-up-password'), 'correct horse battery');
    await user.press(screen.getByTestId('sign-up-submit'));
    expect(await screen.findByText('Accept the terms to create an account.')).toBeOnTheScreen();
    expect(register).not.toHaveBeenCalled();

    await user.press(screen.getByTestId('sign-up-terms'));
    await user.press(screen.getByTestId('sign-up-submit'));
    await waitFor(() =>
      expect(register).toHaveBeenCalledWith({
        email: 'ada@example.com',
        password: 'correct horse battery',
        acceptTerms: true,
      }),
    );
  });
});

describe('consent prompts', () => {
  it('the food scan prompt offers the full consent before allowing, without allowing', async () => {
    const user = userEvent.setup();
    const onAllow = jest.fn();
    await renderScreen(
      <ScanConsent onAllow={onAllow} onClose={jest.fn()} saving={false} error={null} />,
    );
    await user.press(screen.getByRole('link', { name: 'Read the full consent' }));
    expect(opened()).toEqual(['ai-food-scan-consent']);
    expect(onAllow).not.toHaveBeenCalled();
  });

  it('the body scan prompt offers the full consent before allowing, without allowing', async () => {
    const user = userEvent.setup();
    const onAllow = jest.fn();
    await renderScreen(
      <BodyScanConsent onAllow={onAllow} onClose={jest.fn()} saving={false} error={null} />,
    );
    await user.press(screen.getByRole('link', { name: 'Read the full consent' }));
    expect(opened()).toEqual(['ai-body-scan-consent']);
    expect(onAllow).not.toHaveBeenCalled();
  });
});
