import { LinearGradient } from 'expo-linear-gradient';
import { ArrowRight, Camera } from 'lucide-react-native';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, gradients, radius, space } from '@/theme';
import { Icon, PressableScale, Text } from '@/ui';

/** Home's focal call to action: a lime-lit card that opens the existing AI food scanner. */
export function ScanFoodCard({ onPress, testID }: { onPress: () => void; testID?: string }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Scan Your Food. Get instant nutrition analysis"
      accessibilityHint="Opens the camera to scan a meal"
      testID={testID}
      style={styles.glow}
    >
      <LinearGradient
        colors={gradients.scanCard}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.surface}
      >
        <View style={styles.frame}>
          <Corner style={styles.tl} />
          <Corner style={styles.tr} />
          <Corner style={styles.bl} />
          <Corner style={styles.br} />
          <Icon icon={Camera} size={28} color="primary" strokeWidth={2.25} />
        </View>
        <View style={styles.text}>
          <Text variant="heading.md" numberOfLines={1} adjustsFontSizeToFit>
            Scan Your Food
          </Text>
          <Text variant="body.sm" color="textSecondary" numberOfLines={2}>
            Get instant nutrition analysis
          </Text>
        </View>
        <View style={styles.arrow}>
          <Icon icon={ArrowRight} size={20} color="primary" />
        </View>
      </LinearGradient>
    </PressableScale>
  );
}

/** One viewfinder corner. */
function Corner({ style }: { style: StyleProp<ViewStyle> }) {
  return <View style={[styles.corner, style]} />;
}

const FRAME = 64;
const CORNER = 14;

const styles = StyleSheet.create({
  glow: {
    borderRadius: radius.xl,
    // The one lime glow on Home (DESIGN_SYSTEM.md §4, accent level).
    boxShadow: '0 0 22px rgba(163,230,53,0.32)',
  },
  surface: {
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: colors.primary,
    paddingVertical: space[4],
    paddingHorizontal: space[4],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    minHeight: 96,
  },
  frame: {
    width: FRAME,
    height: FRAME - 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: colors.primary },
  tl: { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2, borderTopLeftRadius: 6 },
  tr: { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2, borderTopRightRadius: 6 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2, borderBottomLeftRadius: 6 },
  br: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 6,
  },
  text: { flex: 1, gap: space[1] },
  arrow: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
