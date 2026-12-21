import { useLocalSearchParams, useRouter } from 'expo-router';
import { EntryEditScreen, backFrom } from '@/features/foods';
export { ErrorBoundary } from '@/features/errors';

/** /food/entry?id=<entry>&date=YYYY-MM-DD: change a diary entry's quantity or meal. */
export default function EntryEditRoute() {
  const router = useRouter();
  const { id, date } = useLocalSearchParams<{ id?: string; date?: string }>();
  return (
    <EntryEditScreen
      entryId={id ?? ''}
      date={date ?? ''}
      onBack={() => backFrom(router)}
      onDone={() => backFrom(router)}
    />
  );
}
