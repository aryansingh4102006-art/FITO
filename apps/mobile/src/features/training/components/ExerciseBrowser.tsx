import {
  EQUIPMENT_LABELS,
  EXERCISE_EQUIPMENT,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  searchExercises,
  type Exercise,
  type ExerciseEquipment,
  type MuscleGroup,
} from '@fito/shared';
import { Check, ChevronRight, Dumbbell, SearchX } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Chip, EmptyState, Icon, PressableScale, Text, TextField } from '@/ui';

export function exerciseSubtitle(e: Exercise): string {
  return `${MUSCLE_LABELS[e.primary]} · ${e.equipment.map((x) => EQUIPMENT_LABELS[x]).join(', ')}`;
}

export function ExerciseRow({
  exercise,
  onPress,
  selected,
  testID,
}: {
  exercise: Exercise;
  onPress: () => void;
  /** Picker mode: shows a check box instead of a chevron. */
  selected?: boolean;
  testID?: string;
}) {
  const picking = selected !== undefined;
  return (
    <PressableScale
      onPress={onPress}
      testID={testID}
      accessibilityRole={picking ? 'checkbox' : 'button'}
      accessibilityState={picking ? { checked: selected } : undefined}
      accessibilityLabel={`${exercise.name}, ${exerciseSubtitle(exercise)}`}
      style={[styles.row, selected && styles.rowSelected]}
    >
      <View style={styles.tile}>
        <Icon icon={Dumbbell} size={20} color="primary" />
      </View>
      <View style={styles.flex}>
        <Text variant="label.md" numberOfLines={1}>
          {exercise.name}
        </Text>
        <Text variant="body.sm" color="textSecondary" numberOfLines={1}>
          {exerciseSubtitle(exercise)}
        </Text>
      </View>
      {picking ? (
        <View style={[styles.check, selected && styles.checkOn]}>
          {selected ? <Icon icon={Check} size={16} color="onPrimary" strokeWidth={3} /> : null}
        </View>
      ) : (
        <Icon icon={ChevronRight} size={20} color="textMuted" />
      )}
    </PressableScale>
  );
}

export interface ExerciseBrowserProps {
  onSelect: (exercise: Exercise) => void;
  /** Picker mode: ids currently selected. */
  selectedIds?: ReadonlySet<string>;
  testID?: string;
}

/** Search plus muscle and equipment filters over the bundled library (works offline). */
export function ExerciseBrowser({
  onSelect,
  selectedIds,
  testID = 'exercise-browser',
}: ExerciseBrowserProps) {
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [equipment, setEquipment] = useState<ExerciseEquipment | null>(null);
  const results = useMemo(
    () => searchExercises({ query, muscle, equipment }),
    [query, muscle, equipment],
  );

  return (
    <View style={styles.root} testID={testID}>
      <TextField
        label="Search exercises"
        value={query}
        onChangeText={setQuery}
        placeholder="Bench, squat, curl…"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        testID={`${testID}-search`}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        <Chip
          label="All muscles"
          mode="single"
          selected={muscle === null}
          onPress={() => setMuscle(null)}
        />
        {MUSCLE_GROUPS.map((m) => (
          <Chip
            key={m}
            label={MUSCLE_LABELS[m]}
            mode="single"
            selected={muscle === m}
            onPress={() => setMuscle(muscle === m ? null : m)}
            testID={`muscle-${m}`}
          />
        ))}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        <Chip
          label="Any equipment"
          mode="single"
          selected={equipment === null}
          onPress={() => setEquipment(null)}
        />
        {EXERCISE_EQUIPMENT.map((x) => (
          <Chip
            key={x}
            label={EQUIPMENT_LABELS[x]}
            mode="single"
            selected={equipment === x}
            onPress={() => setEquipment(equipment === x ? null : x)}
            testID={`equipment-${x}`}
          />
        ))}
      </ScrollView>
      <Text variant="label.sm" color="textMuted" testID={`${testID}-count`}>
        {results.length === 1 ? '1 exercise' : `${results.length} exercises`}
      </Text>
      {results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No exercises match"
          message="Try another word or clear a filter."
          testID={`${testID}-empty`}
        />
      ) : (
        <View style={styles.list}>
          {results.map((e) => (
            <ExerciseRow
              key={e.id}
              exercise={e}
              onPress={() => onSelect(e)}
              selected={selectedIds ? selectedIds.has(e.id) : undefined}
              testID={`exercise-${e.id}`}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[3] },
  chips: { gap: space[2], paddingRight: space[4] },
  list: { gap: space[2] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    padding: space[3],
    minHeight: 64,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowSelected: { borderColor: colors.primaryBorder, backgroundColor: colors.primaryTint },
  tile: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryTint,
  },
  flex: { flex: 1, gap: 2 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});
