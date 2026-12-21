import { RefreshCw, WifiOff } from 'lucide-react-native';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors, space } from '@/theme';
import { Button, Card, Icon, Text } from '@/ui';

export function LoadingCard({ label, testID }: { label: string; testID?: string }) {
  return (
    <Card testID={testID}>
      <View style={styles.row} accessibilityRole="progressbar" accessibilityLabel={label}>
        <ActivityIndicator color={colors.primary} />
        <Text variant="body.md" color="textSecondary">
          {label}
        </Text>
      </View>
    </Card>
  );
}

/** A failed load. Offline gets its own wording: logged workouts are safe on the phone. */
export function ErrorCard({
  message,
  offline,
  onRetry,
  offlineMessage = 'Connect to the internet to see your latest training. Workouts you log are saved on this phone and upload later.',
  testID,
}: {
  message: string;
  offline: boolean;
  onRetry: () => void;
  /** What still works offline, for this screen. */
  offlineMessage?: string;
  testID?: string;
}) {
  return (
    <Card testID={testID}>
      <View style={styles.body}>
        <View style={styles.row}>
          <Icon
            icon={offline ? WifiOff : RefreshCw}
            size={20}
            color={offline ? 'warning' : 'textSecondary'}
          />
          <Text variant="label.md" style={styles.flex}>
            {offline ? "You're offline" : "Couldn't load this"}
          </Text>
        </View>
        <Text variant="body.sm" color="textSecondary">
          {offline ? offlineMessage : message}
        </Text>
        <Button
          label="Try again"
          variant="secondary"
          leftIcon={RefreshCw}
          onPress={onRetry}
          testID={testID ? `${testID}-retry` : undefined}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  body: { gap: space[3] },
  flex: { flex: 1 },
});
