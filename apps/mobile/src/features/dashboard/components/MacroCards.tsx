import { Droplet, Drumstick, Wheat } from 'lucide-react-native';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { formatInteger } from '@/lib/format';
import { colors, dataColors, fontFamily, layout, radius, space } from '@/theme';
import { Icon, ProgressRing, Text, type IconComponent } from '@/ui';
import type { MacroLine, NutritionView } from '../home-model';
import { ProgressBar } from './ProgressBar';

const GAP = space[3];
const RING = 40;

/**
 * Wide enough cards put the ring beside the grams, as on large phones; narrower ones stack the
 * ring over the grams so nothing truncates.
 */
export function macroCardLayout(screenWidth: number): 'row' | 'stacked' {
  const card = (screenWidth - 2 * layout.screenPaddingX - 2 * GAP) / 3;
  return card >= 112 ? 'row' : 'stacked';
}

const MACROS: { key: 'protein' | 'carbs' | 'fat'; label: string; icon: IconComponent }[] = [
  { key: 'protein', label: 'Protein', icon: Drumstick },
  { key: 'carbs', label: 'Carbs', icon: Wheat },
  { key: 'fat', label: 'Fats', icon: Droplet },
];

/** Protein, carbs and fat as three cards: grams eaten against the target, a ring and a bar. */
export function MacroCards({ nutrition }: { nutrition: NutritionView }) {
  const { width } = useWindowDimensions();
  const layoutMode = macroCardLayout(width);
  return (
    <View style={styles.row}>
      {MACROS.map((m) => (
        <MacroCard
          key={m.key}
          testID={`macro-${m.key}`}
          label={m.label}
          icon={m.icon}
          line={nutrition[m.key]}
          color={dataColors[m.key]}
          layoutMode={layoutMode}
        />
      ))}
    </View>
  );
}

function MacroCard({
  label,
  icon,
  line,
  color,
  layoutMode,
  testID,
}: {
  label: string;
  icon: IconComponent;
  line: MacroLine;
  color: string;
  layoutMode: 'row' | 'stacked';
  testID: string;
}) {
  const ratio = line.target > 0 ? line.consumed / line.target : 0;
  const pct = Math.round(ratio * 100);
  const stacked = layoutMode === 'stacked';
  return (
    <View
      style={styles.card}
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${formatInteger(line.consumed)} of ${formatInteger(line.target)} grams, ${pct}%`}
    >
      <View style={stacked ? styles.stacked : styles.top}>
        <ProgressRing
          progress={ratio}
          size={RING}
          strokeWidth={4}
          color={color}
          accessibilityLabel={`${label} ${pct}%`}
        >
          <Text variant="body.sm" style={styles.pct} numberOfLines={1}>
            {`${pct}%`}
          </Text>
        </ProgressRing>
        <View style={stacked ? styles.valuesStacked : styles.values}>
          <Text variant="heading.md" numberOfLines={1} adjustsFontSizeToFit>
            {`${formatInteger(line.consumed)}g`}
          </Text>
          <Text variant="body.sm" color="textSecondary" numberOfLines={1}>
            {`/ ${formatInteger(line.target)}g`}
          </Text>
        </View>
      </View>
      <View style={styles.label}>
        <Text variant="label.md">{label}</Text>
        <Icon icon={icon} size={16} rawColor={color} />
      </View>
      <ProgressBar progress={ratio} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: GAP },
  card: {
    flex: 1,
    minWidth: 0,
    padding: space[3],
    gap: space[3],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  stacked: { alignItems: 'center', gap: space[2] },
  values: { flex: 1, minWidth: 0 },
  valuesStacked: { alignItems: 'center' },
  pct: { fontSize: 10, lineHeight: 12, fontFamily: fontFamily.bodySemiBold },
  label: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[1] },
});
