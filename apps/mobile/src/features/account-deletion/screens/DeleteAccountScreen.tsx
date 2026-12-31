/**
 * Profile → Delete account. Explains what is deleted, warns about workouts not yet uploaded,
 * asks for the password and the typed DELETE, then a final themed confirmation.
 *
 * Success is shown only for a deletion the server confirmed. Every other outcome keeps the
 * user's data on this phone. When the server has ended the session (a 503, or an answer lost
 * after the deletion started), the app signs out and the welcome screen explains what happened
 * and offers to remove this phone's workout data.
 */
import { DELETE_ACCOUNT_CONFIRMATION } from '@fito/shared';
import { CircleCheck, FileText, Trash2, TriangleAlert } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormBanner } from '@/features/auth/components/AuthScreen';
import { StackHeader } from '@/features/training/components/StackHeader';
import {
  accountDeletion,
  type AccountDeletion,
  type DeleteAccountResult,
} from '@/lib/account/delete-account';
import { unsyncedWorkouts, useActiveWorkout } from '@/lib/training/active-workout';
import { colors, layout, radius, space } from '@/theme';
import { Button, Card, Checkbox, ConfirmDialog, Icon, Text, TextField } from '@/ui';
import { describeDeleteResult, SCREEN_MESSAGES, type DeleteOutcomeView } from '../describe';

export const DELETED_ITEMS = [
  'Your profile, goals and consents',
  'Food diary, custom foods, favourites and food scans',
  'Workouts, plans and personal records',
  'Body measurements, progress photos and body scan results',
  'Nutrition targets, AI request records and sign-in sessions',
];

