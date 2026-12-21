import { Dumbbell } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { space } from '@/theme';
import { EmptyState, Screen, Text } from '@/ui';
import { StackHeader } from '@/features/training/components/StackHeader';
import { QueryBlock } from '../components/QueryBlock';
import { StrengthRow } from '../components/TrainingCards';
import { useBodyUnits } from '../format';
import { useStrengthProgress } from '../hooks';

/** Every exercise you have logged; open one for its full chart and history. */
export function StrengthScreen({
  onBack,
  onOpenExercise,
}: {
  onBack: () => void;
  onOpenExercise: (exerciseId: string) => void;
}) {
  const units = useBodyUnits();
  const query = useStrengthProgress();
  return (
    <Screen testID="strength-screen">
      <StackHeader eyebrow="Progress" title="Strength" onBack={onBack} />
      <Text variant="body.sm" color="textSecondary">
        Best estimated 1RM (or most reps for bodyweight moves), with the trend over your last 12
        sessions of each.
      </Text>
      <QueryBlock
        state={query.state}
        reload={query.reload}
        loadingLabel="Loading your lifts…"
        testID="strength-all"
      >
        {(data) =>
          data.exercises.length === 0 ? (
            <EmptyState
              icon={Dumbbell}
              title="No lifts yet"
              message="Log a workout and each exercise you do appears here with its progress."
            />
          ) : (
            <View style={styles.list}>
              {data.exercises.map((e) => (
                <StrengthRow
                  key={e.exerciseId}
                  exercise={e}
                  units={units}
                  onPress={() => onOpenExercise(e.exerciseId)}
                />
              ))}
            </View>
          )
        }
      </QueryBlock>
    </Screen>
  );
}

const styles = StyleSheet.create({ list: { gap: space[3] } });
