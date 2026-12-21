import type { FitnessGoal } from '@fito/shared';
import { ChevronRight, Flame, Target } from 'lucide-react-native';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GOALS } from '@/features/onboarding';
import { LAUNCH_TAGLINE } from '@/features/launch';
import { colors, fontFamily, radius, space } from '@/theme';
import { FitoMark, Icon, PressableScale, Text } from '@/ui';

export interface HomeHeaderProps {
  /** The first name from the profile; null before the profile loads or without an account. */
  name: string | null;
  initials: string;
  streakWeeks: number;
  /** The account's fitness goal; null when not chosen yet (or in preview). */
  goal: FitnessGoal | null;
  /** Opens Profile. Absent in preview mode. */
  onOpenProfile?: () => void;
  /** Opens the profile answers, where the goal is changed. Absent in preview mode. */
  onChangeGoal?: () => void;
}

/** Width of the brand art beside the greeting, from the screen width. */
export function heroArtSize(screenWidth: number): number {
  return Math.round(Math.min(148, Math.max(88, screenWidth * 0.3)));
}

/**
 * FITO's wordmark, the welcome and the account's goal. FITO has no notifications yet, so there is
 * no bell: an entry point that leads nowhere would be a fake feature. There is no hero
 * illustration asset either, so the art beside the greeting is the FITO mark in lime light.
 */
export function HomeHeader({
  name,
  initials,
  streakWeeks,
  goal,
  onOpenProfile,
  onChangeGoal,
}: HomeHeaderProps) {
  const { width } = useWindowDimensions();
  const art = heroArtSize(width);
  const avatar = (
    <View style={styles.avatar}>
      <Text variant="label.md" color="primary" style={styles.initials}>
        {initials}
      </Text>
    </View>
  );
  const goalOption = GOALS.find((o) => o.value === goal);

  return (
    <View testID="home-header">
      <View style={styles.topRow}>
        <View
          style={styles.brand}
          accessible
          accessibilityLabel={`FITO. ${LAUNCH_TAGLINE.join(' ')}`}
          testID="home-brand"
        >
          <View style={styles.markTile}>
            <FitoMark width={17} />
          </View>
          <View style={styles.brandText}>
            <Text style={styles.wordmark}>FITO</Text>
            <Text
              variant="label.sm"
              color="textMuted"
              style={styles.tagline}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {`${LAUNCH_TAGLINE[0]} `}
              <Text variant="label.sm" color="primary" style={styles.tagline}>
                {LAUNCH_TAGLINE[1]}
              </Text>
            </Text>
          </View>
        </View>
        {onOpenProfile ? (
          <PressableScale
            onPress={onOpenProfile}
            accessibilityRole="button"
            accessibilityLabel="Open your profile"
            testID="home-avatar"
            hitSlop={4}
          >
            {avatar}
          </PressableScale>
        ) : (
          avatar
        )}
      </View>

      <View style={styles.hero}>
        <View style={styles.heroText}>
          <View
            accessible
            accessibilityRole="header"
            accessibilityLabel={name ? `Welcome back, ${name}!` : 'Welcome back!'}
            testID="home-greeting"
          >
            <Text variant="heading.lg" numberOfLines={1}>
              {name ? 'Welcome back,' : 'Welcome back!'}
            </Text>
            {name ? (
              <Text
                variant="display.xl"
                color="primary"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
              >
                {`${name}!`}
              </Text>
            ) : null}
          </View>
          <Text variant="body.md" color="textSecondary">
            Stay consistent. Reach your goals!
          </Text>
        </View>
        <HeroArt size={art} />
      </View>

      <View style={styles.chips}>
        {onChangeGoal ? (
          <PressableScale
            onPress={onChangeGoal}
            accessibilityRole="button"
            accessibilityLabel={goalOption ? `Goal: ${goalOption.label}` : 'Choose your goal'}
            accessibilityHint="Opens your profile answers to change your goal"
            testID="home-goal"
            hitSlop={4}
            style={styles.goal}
          >
            <Icon icon={goalOption?.icon ?? Target} size={18} color="primary" />
            <Text variant="label.md" color="primary" numberOfLines={1} style={styles.goalLabel}>
              {goalOption ? `Goal: ${goalOption.label}` : 'Choose your goal'}
            </Text>
            <Icon icon={ChevronRight} size={16} color="primary" />
          </PressableScale>
        ) : null}
        {streakWeeks > 0 ? (
          <View style={styles.streak} testID="home-streak">
            <Icon icon={Flame} size={16} color="primary" />
            <Text variant="label.md" color="textSecondary">
              {streakWeeks === 1 ? '1-week training streak' : `${streakWeeks}-week training streak`}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** The FITO mark lit from behind, with soft diagonal light streaks. Static and decorative. */
function HeroArt({ size }: { size: number }) {
  const h = Math.round(size * 1.05);
  return (
    <View
      style={[styles.art, { width: size, height: h }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size * 1.6} height={h * 1.5} style={styles.artGlow}>
        <Defs>
          <RadialGradient id="heroGlow" cx="55%" cy="45%" r="50%">
            <Stop offset="0" stopColor={colors.primary} stopOpacity={0.34} />
            <Stop offset="0.5" stopColor={colors.primary} stopOpacity={0.1} />
            <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size * 1.6} height={h * 1.5} fill="url(#heroGlow)" />
        {[0.28, 0.52, 0.76].map((x, i) => (
          <Path
            key={x}
            d={streak(size * 1.6 * x, h * 1.5, size * (i === 1 ? 0.12 : 0.07))}
            fill={colors.primary}
            opacity={i === 1 ? 0.1 : 0.06}
          />
        ))}
      </Svg>
      <View style={styles.artTile}>
        <FitoMark width={Math.round(size * 0.42)} />
      </View>
    </View>
  );
}

/** A thin parallelogram leaning right, from the bottom edge to the top. */
function streak(x: number, height: number, thickness: number): string {
  const lean = height * 0.45;
  return `M${x} ${height} L${x + thickness} ${height} L${x + thickness + lean} 0 L${x + lean} 0 Z`;
}

const AVATAR = 44;
const MARK_TILE = 36;

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3] },
  markTile: {
    width: MARK_TILE,
    height: MARK_TILE,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: { flex: 1 },
  wordmark: {
    fontFamily: fontFamily.displayExtraBold,
    fontSize: 24,
    lineHeight: 26,
    letterSpacing: 4,
    color: colors.textPrimary,
  },
  tagline: { fontSize: 9, lineHeight: 12, letterSpacing: 1 },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: radius.full,
    backgroundColor: colors.primaryTint,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { letterSpacing: 0.5 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginTop: space[5] },
  heroText: { flex: 1, gap: space[2] },
  art: { alignItems: 'center', justifyContent: 'center' },
  artGlow: { position: 'absolute' },
  artTile: {
    width: '78%',
    aspectRatio: 1,
    borderRadius: radius.xl,
    backgroundColor: colors.overlay,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 0 28px rgba(163,230,53,0.28)',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[3],
    marginTop: space[4],
  },
  goal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: 40,
    paddingHorizontal: space[4],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primaryTint,
    maxWidth: '100%',
  },
  goalLabel: { flexShrink: 1 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
});
