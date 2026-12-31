import { Link, Stack } from 'expo-router';
import { Compass } from 'lucide-react-native';
import { EmptyState, Screen, Text } from '@/ui';
export { ErrorBoundary } from '@/features/errors';

export default function NotFound() {
  return (
    <Screen scroll={false}>
      <Stack.Screen options={{ title: 'Not found' }} />
      <EmptyState
        icon={Compass}
        title="This screen doesn't exist"
        message="The link you followed may be broken or out of date."
        action={
          <Link href="/" accessibilityRole="link">
            <Text variant="label.md" color="primary">
              Back to Home
            </Text>
          </Link>
        }
      />
    </Screen>
  );
}
