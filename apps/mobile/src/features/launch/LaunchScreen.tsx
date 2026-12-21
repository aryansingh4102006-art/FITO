/**
 * The branded launch screen (DESIGN_SYSTEM.md §Launch). It takes over from the native splash,
 * which has the same background and mark, while the app restores the saved session, and fades out
 * over the first real screen as soon as that is done. It never waits for its own animations: the
 * root layout decides when to leave, from the real start-up state.
 *
 * Motion is lightweight on purpose: opacity and transforms only, on the UI thread (Reanimated),
 * with one SVG gradient for the glow. Under "reduce motion" every element appears in its final
 * state and nothing loops.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { colors, fontFamily, gradients, radius, space } from '@/theme';
import { FitoMark, Text } from '@/ui';
import { LAUNCH_TAGLINE, launchMessageAt, MESSAGE_INTERVAL_MS, SLOW_AFTER_MS } from './messages';

const TILE = 108;
const MARK_WIDTH = 50;
const GLOW = 300;
const TRACK = 148;
const SEGMENT = 60;
const EXIT_MS = 320;

/** Expressive ease-out: fast start, long soft landing. */
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);

/**
 * Fade in while rising 10 px into place. This runs inside `useAnimatedStyle`, on the UI runtime,
 * so it must be a worklet. Without the directive, a plain helper captured by an animated-style
 * callback is sent to the UI runtime as a Remote Function (a handle back to the JS thread), and
 * calling it synchronously there throws "Tried to synchronously call a Remote Function".
 */
export function riseStyle(value: SharedValue<number>) {
  'worklet';
  const progress = value.get();
  return {
    opacity: progress,
    transform: [{ translateY: (1 - progress) * 10 }],
  };
}

export interface LaunchScreenProps {
  /** Set once start-up is complete: the screen fades out, then calls `onExited`. */
  exiting?: boolean;
  onExited?: () => void;
}

