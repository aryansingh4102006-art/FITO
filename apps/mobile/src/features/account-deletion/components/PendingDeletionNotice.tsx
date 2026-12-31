import { CircleCheck, ShieldCheck, Smartphone } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FormBanner } from '@/features/auth/components/AuthScreen';
import {
  accountDeletion,
  type AccountDeletion,
  type KeepAccountResult,
} from '@/lib/account/delete-account';
import { formatLongDate } from '@/lib/dates';
import { colors, radius, space } from '@/theme';
import { Button, Card, ConfirmDialog, Icon, Text } from '@/ui';
import { describeLocalDeletion, STATUS_CHECK_TIMING } from '../describe';
import { useLocalDeletions } from '../hooks';

/** Shown while signed in, where the local-data screen (signed out only) cannot be opened. */
export const SIGN_OUT_TO_REMOVE =
  "To remove this phone's copy of another account's workouts, sign out and use this notice on the welcome screen.";

/** For a deletion FITO's server confirmed while the app checked in the background. */
export const SETTLED_MESSAGE =
  "FITO's server confirmed this deletion, and that account's workouts have been removed from this phone.";

export const KEPT_MESSAGE =
  "FITO's server confirmed your account is active, so this phone no longer treats it as being deleted. Nothing on the server was changed. You can still delete it from Profile at any time.";

export const KEEP_DIALOG_MESSAGE =
  "FITO will check with its server, using your current sign-in, that this account is active. If it is, this phone stops treating it as being deleted and keeps its workouts. Nothing on FITO's server is changed. Signing in alone never does this.";

/** What the card says after Keep my account; null when nothing needs saying. */
function describeKeep(
  result: KeepAccountResult,
): { tone: 'error' | 'success'; message: string } | null {
  switch (result.status) {
    case 'kept':
      return { tone: 'success', message: KEPT_MESSAGE };
    case 'not-confirmed':
      return { tone: 'error', message: result.message };
    case 'not-pending':
    case 'signed-out':
      return null; // the list reloads and shows the current state
  }
}

const requested = (iso: string) => `Deletion requested ${formatLongDate(new Date(iso))}`;

/**
 * While this phone holds workouts of an account whose deletion is not finished here: each request
 * with what the server last said. On the welcome screen (`onOpen`) it leads to the local-data
 * screen; in Profile it stays while signed in, so signing in never hides a request. Removes
 * nothing by itself. A request leaves it only once its clean-up is done or the user removed the
 * data; one the server confirmed in the background is then shown as a success instead.
 */
export function PendingDeletionNotice({
  onOpen,
  deletion,
}: {
  onOpen?: () => void;
  deletion?: AccountDeletion;
}) {
  const { items, settled, reload } = useLocalDeletions(deletion);
  const [confirming, setConfirming] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'error' | 'success'; message: string } | null>(null);
  const running = useRef(false); // synchronous: a second tap in the same frame is ignored

  const keep = async () => {
    setConfirming(false);
    if (running.current) return;
    running.current = true;
    setKeeping(true);
    setBanner(null);
    try {
      setBanner(describeKeep(await (deletion ?? accountDeletion).keepAccount()));
    } finally {
      await reload();
      running.current = false;
      setKeeping(false);
    }
  };

  if (items === null) return null;
  const others = items.some((item) => !item.signedIn);
  const own = items.some((item) => item.signedIn && item.serverStatus !== 'deleted');
  return (
    <>
      {banner ? <FormBanner tone={banner.tone} message={banner.message} /> : null}
      {settled.length ? (
        <Card>
          <View
            style={styles.body}
            accessibilityLiveRegion="polite"
            testID="deletion-confirmed-notice"
          >
            <View style={styles.titleRow}>
              <View style={[styles.tile, styles.successTile]}>
                <Icon icon={CircleCheck} size={20} color="secondary" />
              </View>
              <Text variant="heading.sm" style={styles.flex}>
                Account deletion confirmed
              </Text>
            </View>
            {/* Test IDs by position (the list order is the records' own), never the account ID:
                Android exposes test IDs to accessibility services. */}
            {settled.map((item, index) => (
              <View
                key={item.userId}
                style={styles.item}
                accessible
                testID={`deletion-confirmed-item-${index}`}
              >
                <Text variant="label.md">{requested(item.requestedAt)}</Text>
                <Text variant="body.md" color="textSecondary">
                  {SETTLED_MESSAGE}
                </Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}
      {items.length ? (
        <Card>
          <View style={styles.body} testID="pending-deletion-notice">
            <View style={styles.titleRow}>
              <View style={styles.tile}>
                <Icon icon={Smartphone} size={20} color="warning" />
              </View>
              <Text variant="heading.sm" style={styles.flex}>
                Account deletion not confirmed
              </Text>
            </View>
            {items.map((item, index) => (
              <View
                key={item.userId}
                style={styles.item}
                accessible
                testID={`pending-deletion-item-${index}`}
              >
                <Text variant="label.md">{requested(item.requestedAt)}</Text>
                <Text variant="body.md" color="textSecondary">
                  {describeLocalDeletion(item)}
                </Text>
              </View>
            ))}
            <Text variant="body.sm" color="textSecondary">
              {STATUS_CHECK_TIMING}
            </Text>
            {own ? (
              <Button
                label="Keep my account"
                variant="ghost"
                leftIcon={ShieldCheck}
                loading={keeping}
                disabled={keeping}
                onPress={() => setConfirming(true)}
                accessibilityHint="Checks with FITO's server that your account is active. Signing in alone does not do this."
                testID="pending-deletion-keep"
              />
            ) : null}
            {onOpen && others ? (
              <Button
                label="Remove this phone's local workout data"
                variant="secondary"
                onPress={onOpen}
                testID="pending-deletion-open"
              />
            ) : null}
            {!onOpen && others ? (
              <Text variant="body.sm" color="textSecondary">
                {SIGN_OUT_TO_REMOVE}
              </Text>
            ) : null}
          </View>
        </Card>
      ) : null}
      <ConfirmDialog
        visible={confirming}
        title="Keep your FITO account?"
        message={KEEP_DIALOG_MESSAGE}
        confirmLabel="Keep my account"
        onConfirm={() => void keep()}
        onCancel={() => setConfirming(false)}
        icon={ShieldCheck}
        testID="pending-deletion-keep-dialog"
      />
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3] },
  item: { gap: space[1] },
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
  successTile: { backgroundColor: colors.secondaryTint },
});
