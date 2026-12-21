import { LinearGradient } from 'expo-linear-gradient';
import { ArrowRight, ScanLine } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { colors, gradients, radius, space } from '@/theme';
import { Icon, PressableScale, Text } from '@/ui';

export interface ScanFoodButtonProps {
  onPress: () => void;
  /** Short, loud label above the title, e.g. "AI SCAN". */
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  testID?: string;
}

/** The food scanner's call to action: the one lime-gradient surface on its screen. */
export function ScanFoodButton({
  onPress,
  eyebrow = 'AI SCAN',
  title = 'Scan your food',
  subtitle = 'Snap a meal. AI estimates calories, protein, carbs, fat and fibre.',
  testID,
}: ScanFoodButtonProps) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      accessibilityHint="Opens the camera to scan a meal"
      testID={testID}
      style={styles.shadow}
    >
      <LinearGradient
        colors={gradients.primaryGlow}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.surface}
      >
        <View style={styles.iconTile}>
          <Icon icon={ScanLine} size={28} rawColor={colors.primary} strokeWidth={2.25} />
        </View>
        <View style={styles.text}>
          <Text variant="label.sm" color="onPrimary" style={styles.eyebrow}>
            {eyebrow}
          </Text>
          <Text variant="heading.md" color="onPrimary">
            {title}
          </Text>
          <Text variant="body.sm" color="onPrimary" style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
        <View style={styles.arrow}>
          <Icon icon={ArrowRight} size={20} rawColor={colors.onPrimary} />
        </View>
      </LinearGradient>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: radius.xl,
    // Soft lime glow (DESIGN_SYSTEM.md §4, accent level): one focal element per screen.
    boxShadow: '0 0 24px rgba(163,230,53,0.18)',
  },
  surface: {
    borderRadius: radius.xl,
    padding: space[4],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    minHeight: 96,
  },
  iconTile: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.onPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  eyebrow: { letterSpacing: 2, opacity: 0.8 },
  subtitle: { opacity: 0.78 },
  arrow: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.onPrimaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
