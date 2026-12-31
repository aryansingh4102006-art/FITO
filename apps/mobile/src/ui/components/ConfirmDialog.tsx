/**
 * A themed confirmation dialog, in place of the system Alert (which renders as a plain white
 * dialog on Android). Dark card on a near-black scrim, an icon tile, Cancel (outlined) and a
 * filled confirm action:
 * - `tone="destructive"` (the default): amber warning border, icon and confirm button, for
 *   actions that delete data.
 * - `tone="default"`: lime, for confirmations that delete nothing.
 *
 * Cancel, the Android Back button and a tap outside the card all cancel, except while busy. The
 * text scrolls when large accessibility text makes it taller than the screen, and the buttons wrap
 * onto two lines.
 *
 * Busy and repeated taps: a confirm press is handled once. If `onConfirm` returns a promise, the
 * dialog is busy (spinner; buttons, Back and the backdrop do nothing) until it settles, then
 * accepts presses again; a rejected promise clears busy too, and the caller handles its error.
 * A synchronous `onConfirm` should close the dialog; further presses are ignored for a short time
 * in case it does not. `busy` lets the parent hold the busy state itself.
 */
import { CircleHelp, TriangleAlert } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, Keyframe, useReducedMotion } from 'react-native-reanimated';
import { colors, radius, space, touchTarget } from '@/theme';
import { Icon, type IconComponent } from '../primitives/Icon';
import { Text } from '../primitives/Text';

export type ConfirmTone = 'destructive' | 'default';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  /**
   * Called once per confirm press. Any return value is accepted (as with the original
   * `() => void`); a promise keeps the dialog busy until it settles.
   */
  onConfirm: () => unknown;
  onCancel: () => void;
  /** 'destructive' (default) for actions that delete data; 'default' for other confirmations. */
  tone?: ConfirmTone;
  /** Held by the parent: spinner on confirm; buttons, Back and the backdrop do nothing. */
  busy?: boolean;
  /** Screen-reader hint on the confirm button. Destructive dialogs default to a deletion hint. */
  confirmHint?: string;
  icon?: IconComponent;
  testID?: string;
}

/** The hint every destructive dialog had before `confirmHint` existed. */
export const DESTRUCTIVE_CONFIRM_HINT = 'This deletes data and cannot be undone';

/** How long further presses are ignored after a synchronous confirm that left the dialog open. */
export const CONFIRM_REPEAT_GUARD_MS = 800;

const isPromiseLike = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as PromiseLike<unknown> | null)?.then === 'function';

const cardEntering = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.94 }] },
  100: { opacity: 1, transform: [{ scale: 1 }] },
}).duration(200);

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  tone = 'destructive',
  busy = false,
  confirmHint,
  icon,
  testID = 'confirm-dialog',
}: ConfirmDialogProps) {
  const reduceMotion = useReducedMotion();
  const [pending, setPending] = useState(false);
  // Synchronous, so a second tap in the same frame is ignored before any re-render.
  const handled = useRef(false);
  const mounted = useRef(true);
  const guardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearGuard = () => {
    if (guardTimer.current) clearTimeout(guardTimer.current);
    guardTimer.current = null;
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearGuard();
    };
  }, []);

  // Closing ends a synchronous confirm; a promise still running keeps its own guard.
  useEffect(() => {
    if (!visible && !pending) {
      clearGuard();
      handled.current = false;
    }
  }, [visible, pending]);

  const inactive = busy || pending;
  const destructive = tone === 'destructive';

  const confirm = () => {
    if (inactive || handled.current) return;
    handled.current = true;
    let result: unknown;
    try {
      result = onConfirm();
    } catch (error) {
      handled.current = false;
      throw error;
    }
    if (isPromiseLike(result)) {
      setPending(true);
      const settle = () => {
        handled.current = false;
        if (mounted.current) setPending(false);
      };
      // Both outcomes end busy. The rejection is the caller's to handle; it is not rethrown here.
      result.then(settle, settle);
    } else {
      clearGuard();
      guardTimer.current = setTimeout(() => {
        guardTimer.current = null;
        handled.current = false;
      }, CONFIRM_REPEAT_GUARD_MS);
    }
  };

  const cancel = () => {
    if (inactive) return;
    onCancel();
  };

  if (!visible) return null;
  const hint = confirmHint ?? (destructive ? DESTRUCTIVE_CONFIRM_HINT : undefined);
  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={cancel}
      testID={testID}
    >
      <Animated.View
        style={styles.scrim}
        entering={reduceMotion ? undefined : FadeIn.duration(160)}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={cancel}
          accessible={false}
          importantForAccessibility="no"
          testID={`${testID}-backdrop`}
        />
        <Animated.View
          style={[styles.card, destructive ? styles.cardDestructive : styles.cardDefault]}
          entering={reduceMotion ? undefined : cardEntering}
          accessibilityViewIsModal
          importantForAccessibility="yes"
          testID={`${testID}-card`}
        >
          <ScrollView contentContainerStyle={styles.body} bounces={false}>
            <View
              style={[styles.iconTile, destructive ? styles.tileDestructive : styles.tileDefault]}
            >
              <Icon
                icon={icon ?? (destructive ? TriangleAlert : CircleHelp)}
                size={24}
                color={destructive ? 'warning' : 'primary'}
              />
            </View>
            <Text variant="heading.md" accessibilityRole="header" testID={`${testID}-title`}>
              {title}
            </Text>
            {message ? (
              <Text variant="body.md" color="textSecondary" testID={`${testID}-message`}>
                {message}
              </Text>
            ) : null}
          </ScrollView>
          <View style={styles.actions}>
            <Pressable
              onPress={cancel}
              disabled={inactive}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              accessibilityState={{ disabled: inactive }}
              style={({ pressed }) => [
                styles.button,
                styles.cancel,
                pressed && styles.pressed,
                inactive && styles.inactive,
              ]}
              testID={`${testID}-cancel`}
            >
              <Text variant="label.md" align="center">
                {cancelLabel}
              </Text>
            </Pressable>
            <Pressable
              onPress={confirm}
              disabled={inactive}
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              accessibilityHint={hint}
              accessibilityState={{ disabled: inactive, busy: inactive }}
              style={({ pressed }) => [
                styles.button,
                destructive ? styles.confirmDestructive : styles.confirmDefault,
                pressed && styles.pressed,
              ]}
              testID={`${testID}-confirm`}
            >
              {inactive ? (
                <ActivityIndicator color={colors.onPrimary} testID={`${testID}-busy`} />
              ) : (
                <Text variant="label.md" color="onPrimary" align="center">
                  {confirmLabel}
                </Text>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space[5],
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '90%',
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: space[5],
    gap: space[5],
  },
  cardDestructive: { borderColor: colors.warningBorder },
  cardDefault: { borderColor: colors.primaryBorder },
  body: { gap: space[3] },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[1],
  },
  tileDestructive: { backgroundColor: colors.warningTint },
  tileDefault: { backgroundColor: colors.primaryTint },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  button: {
    flexGrow: 1,
    flexBasis: 120,
    minHeight: touchTarget,
    borderRadius: radius.md,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancel: { borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.bg },
  confirmDestructive: { backgroundColor: colors.warning },
  confirmDefault: { backgroundColor: colors.primary },
  pressed: { opacity: 0.8 },
  inactive: { opacity: 0.5 },
});
