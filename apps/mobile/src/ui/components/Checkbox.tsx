import { Check } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space, touchTarget } from '@/theme';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible label. Plain text is also used as the accessibility label. */
  label: ReactNode;
  accessibilityLabel?: string;
  error?: string;
  testID?: string;
}

/** A checkbox with its label as part of the touch target (48 dp minimum). */
export function Checkbox({
  checked,
  onChange,
  label,
  accessibilityLabel,
  error,
  testID,
}: CheckboxProps) {
  return (
    <View style={styles.root}>
      <Pressable
        testID={testID}
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={accessibilityLabel ?? (typeof label === 'string' ? label : undefined)}
        accessibilityHint={error}
        style={styles.row}
      >
        <View
          style={[styles.box, checked && styles.checked, error && !checked ? styles.invalid : null]}
        >
          {checked ? <Icon icon={Check} size={16} color="onPrimary" strokeWidth={3} /> : null}
        </View>
        <View style={styles.label}>
          {typeof label === 'string' ? (
            <Text variant="body.md" color="textSecondary">
              {label}
            </Text>
          ) : (
            label
          )}
        </View>
      </Pressable>
      {error ? (
        <Text variant="body.sm" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: touchTarget },
  box: {
    width: 24,
    height: 24,
    borderRadius: radius.sm / 2,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  invalid: { borderColor: colors.danger },
  label: { flex: 1 },
});
