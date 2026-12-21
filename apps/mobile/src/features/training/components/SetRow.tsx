import type { SetType } from '@fito/shared';
import { Check } from 'lucide-react-native';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors, fontFamily, maxFontSizeMultiplier, radius, space } from '@/theme';
import { Icon, PressableScale, Text } from '@/ui';
import type { DraftSet } from '@/lib/training/workout';

const TYPE_LABEL: Record<SetType, string> = { working: '', warmup: 'W', drop: 'D', failure: 'F' };
const TYPE_NAME: Record<SetType, string> = {
  working: 'Working set',
  warmup: 'Warm-up set',
  drop: 'Drop set',
  failure: 'Set to failure',
};

export interface SetRowProps {
  set: DraftSet;
  /** 1-based working-set number (warm-ups show "W"). */
  number: number;
  previous: string;
  placeholder: { weight: string; reps: string };
  unit: string;
  /** Bodyweight exercise: the weight is optional added load. */
  bodyweight: boolean;
  onChange: (patch: Partial<Pick<DraftSet, 'weight' | 'reps'>>) => void;
  onToggleDone: () => void;
  onCycleType: () => void;
  onRemove: () => void;
  testID: string;
}

/** One set: type (tap to change, hold to remove), last time, weight, reps and a done tick. */
export function SetRow({
  set,
  number,
  previous,
  placeholder,
  unit,
  bodyweight,
  onChange,
  onToggleDone,
  onCycleType,
  onRemove,
  testID,
}: SetRowProps) {
  const label = TYPE_LABEL[set.type] || String(number);
  return (
    <View style={[styles.row, set.done && styles.rowDone]} testID={testID}>
      <PressableScale
        onPress={onCycleType}
        onLongPress={onRemove}
        accessibilityLabel={`${TYPE_NAME[set.type]} ${set.type === 'working' ? number : ''}`.trim()}
        accessibilityHint="Tap to change the set type. Hold to remove the set."
        style={[styles.type, set.type !== 'working' && styles.typeSpecial]}
        testID={`${testID}-type`}
      >
        <Text variant="label.md" color={set.type === 'working' ? 'textSecondary' : 'warning'}>
          {label}
        </Text>
      </PressableScale>
      <Text variant="body.sm" color="textMuted" style={styles.previous} numberOfLines={1}>
        {previous}
      </Text>
      <TextInput
        value={set.weight}
        onChangeText={(weight) => onChange({ weight })}
        placeholder={placeholder.weight || (bodyweight ? '+0' : unit)}
        placeholderTextColor={colors.textMuted}
        keyboardType="decimal-pad"
        maxLength={6}
        editable={!set.done}
        selectTextOnFocus
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        accessibilityLabel={bodyweight ? `Added weight in ${unit}` : `Weight in ${unit}`}
        style={[styles.input, set.done && styles.inputDone]}
        testID={`${testID}-weight`}
      />
      <TextInput
        value={set.reps}
        onChangeText={(reps) => onChange({ reps })}
        placeholder={placeholder.reps || 'reps'}
        placeholderTextColor={colors.textMuted}
        keyboardType="number-pad"
        maxLength={3}
        editable={!set.done}
        selectTextOnFocus
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        accessibilityLabel="Reps"
        style={[styles.input, set.done && styles.inputDone]}
        testID={`${testID}-reps`}
      />
      <PressableScale
        onPress={onToggleDone}
        pressedScale={0.88}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: set.done }}
        accessibilityLabel={set.done ? 'Set done. Tap to undo.' : 'Mark set done'}
        style={[styles.done, set.done && styles.doneOn]}
        testID={`${testID}-done`}
      >
        <Icon icon={Check} size={20} color={set.done ? 'onPrimary' : 'textMuted'} strokeWidth={3} />
      </PressableScale>
    </View>
  );
}

export const SET_COLUMNS = { type: 36, previous: 0, input: 64, done: 44 } as const;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingVertical: space[1],
    paddingHorizontal: space[1],
    borderRadius: radius.sm,
  },
  rowDone: { backgroundColor: colors.primaryTint },
  type: {
    width: SET_COLUMNS.type,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgElevated,
  },
  typeSpecial: { borderWidth: 1, borderColor: colors.warning },
  previous: { flex: 1 },
  input: {
    width: SET_COLUMNS.input,
    height: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    color: colors.textPrimary,
    textAlign: 'center',
    fontFamily: fontFamily.bodySemiBold,
    fontSize: 16,
    paddingVertical: 0,
  },
  inputDone: { borderColor: colors.transparent, backgroundColor: colors.transparent },
  done: {
    width: SET_COLUMNS.done,
    height: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  doneOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});
