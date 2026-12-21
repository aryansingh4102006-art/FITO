import { planSplitSchema } from '@fito/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PlanEditorScreen } from '@/features/training';
export { ErrorBoundary } from '@/features/errors';

/** /training/plan/new?split=ppl starts from a template; /training/plan/<id> edits a plan. */
export default function PlanEditorRoute() {
  const router = useRouter();
  const { id, split } = useLocalSearchParams<{ id: string; split?: string }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/train'));
  const parsed = planSplitSchema.safeParse(split);
  return (
    <PlanEditorScreen
      planId={id === 'new' ? null : (id ?? null)}
      split={parsed.success ? parsed.data : 'custom'}
      onBack={back}
      onSaved={back}
      onDeleted={back}
    />
  );
}
