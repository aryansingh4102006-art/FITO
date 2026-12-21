import { Check } from 'lucide-react-native';
import { StyleSheet } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Icon } from '../primitives/Icon';
import { PressableScale } from '../primitives/PressableScale';
import { Text } from '../primitives/Text';

export interface ChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** `single`: one of a group (radio). `multiple`: any number (checkbox). */
  mode?: 'single' | 'multiple';
  accessibilityLabel?: string;
  testID?: string;
}

/** A compact toggle pill, for short options such as "4 days" or "Dairy". */
export function Chip({
  label,
  selected,
  onPress,
  mode = 'multiple',
  accessibilityLabel,
  testID,
}: ChipProps) {
  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      pressedScale={0.94}
      accessibilityRole={mode === 'single' ? 'radio' : 'checkbox'}
      accessibilityState={mode === 'single' ? { selected } : { checked: selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[styles.chip, selected && styles.selected]}
    >
      {selected && mode === 'multiple' ? (
        <Icon icon={Check} size={16} color="onPrimary" strokeWidth={3} />
      ) : null}
      <Text variant="label.md" color={selected ? 'onPrimary' : 'textPrimary'}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    minHeight: 40,
    paddingHorizontal: space[4],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
});
