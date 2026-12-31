import { TriangleAlert } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Button, Icon, Screen, Text } from '@/ui';

export const ERROR_FALLBACK_COPY = {
  title: 'Something went wrong',
  message:
    'This screen ran into a problem. Anything you already saved is safe. Try again, or go back to Home.',
  retry: 'Try again',
  home: 'Go to Home',
} as const;

export interface ErrorFallbackProps {
  error: Error;
  onRetry: () => Promise<void> | void;
  onHome: () => Promise<void> | void;
  /**
   * Shows the error message for developers. Off in release builds: error text can contain
   * internal details (or user input) and means nothing to the person using the app.
   */
  showDetails?: boolean;
}

/** What a screen shows instead of crashing the app when it fails to render. */
export function ErrorFallback({
  error,
  onRetry,
  onHome,
  showDetails = __DEV__,
}: ErrorFallbackProps) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const run = (action: () => Promise<void> | void) => async () => {
    if (busyRef.current) return; // one action at a time: no double taps
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Screen testID="route-error">
      <View
        style={styles.card}
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
        testID="route-error-card"
      >
        <View style={styles.iconWrap}>
          <Icon icon={TriangleAlert} size={28} color="warning" />
        </View>
        <Text variant="heading.md" align="center" accessibilityRole="header">
          {ERROR_FALLBACK_COPY.title}
        </Text>
        <Text variant="body.md" color="textSecondary" align="center" style={styles.message}>
          {ERROR_FALLBACK_COPY.message}
        </Text>
        {showDetails ? (
          <View style={styles.details} testID="route-error-details">
            <Text variant="body.sm" color="textSecondary" selectable>
              {error.message || error.name}
            </Text>
          </View>
        ) : null}
        <View style={styles.actions}>
          <Button
            label={ERROR_FALLBACK_COPY.retry}
            onPress={run(onRetry)}
            disabled={busy}
            testID="route-error-retry"
          />
          <Button
            label={ERROR_FALLBACK_COPY.home}
            variant="secondary"
            onPress={run(onHome)}
            disabled={busy}
            testID="route-error-home"
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[8],
    paddingHorizontal: space[5],
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.warningBorder,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.warningTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[1],
  },
  message: { maxWidth: 320 },
  details: {
    alignSelf: 'stretch',
    padding: space[3],
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
  },
  actions: { alignSelf: 'stretch', gap: space[3], marginTop: space[2] },
});