export interface DeleteAccountScreenProps {
  onBack: () => void;
  onOpenPolicy: () => void;
  deletion?: AccountDeletion;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function DeleteAccountScreen({
  onBack,
  onOpenPolicy,
  deletion = accountDeletion,
}: DeleteAccountScreenProps) {
  const insets = useSafeAreaInsets();
  const workouts = useActiveWorkout();
  const unsynced = unsyncedWorkouts(workouts);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  /** The DELETE field is being typed in and should stay above the Android keyboard. */
  const revealConfirm = useRef(false);

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  /** How many unsynced workouts the user agreed to lose (0 until the box is ticked). */
  const [ticked, setAcknowledged] = useState(0);
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; unsynced?: string }>(
    {},
  );
  const [dialog, setDialog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<DeleteOutcomeView | null>(null);
  const inFlight = useRef(false);

  // Android draws the app edge to edge, so the window no longer shrinks for the keyboard and the
  // DELETE field, the last on a long form, ended up under it. The KeyboardAvoidingView now pads
  // the screen above the keyboard on Android too. When the keyboard opens for the DELETE field,
  // the form is scrolled to its end, and again once the padding has shrunk the scroll area
  // (onLayout), so the field and the buttons below it are in view. iOS is unchanged.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      if (!confirmRef.current?.isFocused()) return;
      revealConfirm.current = true;
      scrollRef.current?.scrollToEnd({ animated: true });
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      revealConfirm.current = false;
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  const unsyncedTotal = unsynced.status === 'known' ? unsynced.total : 0;
  // A workout that became unsynced after the box was ticked needs a new acknowledgement.
  const acknowledged = ticked >= unsyncedTotal ? ticked : 0;

  // While the request runs, Android Back stays on this screen: leaving would hide the outcome.
  useEffect(() => {
    if (!submitting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [submitting]);
  const leave = () => {
    if (!inFlight.current) onBack();
  };

  if (outcome?.kind === 'deleted') return <DeletedView localCleanup={outcome.localCleanup} />;

  const review = () => {
    const next: typeof errors = {};
    if (!password) next.password = 'Enter your password.';
    if (confirm !== DELETE_ACCOUNT_CONFIRMATION)
      next.confirm = `Type ${DELETE_ACCOUNT_CONFIRMATION} in capital letters to confirm.`;
    if (unsyncedTotal > acknowledged)
      next.unsynced = 'Confirm that you understand these workouts will be lost.';
    setErrors(next);
    if (unsynced.status === 'checking') {
      setOutcome({ kind: 'banner', tone: 'info', message: SCREEN_MESSAGES.checking });
      return;
    }
    if (Object.keys(next).length === 0) setDialog(true);
  };

  const submit = async () => {
    setDialog(false);
    if (inFlight.current) return; // one request per press, whatever the timing of the taps
    inFlight.current = true;
    setSubmitting(true);
    setOutcome(null);
    let result: DeleteAccountResult;
    try {
      result = await deletion.deleteAccount({
        password,
        confirm,
        acknowledgedUnsynced: acknowledged,
      });
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
    const view = describeDeleteResult(result);
    if (view.kind === 'unsynced') {
      setAcknowledged(0);
      setErrors({ unsynced: SCREEN_MESSAGES.unsyncedAgain });
      setOutcome(null);
      return;
    }
    if (view.kind === 'banner' && view.clearPassword) setPassword('');
    setOutcome(view);
  };

  return (
    // The status-bar inset is on the container that does not scroll, so content never passes under
    // the status bar; the first element stays at inset + space[4].
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior="padding"
      testID="delete-account-screen"
    >
      <ScrollView
        ref={scrollRef}
        onLayout={() => {
          if (!revealConfirm.current) return;
          revealConfirm.current = false;
          scrollRef.current?.scrollToEnd({ animated: true });
        }}
        style={styles.root}
        testID="delete-account-scroll"
        contentContainerStyle={[
          styles.content,
          { paddingTop: space[4], paddingBottom: insets.bottom + space[8] },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <StackHeader eyebrow="Account" title="Delete account" onBack={leave} />

        <Card>
          <View style={styles.cardBody}>
            <View style={styles.titleRow}>
              <View style={styles.warningTile}>
                <Icon icon={TriangleAlert} size={20} color="warning" />
              </View>
              <Text variant="heading.sm" style={styles.flex}>
                This permanently deletes your FITO account
              </Text>
            </View>
            <Text variant="body.md" color="textSecondary">
              Deletion is immediate. There is no grace period, and the account cannot be restored.
              Everything linked to it is deleted from FITO&apos;s servers:
            </Text>
            <View style={styles.list} accessibilityRole="list">
              {DELETED_ITEMS.map((item) => (
                <View key={item} style={styles.listRow}>
                  <Text
                    variant="body.md"
                    color="textMuted"
                    accessible={false}
                    importantForAccessibility="no"
                  >
                    •
                  </Text>
                  <Text variant="body.md" style={styles.flex}>
                    {item}
                  </Text>
                </View>
              ))}
            </View>
            <Text variant="body.md" color="textSecondary">
              FITO checks that nothing is left before it confirms. Your sessions end on every
              device, and this phone signs out and removes this account&apos;s workouts.
            </Text>
            <Button
              label="What is kept, and for how long"
              variant="ghost"
              leftIcon={FileText}
              onPress={onOpenPolicy}
              testID="delete-policy"
            />
          </View>
        </Card>

        <UnsyncedCard
          unsynced={unsynced}
          acknowledged={acknowledged}
          onAcknowledge={(checked) => {
            setAcknowledged(checked ? unsyncedTotal : 0);
            setErrors((e) => ({ ...e, unsynced: undefined }));
          }}
          error={errors.unsynced}
        />

        {outcome?.kind === 'banner' ? (
          outcome.tone === 'error' ? (
            <FormBanner tone="error" message={outcome.message} />
          ) : (
            <InfoBanner message={outcome.message} />
          )
        ) : null}

        <View style={styles.form}>
          <TextField
            ref={passwordRef}
            label="Password"
            helper="Your password is checked again before anything is deleted."
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              setErrors((e) => ({ ...e, password: undefined }));
            }}
            error={errors.password}
            secure
            autoComplete="current-password"
            textContentType="password"
            autoCapitalize="none"
            editable={!submitting}
            returnKeyType="next"
            testID="delete-password"
          />
          <TextField
            ref={confirmRef}
            label={`Type ${DELETE_ACCOUNT_CONFIRMATION} to confirm`}
            value={confirm}
            onChangeText={(text) => {
              setConfirm(text);
              setErrors((e) => ({ ...e, confirm: undefined }));
            }}
            error={errors.confirm}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            editable={!submitting}
            returnKeyType="done"
            onSubmitEditing={review}
            testID="delete-confirm"
          />
        </View>

        {submitting ? (
          <View style={styles.progress} accessibilityLiveRegion="polite" testID="delete-progress">
            <ActivityIndicator color={colors.warning} />
            <Text variant="body.md" color="textSecondary" style={styles.flex}>
              Deleting your account. This can take up to a minute: keep FITO open.
            </Text>
          </View>
        ) : null}

        <Button
          label="Delete account permanently"
          variant="secondary"
          size="lg"
          leftIcon={Trash2}
          loading={submitting}
          onPress={review}
          accessibilityHint="Asks you to confirm once more before deleting"
          testID="delete-submit"
        />
        <Button
          label="Keep my account"
          variant="ghost"
          onPress={leave}
          disabled={submitting}
          testID="delete-cancel"
        />
      </ScrollView>

      <ConfirmDialog
        visible={dialog}
        title="Delete your FITO account?"
        message="Your account and everything linked to it will be deleted permanently. This cannot be undone."
        confirmLabel="Delete account"
        cancelLabel="Keep account"
        onConfirm={() => void submit()}
        onCancel={() => setDialog(false)}
        icon={Trash2}
        testID="delete-dialog"
      />
    </KeyboardAvoidingView>
  );
}

function UnsyncedCard({
  unsynced,
  acknowledged,
  onAcknowledge,
  error,
}: {
  unsynced: ReturnType<typeof unsyncedWorkouts>;
  acknowledged: number;
  onAcknowledge: (checked: boolean) => void;
  error?: string;
}) {
  if (unsynced.status === 'checking')
    return (
      <View style={styles.progress} testID="delete-unsynced-checking">
        <ActivityIndicator color={colors.primary} />
        <Text variant="body.md" color="textSecondary" style={styles.flex}>
          Checking this phone for workouts not yet uploaded…
        </Text>
      </View>
    );
  if (unsynced.total === 0) return null;
  const parts = [
    unsynced.inProgress ? 'a workout in progress' : null,
    unsynced.queued ? `${plural(unsynced.queued, 'finished workout')} waiting to upload` : null,
  ].filter(Boolean);
  return (
    <Card>
      <View style={styles.cardBody} testID="delete-unsynced">
        <View style={styles.titleRow}>
          <View style={styles.warningTile}>
            <Icon icon={TriangleAlert} size={20} color="warning" />
          </View>
          <Text variant="heading.sm" style={styles.flex}>
            {`${plural(unsynced.total, 'workout')} not on FITO's server yet`}
          </Text>
        </View>
        <Text variant="body.md" color="textSecondary">
          {`This phone has ${parts.join(' and ')}. ${unsynced.total === 1 ? 'It has' : 'They have'} not been uploaded, so deleting your account loses ${unsynced.total === 1 ? 'it' : 'them'} for good. To keep ${unsynced.total === 1 ? 'it' : 'them'}, go back, finish and upload first.`}
        </Text>
        <Checkbox
          checked={acknowledged >= unsynced.total}
          onChange={onAcknowledge}
          label={`I understand ${unsynced.total === 1 ? 'this workout' : `these ${unsynced.total} workouts`} will be lost`}
          error={error}
          testID="delete-unsynced-ack"
        />
      </View>
    </Card>
  );
}

function InfoBanner({ message }: { message: string }) {
  return (
    <View style={styles.info} accessibilityLiveRegion="polite" testID="delete-info">
      <Text variant="body.md" style={styles.flex}>
        {message}
      </Text>
    </View>
  );
}

function DeletedView({ localCleanup }: { localCleanup: 'complete' | 'incomplete' }) {
  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.centred}
      accessibilityLiveRegion="polite"
      testID="delete-success"
    >
      <View style={styles.successTile}>
        <Icon icon={CircleCheck} size={28} color="secondary" />
      </View>
      <Text variant="heading.lg" align="center" accessibilityRole="header">
        Your FITO account has been deleted
      </Text>
      <Text variant="body.md" color="textSecondary" align="center">
        {localCleanup === 'complete'
          ? "FITO's server confirmed that nothing of your account is left, and this phone's copy of your workouts is gone."
          : "FITO's server confirmed that nothing of your account is left. Some workouts are still on this phone; FITO removes them automatically the next time it opens."}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: layout.screenPaddingX, gap: layout.cardGap },
  flex: { flex: 1 },
  cardBody: { gap: space[3] },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  warningTile: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.warningTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: space[1] },
  listRow: { flexDirection: 'row', gap: space[2] },
  form: { gap: space[5] },
  progress: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 48 },
  info: {
    flexDirection: 'row',
    padding: space[4],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  centred: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: layout.screenPaddingX,
    gap: space[4],
  },
  successTile: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.secondaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
