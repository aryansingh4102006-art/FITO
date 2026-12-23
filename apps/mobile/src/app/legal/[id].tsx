import { LEGAL_DOCUMENTS, isLegalDocumentId } from '@fito/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FileQuestion } from 'lucide-react-native';
import { LegalDocumentScreen } from '@/features/legal';
import { Button, EmptyState, Screen } from '@/ui';
export { ErrorBoundary } from '@/features/errors';

/** /legal/<id>: open in every session state (signed out at sign-up, onboarding, in the app). */
export default function LegalDocumentRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!isLegalDocumentId(id))
    return (
      <Screen testID="legal-not-found">
        <EmptyState
          icon={FileQuestion}
          title="Document not found"
          message="This document does not exist."
          action={<Button label="Go back" variant="secondary" onPress={back} />}
        />
      </Screen>
    );
  return <LegalDocumentScreen document={LEGAL_DOCUMENTS[id]} onBack={back} />;
}
