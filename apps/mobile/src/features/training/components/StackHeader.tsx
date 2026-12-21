import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '@/theme';
import { IconButton, Text } from '@/ui';

export interface StackHeaderProps {
  title: string;
  eyebrow?: string;
  onBack: () => void;
  backLabel?: string;
  trailing?: ReactNode;
}

/** The header of a pushed training screen: back button, title and an optional action. */
export function StackHeader({
  title,
  eyebrow,
  onBack,
  backLabel = 'Back',
  trailing,
}: StackHeaderProps) {
  return (
    <View style={styles.row}>
      <IconButton icon={ChevronLeft} label={backLabel} onPress={onBack} testID="header-back" />
      <View style={styles.text}>
        {eyebrow ? (
          <Text variant="label.sm" color="textMuted" numberOfLines={1}>
            {eyebrow}
          </Text>
        ) : null}
        <Text variant="heading.lg" accessibilityRole="header" numberOfLines={2}>
          {title}
        </Text>
      </View>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginBottom: space[2] },
  text: { flex: 1, gap: 2 },
});
