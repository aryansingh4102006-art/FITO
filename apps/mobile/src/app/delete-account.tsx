import { useRouter } from 'expo-router';
import { DeleteAccountScreen } from '@/features/account-deletion';
export { ErrorBoundary } from '@/features/errors';

export default function DeleteAccountRoute() {
  const router = useRouter();
  return (
    <DeleteAccountScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
      onOpenPolicy={() =>
        router.push({ pathname: '/legal/[id]', params: { id: 'account-deletion' } })
      }
    />
  );
}
