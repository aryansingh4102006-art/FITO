import { Check } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space, touchTarget } from '@/theme';
import { Icon, type IconComponent } from '../primitives/Icon';
import { PressableScale } from '../primitives/PressableScale';
import { Text } from '../primitives/Text';

export interface ChoiceCardProps {
  title: string;
  description?: string;
  icon?: IconComponent;
  selected: boolean;
  onPress: () => void;
  /** `single`: one of a group (radio). `multiple`: any number (checkbox). */
  mode?: 'single' | 'multiple';
  testID?: string;
}

/** A large selectable option (DESIGN_SYSTEM.md §7): icon, title, one-line description. */
export function ChoiceCard({
  title,
  description,
  icon,
  selected,
  onPress,
  mode = 'single',
  testID,
}: ChoiceCardProps) {
  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      accessibilityRole={mode === 'single' ? 'radio' : 'checkbox'}
      accessibilityState={mode === 'single' ? { selected } : { checked: selected }}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      style={[styles.card, selected && styles.selected]}
    >
      {icon ? (
        <View style={[styles.iconWrap, selected && styles.iconWrapSelected]}>
          <Icon icon={icon} size={24} color={selected ? 'onPrimary' : 'primary'} />
        </View>
      ) : null}
      <View style={styles.text}>
        <Text variant="heading.sm">{title}</Text>
        {description ? (
          <Text variant="body.md" color="textSecondary">
            {description}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.indicator,
          mode === 'single' ? styles.radio : styles.box,
          selected && styles.indicatorSelected,
        ]}
      >
        {selected ? <Icon icon={Check} size={16} color="onPrimary" strokeWidth={3} /> : null}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    minHeight: touchTarget + space[4],
    paddingVertical: space[4],
    paddingHorizontal: space[4],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  selected: { borderColor: colors.primaryBorder, backgroundColor: colors.primaryTint },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapSelected: { backgroundColor: colors.primary },
  text: { flex: 1, gap: 2 },
  indicator: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radio: { borderRadius: radius.full },
  box: { borderRadius: 6 },
  indicatorSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
});
