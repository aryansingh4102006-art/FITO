/**
 * One optional privacy permission as its own card: what it allows, whether it is on (and since
 * when), and an ON/OFF switch. The switch always shows what the server last returned: a change
 * is sent, the knob shows a spinner, and only the server's answer moves it. Withdrawals that
 * delete data ask first, in FITO's themed `ConfirmDialog` (never the system Alert).
 */
import type { LegalDocumentId, MeResponse } from '@fito/shared';
import { CircleCheck, RefreshCw, TriangleAlert } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { LegalLink } from '@/features/legal';
import { meStore } from '@/lib/account/me';
import { describeError } from '@/lib/api/errors';
import { colors, radius, space } from '@/theme';
import { Button, Card, ConfirmDialog, Icon, Text, Toggle, type IconComponent } from '@/ui';

export interface WithdrawConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
}

export interface ConsentToggleCardProps {
  /** Short name, e.g. "AI food photo analysis". Also the switch's accessibility label. */
  title: string;
  icon: IconComponent;
  /** What turning it on allows, in plain words. */
  description: string;
  /** The server's current record: null when off. */
  consent: { grantedAt: string } | null;
  /** Sends the change; resolves with the updated profile from the server. */
  update: (granted: boolean) => Promise<MeResponse>;
  /** Shown before a withdrawal that deletes data. */
  confirmWithdraw?: WithdrawConfirmation;
  /** After the server accepted the change (e.g. to refresh cached lists). */
  onChanged?: (granted: boolean) => void;
  successText: { on: string; off: string };
  /** The full consent text, readable before switching it on. */
  details?: LegalDocumentId;
  testID: string;
}

type Message = { kind: 'success'; text: string } | { kind: 'error'; text: string };

const SUCCESS_MS = 4000;

const sinceLabel = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function ConsentToggleCard({
  title,
  icon,
  description,
  consent,
  update,
  confirmWithdraw,
  onChanged,
  successText,
  details,
  testID,
}: ConsentToggleCardProps) {
  const reduceMotion = useReducedMotion();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  // The change last asked for, so "Try again" repeats exactly that.
  const [lastTarget, setLastTarget] = useState<boolean | null>(null);
  // The withdrawal warning is open: nothing has been sent yet.
  const [confirming, setConfirming] = useState(false);
  // Guards against a second tap before React re-renders with `pending`.
  const busy = useRef(false);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hide.current) clearTimeout(hide.current);
    },
    [],
  );

  const enabled = consent !== null;

  const send = async (granted: boolean) => {
    if (busy.current) return;
    busy.current = true;
    if (hide.current) clearTimeout(hide.current);
    setPending(true);
    setMessage(null);
    try {
      const me = await update(granted);
      meStore.commit(me);
      onChanged?.(granted);
      setMessage({ kind: 'success', text: granted ? successText.on : successText.off });
      hide.current = setTimeout(() => setMessage(null), SUCCESS_MS);
    } catch (error) {
      setMessage({ kind: 'error', text: describeError(error) });
    } finally {
      busy.current = false;
      setPending(false);
    }
  };
  const change = (granted: boolean) => {
    if (busy.current) return;
    setLastTarget(granted);
    if (!granted && confirmWithdraw) setConfirming(true);
    else void send(granted);
  };

  const entering = reduceMotion ? undefined : FadeIn.duration(180);
  const exiting = reduceMotion ? undefined : FadeOut.duration(180);

  return (
    <Card testID={testID}>
      <View style={styles.row}>
        <View style={[styles.icon, enabled && styles.iconOn]}>
          <Icon icon={icon} size={18} color={enabled ? 'primary' : 'textMuted'} />
        </View>
        <View style={styles.text}>
          <Text variant="label.md">{title}</Text>
          <Text
            variant="label.sm"
            color={enabled ? 'primary' : 'textMuted'}
            testID={`${testID}-status`}
          >
            {pending ? 'Saving…' : enabled ? `On since ${sinceLabel(consent.grantedAt)}` : 'Off'}
          </Text>
        </View>
        <Toggle
          value={enabled}
          onValueChange={change}
          busy={pending}
          accessibilityLabel={title}
          accessibilityHint={enabled ? 'Double tap to withdraw consent' : 'Double tap to allow'}
          testID={`${testID}-toggle`}
        />
      </View>
      <Text variant="body.sm" color="textSecondary" style={styles.description}>
        {description}
      </Text>
      {details ? (
        <LegalLink document={details} label="Read full details" testID={`${testID}-details`} />
      ) : null}
      {message ? (
        <Animated.View
          entering={entering}
          exiting={exiting}
          style={[styles.message, message.kind === 'error' ? styles.error : styles.success]}
          accessibilityLiveRegion="polite"
          testID={`${testID}-${message.kind}`}
        >
          <View style={styles.messageRow}>
            <Icon
              icon={message.kind === 'error' ? TriangleAlert : CircleCheck}
              size={16}
              color={message.kind === 'error' ? 'danger' : 'primary'}
            />
            <Text variant="body.sm" color="textPrimary" style={styles.flex}>
              {message.text}
            </Text>
          </View>
          {message.kind === 'error' && lastTarget !== null ? (
            <Button
              label="Try again"
              leftIcon={RefreshCw}
              variant="secondary"
              onPress={() => change(lastTarget)}
              testID={`${testID}-retry`}
            />
          ) : null}
        </Animated.View>
      ) : null}
      {confirmWithdraw ? (
        <ConfirmDialog
          visible={confirming}
          title={confirmWithdraw.title}
          message={confirmWithdraw.message}
          confirmLabel={confirmWithdraw.confirmLabel}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void send(false);
          }}
          testID={`${testID}-confirm`}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOn: { backgroundColor: colors.primaryTint },
  text: { flex: 1, gap: 2 },
  description: { marginTop: space[3] },
  message: {
    marginTop: space[3],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
    gap: space[3],
  },
  success: { borderColor: colors.primaryBorder, backgroundColor: colors.primaryTint },
  error: { borderColor: colors.danger, backgroundColor: colors.cardPressed },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  flex: { flex: 1 },
});
