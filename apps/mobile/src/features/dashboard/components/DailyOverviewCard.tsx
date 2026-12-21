import { CalendarDays, CircleCheck, Flame, Info, Target, TrendingUp } from 'lucide-react-native';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { formatInteger } from '@/lib/format';
import { colors, layout, radius, space } from '@/theme';
import { Button, Card, Icon, ProgressRing, Text } from '@/ui';
import { calorieMessage, type NutritionView } from '../home-model';

export interface DailyOverviewCardProps {
  nutrition: NutritionView;
  /** Today's date as shown in the card header. */
  dateLabel: string;
  onPress?: () => void;
  /** Shown when the account has no targets yet. */
  onSetTargets?: () => void;
}

/** Ring size from the screen width, so small phones keep the ring and the totals side by side. */
export function overviewRingSize(screenWidth: number): number {
  return Math.round(Math.min(176, Math.max(128, (screenWidth - 2 * layout.screenPaddingX) * 0.44)));
}

/** "Calories Today": eaten against the target in an animated ring, what is left, and a nudge. */
export function DailyOverviewCard({
  nutrition,
  dateLabel,
  onPress,
  onSetTargets,
}: DailyOverviewCardProps) {
  const { width } = useWindowDimensions();
  const size = overviewRingSize(width);
  const { targetKcal, consumedKcal } = nutrition;

  if (targetKcal === null)
    return (
      <Card variant="hero" testID="overview-no-targets">
        <CardTitle dateLabel={dateLabel} />
        <View style={styles.noTargets}>
          <Icon icon={Target} size={24} color="primary" />
          <View style={styles.flex}>
            <Text variant="heading.sm">{"Your daily targets aren't set yet"}</Text>
            <Text variant="body.sm" color="textSecondary">
              Finish your profile and FITO calculates your calories and macros.
            </Text>
          </View>
        </View>
        {onSetTargets ? (
          <View style={styles.action}>
            <Button label="Set my targets" variant="secondary" onPress={onSetTargets} />
          </View>
        ) : null}
      </Card>
    );

  const remaining = targetKcal - consumedKcal;
  const over = remaining < 0;
  const message = calorieMessage(consumedKcal, targetKcal);
  const messageColor =
    message.tone === 'over' ? 'warning' : message.tone === 'positive' ? 'primary' : 'textSecondary';
  return (
    <Card
      variant="hero"
      onPress={onPress}
      testID="daily-overview"
      accessibilityLabel={`Calories today: ${formatInteger(consumedKcal)} of ${formatInteger(targetKcal)}, ${formatInteger(Math.abs(remaining))} ${over ? 'over target' : 'remaining'}. ${message.text}`}
      accessibilityHint="Opens your food diary"
    >
      <Glow size={size * 1.7} />
      <CardTitle dateLabel={dateLabel} />
      <View style={styles.body}>
        <ProgressRing
          progress={consumedKcal / targetKcal}
          gradient
          size={size}
          strokeWidth={Math.round(size * 0.075)}
          accessibilityLabel={`${formatInteger(consumedKcal)} of ${formatInteger(targetKcal)} calories eaten`}
          testID="kcal-ring"
        >
          <Text
            variant="display.lg"
            style={{ fontSize: Math.round(size * 0.22), lineHeight: Math.round(size * 0.25) }}
            testID="kcal-eaten"
            adjustsFontSizeToFit
            numberOfLines={1}
          >
            {formatInteger(consumedKcal)}
          </Text>
          <Text variant="body.md" color="textSecondary" testID="kcal-target" numberOfLines={1}>
            {`/ ${formatInteger(targetKcal)}`}
          </Text>
          <Text variant="body.sm" color="textMuted">
            kcal
          </Text>
        </ProgressRing>

        <View style={styles.rule} />

        <View style={styles.stats}>
          <View style={styles.remainingRow}>
            <Text
              variant="display.lg"
              color={over ? 'warning' : 'textPrimary'}
              testID="kcal-remaining"
              numberOfLines={1}
              adjustsFontSizeToFit
              style={styles.remainingValue}
            >
              {formatInteger(Math.abs(remaining))}
            </Text>
            <Text variant="heading.sm" color="textSecondary">
              kcal
            </Text>
          </View>
          <Text variant="label.md" color={over ? 'warning' : 'primary'}>
            {over ? 'Over target' : 'Remaining'}
          </Text>
          <View style={styles.divider} />
          <View style={styles.message} testID="kcal-message">
            <Icon
              icon={message.tone === 'positive' ? CircleCheck : Info}
              size={18}
              color={messageColor}
            />
            <Text variant="label.md" color={messageColor} style={styles.flex}>
              {message.text}
            </Text>
            {message.tone === 'positive' ? (
              <Icon icon={TrendingUp} size={20} color="primary" />
            ) : null}
          </View>
        </View>
      </View>
    </Card>
  );
}

function CardTitle({ dateLabel }: { dateLabel: string }) {
  return (
    <View style={styles.title}>
      <Icon icon={Flame} size={24} color="primary" />
      <Text variant="heading.sm" accessibilityRole="header" style={styles.flex} numberOfLines={1}>
        Calories Today
      </Text>
      <Icon icon={CalendarDays} size={16} color="textMuted" />
      <Text variant="body.sm" color="textSecondary" testID="home-date" numberOfLines={1}>
        {dateLabel}
      </Text>
    </View>
  );
}

/** A soft lime glow behind the ring: decorative, static, drawn once. */
function Glow({ size }: { size: number }) {
  return (
    <View pointerEvents="none" style={[styles.glow, { width: size, height: size }]}>
      <Svg width={size} height={size} accessibilityElementsHidden>
        <Defs>
          <RadialGradient id="homeGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={colors.primary} stopOpacity={0.16} />
            <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} fill="url(#homeGlow)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  title: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  body: { flexDirection: 'row', alignItems: 'center', gap: space[4], marginTop: space[4] },
  rule: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: colors.border },
  stats: { flex: 1, gap: space[1] },
  remainingRow: { flexDirection: 'row', alignItems: 'baseline', gap: space[1] },
  remainingValue: { flexShrink: 1 },
  divider: {
    height: 1,
    backgroundColor: colors.primaryBorder,
    opacity: 0.5,
    marginVertical: space[3],
  },
  message: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  glow: { position: 'absolute', top: -space[10], left: -space[10], borderRadius: radius.full },
  noTargets: {
    flexDirection: 'row',
    gap: space[3],
    alignItems: 'flex-start',
    marginTop: space[4],
  },
  action: { marginTop: space[3] },
});
