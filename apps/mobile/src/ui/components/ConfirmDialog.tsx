/**
 * A themed confirmation dialog for actions that delete data, in place of the system Alert
 * (which renders as a plain white dialog on Android). Dark card on a near-black scrim, an amber
 * warning icon, Cancel (outlined) and a distinct amber confirm action.
 *
 * Cancel, the Android Back button and a tap outside the card all cancel. The text scrolls when
 * large accessibility text makes it taller than the screen, and the buttons wrap onto two lines.
 */
import { TriangleAlert } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, Keyframe, useReducedMotion } from 'react-native-reanimated';
import { colors, radius, space, touchTarget } from '@/theme';
import { Icon, type IconComponent } from '../primitives/Icon';
import { Text } from '../primitives/Text';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  icon?: IconComponent;
  testID?: string;
}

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
  icon = TriangleAlert,
  testID = 'confirm-dialog',
}: ConfirmDialogProps) {
  const reduceMotion = useReducedMotion();
  if (!visible) return null;
  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
      testID={testID}
    >
      <Animated.View
        style={styles.scrim}
        entering={reduceMotion ? undefined : FadeIn.duration(160)}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessible={false}
          importantForAccessibility="no"
          testID={`${testID}-backdrop`}
        />
        <Animated.View
          style={styles.card}
          entering={reduceMotion ? undefined : cardEntering}
          accessibilityViewIsModal
          importantForAccessibility="yes"
        >
          <ScrollView contentContainerStyle={styles.body} bounces={false}>
            <View style={styles.iconTile}>
              <Icon icon={icon} size={24} color="warning" />
            </View>
            <Text variant="heading.md" accessibilityRole="header" testID={`${testID}-title`}>
              {title}
            </Text>
            <Text variant="body.md" color="textSecondary" testID={`${testID}-message`}>
              {message}
            </Text>
          </ScrollView>
          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              style={({ pressed }) => [styles.button, styles.cancel, pressed && styles.pressed]}
              testID={`${testID}-cancel`}
            >
              <Text variant="label.md" align="center">
                {cancelLabel}
              </Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              accessibilityHint="This deletes data and cannot be undone"
              style={({ pressed }) => [styles.button, styles.confirm, pressed && styles.pressed]}
              testID={`${testID}-confirm`}
            >
              <Text variant="label.md" color="onPrimary" align="center">
                {confirmLabel}
              </Text>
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
    borderColor: colors.warningBorder,
    padding: space[5],
    gap: space[5],
  },
  body: { gap: space[3] },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.warningTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[1],
  },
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
  confirm: { backgroundColor: colors.warning },
  pressed: { opacity: 0.8 },
});
