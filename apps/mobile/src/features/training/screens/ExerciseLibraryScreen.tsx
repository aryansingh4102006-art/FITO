import { EXERCISES } from '@fito/shared';
import { Screen } from '@/ui';
import { ExerciseBrowser } from '../components/ExerciseBrowser';
import { StackHeader } from '../components/StackHeader';

/** The exercise library. Bundled with the app, so it works offline and without an account. */
export function ExerciseLibraryScreen({
  onBack,
  onOpenExercise,
}: {
  onBack: () => void;
  onOpenExercise: (exerciseId: string) => void;
}) {
  return (
    <Screen testID="exercise-library">
      <StackHeader
        eyebrow={`${EXERCISES.length} exercises`}
        title="Exercise library"
        onBack={onBack}
      />
      <ExerciseBrowser onSelect={(e) => onOpenExercise(e.id)} />
    </Screen>
  );
}