export function LaunchScreen({ exiting = false, onExited }: LaunchScreenProps) {
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const message = useLaunchMessage();

  const shown = reduceMotion ? 1 : 0;
  const backdrop = useSharedValue(shown);
  const tile = useSharedValue(shown);
  const wordmark = useSharedValue(shown);
  const tagline = useSharedValue(shown);
  const footer = useSharedValue(shown);
  const glow = useSharedValue(reduceMotion ? 0.85 : 0);
  const ring = useSharedValue(0);
  // Reduce motion: the segment rests in the middle of the track.
  const sweep = useSharedValue(reduceMotion ? 0.5 : 0);
  const exit = useSharedValue(0);

  // Entrance, then the idle loops. Runs once.
  useEffect(() => {
    if (reduceMotion) return;
    const enter = (delay: number, duration = 560) =>
      withDelay(delay, withTiming(1, { duration, easing: EASE_OUT }));

    backdrop.set(withTiming(1, { duration: 500, easing: Easing.out(Easing.quad) }));
    tile.set(enter(120, 680));
    wordmark.set(enter(360));
    tagline.set(enter(540));
    footer.set(enter(740, 480));
    glow.set(
      withSequence(
        withDelay(260, withTiming(1, { duration: 720, easing: EASE_OUT })),
        withRepeat(
          withSequence(
            withTiming(0.55, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
            withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
        ),
      ),
    );
    ring.set(
      withDelay(
        800,
        withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1),
      ),
    );
    sweep.set(
      withDelay(
        740,
        withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.cubic) }), -1),
      ),
    );

    const loops: SharedValue<number>[] = [
      backdrop,
      tile,
      wordmark,
      tagline,
      footer,
      glow,
      ring,
      sweep,
    ];
    return () => loops.forEach((value) => cancelAnimation(value));
  }, [reduceMotion, backdrop, tile, wordmark, tagline, footer, glow, ring, sweep]);

  // Exit: fade over the real screen, which is already mounted underneath.
  useEffect(() => {
    if (!exiting) return;
    if (reduceMotion) {
      onExited?.();
      return;
    }
    exit.set(withTiming(1, { duration: EXIT_MS, easing: Easing.out(Easing.quad) }));
    const timer = setTimeout(() => onExited?.(), EXIT_MS);
    return () => clearTimeout(timer);
  }, [exiting, reduceMotion, exit, onExited]);

  const rootStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.get() }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.get() }));
  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + exit.get() * 0.04 }],
  }));
  const tileStyle = useAnimatedStyle(() => ({
    opacity: tile.get(),
    transform: [{ scale: 0.82 + tile.get() * 0.18 }],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.get(),
    transform: [{ scale: 0.9 + glow.get() * 0.14 }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: (1 - ring.get()) * 0.5 * tile.get(),
    transform: [{ scale: 1 + ring.get() * 0.55 }],
  }));
  const wordmarkStyle = useAnimatedStyle(() => riseStyle(wordmark));
  const taglineStyle = useAnimatedStyle(() => riseStyle(tagline));
  const footerStyle = useAnimatedStyle(() => ({ opacity: footer.get() }));
  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -SEGMENT + sweep.get() * (TRACK + SEGMENT) }],
  }));

  return (
    <Animated.View
      testID="launch-screen"
      pointerEvents={exiting ? 'none' : 'auto'}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading FITO"
      accessibilityValue={{ text: message }}
      accessibilityState={{ busy: true }}
      style={[StyleSheet.absoluteFill, styles.root, rootStyle]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <LinearGradient
          colors={gradients.launchBackdrop}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View style={[styles.center, contentStyle]}>
        <View style={styles.markArea}>
          <Animated.View style={[styles.glow, glowStyle]}>
            <Svg width={GLOW} height={GLOW}>
              <Defs>
                <RadialGradient id="launchGlow" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor={colors.primary} stopOpacity={0.34} />
                  <Stop offset="0.45" stopColor={colors.primary} stopOpacity={0.1} />
                  <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#launchGlow)" />
            </Svg>
          </Animated.View>
          {!reduceMotion && <Animated.View style={[styles.ring, ringStyle]} />}
          <Animated.View style={[styles.tile, tileStyle]}>
            <LinearGradient
              colors={gradients.heroCard}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <FitoMark width={MARK_WIDTH} />
          </Animated.View>
        </View>

        <Animated.View style={wordmarkStyle}>
          <Text style={styles.wordmark}>FITO</Text>
        </Animated.View>

        <Animated.View style={[styles.taglineRow, taglineStyle]}>
          <LinearGradient
            colors={gradients.primaryGlow}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.accentLine}
          />
          <Text variant="label.sm" style={styles.tagline}>
            <Text variant="label.sm" color="textSecondary" style={styles.tagline}>
              {LAUNCH_TAGLINE[0]}{' '}
            </Text>
            <Text variant="label.sm" color="primary" style={styles.tagline}>
              {LAUNCH_TAGLINE[1]}
            </Text>
          </Text>
        </Animated.View>
      </Animated.View>

      <Animated.View
        style={[styles.footer, { paddingBottom: insets.bottom + space[12] }, footerStyle]}
      >
        <View style={styles.track}>
          <Animated.View style={[styles.segment, sweepStyle]}>
            <LinearGradient
              colors={gradients.launchSweep}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
        <Animated.View key={message} entering={reduceMotion ? undefined : FadeIn.duration(260)}>
          <Text variant="body.sm" color="textMuted" align="center">
            {message}
          </Text>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

/** The current loading message: rotates, then switches to the slow-network copy. */
function useLaunchMessage(): string {
  const [message, setMessage] = useState(() => launchMessageAt(0));
  useEffect(() => {
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const elapsed = Date.now() - start;
      setMessage(launchMessageAt(elapsed));
      if (elapsed >= SLOW_AFTER_MS) return;
      const nextChange = Math.min(
        SLOW_AFTER_MS,
        (Math.floor(elapsed / MESSAGE_INTERVAL_MS) + 1) * MESSAGE_INTERVAL_MS,
      );
      timer = setTimeout(tick, nextChange - elapsed);
    };
    tick();
    return () => clearTimeout(timer);
  }, []);
  return message;
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  markArea: {
    width: TILE,
    height: TILE,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[8],
  },
  glow: { position: 'absolute', width: GLOW, height: GLOW },
  ring: {
    position: 'absolute',
    width: TILE,
    height: TILE,
    borderRadius: 34,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
  },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: 34,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  wordmark: {
    fontFamily: fontFamily.displayExtraBold,
    fontSize: 52,
    lineHeight: 56,
    letterSpacing: 14,
    // Letter spacing trails the last glyph; pad the start so the word sits optically centred.
    paddingLeft: 14,
    color: colors.textPrimary,
  },
  taglineRow: { alignItems: 'center', marginTop: space[3] },
  accentLine: { width: 28, height: 2, borderRadius: radius.full, marginBottom: space[4] },
  tagline: { letterSpacing: 2.6 },
  footer: { alignItems: 'center', gap: space[4] },
  track: {
    width: TRACK,
    height: 3,
    borderRadius: radius.full,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  segment: { position: 'absolute', top: 0, bottom: 0, left: 0, width: SEGMENT },
});
