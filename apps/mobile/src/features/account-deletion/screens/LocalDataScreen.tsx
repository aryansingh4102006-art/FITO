/**
 * "Remove this phone's local workout data", for a deletion this phone asked for that the server
 * has not confirmed (no answer, still pending, or the 30-day receipt has expired).
 *
 * This removes only the workouts saved on this phone for that account, and this phone's record
 * of the deletion request. It does not delete or change anything on FITO's server, and it never
 * says the account was deleted. It is only ever the user's explicit choice: FITO itself never
 * removes these files without the server's confirmation.
 */
import { RefreshCw, Smartphone, Trash2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AuthScreen, FormBanner } from '@/features/auth/components/AuthScreen';
import {
  accountDeletion,
  type AccountDeletion,
  type LocalDeletion,
} from '@/lib/account/delete-account';
import { formatLongDate } from '@/lib/dates';
import { colors, radius, space } from '@/theme';
import { Button, Card, ConfirmDialog, Icon, Text } from '@/ui';
import { describeLocalDeletion } from '../describe';
import { useLocalDeletions } from '../hooks';

export const LOCAL_DATA_MESSAGES = {
  removed:
    "This phone's workouts for that account were removed. This did not delete the account on FITO's server: if it still exists, sign in to delete it from Profile.",
  failed: "FITO couldn't remove the files. Nothing was changed. Try again.",
  notPending: 'There is nothing left to remove for that account.',
  signedIn: 'Sign out of that account first.',
  confirmed: "FITO's server confirmed the deletion, and this phone's workouts for it were removed.",
  stillWaiting: "FITO's server has not confirmed the deletion yet.",
} as const;

export function LocalDataScreen({ deletion = accountDeletion }: { deletion?: AccountDeletion }) {
  const { items: all, reload } = useLocalDeletions(deletion);
  // Only accounts not in use can have their local data removed (removeLocalData refuses the rest).
  const items = all?.filter((item) => !item.signedIn) ?? null;
  const [target, setTarget] = useState<LocalDeletion | null>(null);
  const [busy, setBusy] = useState<'remove' | 'check' | null>(null);
  /** Set synchronously, so a second tap before the next render starts nothing. */
  const running = useRef(false);
  const [banner, setBanner] = useState<{ tone: 'error' | 'success'; message: string } | null>(null);

  const remove = async (item: LocalDeletion) => {
    setTarget(null);
    if (running.current) return;
    running.current = true;
    setBusy('remove');
    setBanner(null);
    try {
      const result = await deletion.removeLocalData(item.userId);
      setBanner(
        result.status === 'removed'
          ? { tone: 'success', message: LOCAL_DATA_MESSAGES.removed }
          : result.status === 'failed'
            ? { tone: 'error', message: LOCAL_DATA_MESSAGES.failed }
            : result.status === 'signed-in'
              ? { tone: 'error', message: LOCAL_DATA_MESSAGES.signedIn }
              : { tone: 'error', message: LOCAL_DATA_MESSAGES.notPending },
      );
    } finally {
      await reload();
      running.current = false;
      setBusy(null);
    }
  };

  const checkAgain = async () => {
    if (running.current) return;
    running.current = true;
    setBusy('check');
    setBanner(null);
    try {
      const { cleaned } = await deletion.reconcile();
      // Only the server's confirmation is reported as a deletion.
      setBanner(
        cleaned.length
          ? { tone: 'success', message: LOCAL_DATA_MESSAGES.confirmed }
          : { tone: 'error', message: LOCAL_DATA_MESSAGES.stillWaiting },
      );
    } finally {
      await reload();
      running.current = false;
      setBusy(null);
    }
  };

  return (
    <AuthScreen
      eyebrow="This phone"
      title="Workout data on this phone"
      subtitle="An account deletion requested on this phone has not been confirmed by FITO's server, so its workouts are still saved here."
      testID="local-data-screen"
    >
      {banner ? <FormBanner tone={banner.tone} message={banner.message} /> : null}

      {items === null ? null : items.length === 0 ? (
        <Text variant="body.md" color="textSecondary" testID="local-data-empty">
          No account deletion is waiting on this phone. There is nothing to remove.
        </Text>
      ) : (
        // Test IDs by position in the records' own order, never the account ID: Android exposes
        // test IDs to accessibility services.
        items.map((item, index) => (
          <Card key={item.userId}>
            <View style={styles.body} testID={`local-data-item-${index}`}>
              <View style={styles.titleRow}>
                <View style={styles.tile}>
                  <Icon icon={Smartphone} size={20} color="warning" />
                </View>
                <Text variant="heading.sm" style={styles.flex}>
                  {`Deletion requested ${formatLongDate(new Date(item.requestedAt))}`}
                </Text>
              </View>
              <Text variant="body.md" color="textSecondary">
                {describeLocalDeletion(item)}
              </Text>
              <Button
                label="Remove this phone's local workout data"
                variant="secondary"
                leftIcon={Trash2}
                loading={busy === 'remove'}
                disabled={busy !== null}
                onPress={() => setTarget(item)}
                accessibilityHint="Only this phone's workouts. It does not delete your FITO account."
                testID={`local-data-remove-${index}`}
              />
            </View>
          </Card>
        ))
      )}

      {items?.length ? (
        <Button
          label="Check with FITO's server again"
          variant="ghost"
          leftIcon={RefreshCw}
          loading={busy === 'check'}
          disabled={busy !== null}
          onPress={() => void checkAgain()}
          testID="local-data-check"
        />
      ) : null}

      <ConfirmDialog
        visible={target !== null}
        title="Remove this phone's workout data?"
        message={
          "This deletes the workouts saved on this phone for that account, including any not yet uploaded, and FITO stops checking on the deletion. It does NOT delete your FITO account or anything on FITO's server. This cannot be undone."
        }
        confirmLabel="Remove from this phone"
        onConfirm={() => target && void remove(target)}
        onCancel={() => setTarget(null)}
        icon={Trash2}
        testID="local-data-dialog"
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3] },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  tile: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.warningTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
