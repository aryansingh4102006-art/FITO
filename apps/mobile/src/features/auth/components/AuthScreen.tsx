import { CircleAlert, CircleCheck } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout, radius, space } from '@/theme';
import { Icon, Text } from '@/ui';

export interface AuthScreenProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  testID?: string;
}

/** Shared layout for the auth flow: brand eyebrow, title, form, footer; keyboard-aware. */
export function AuthScreen({
  eyebrow = 'FITO',
  title,
  subtitle,
  children,
  footer,
  testID,
}: AuthScreenProps) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID={testID}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space[10], paddingBottom: insets.bottom + space[8] },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text variant="label.sm" color="primary">
            {eyebrow}
          </Text>
          <Text variant="display.lg" accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? (
            <Text variant="body.lg" color="textSecondary">
              {subtitle}
            </Text>
          ) : null}
        </View>
        <View style={styles.form}>{children}</View>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** A form-level message. Errors are announced to screen readers when they appear. */
export function FormBanner({ tone, message }: { tone: 'error' | 'success'; message: string }) {
  const error = tone === 'error';
  return (
    <View
      style={[styles.banner, error ? styles.bannerError : styles.bannerSuccess]}
      accessibilityRole={error ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      testID={`form-${tone}`}
    >
      <Icon
        icon={error ? CircleAlert : CircleCheck}
        size={20}
        color={error ? 'danger' : 'secondary'}
      />
      <Text variant="body.md" style={styles.bannerText}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, paddingHorizontal: layout.screenPaddingX, gap: space[8] },
  header: { gap: space[2] },
  form: { gap: space[5] },
  footer: { gap: space[3], alignItems: 'center' },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[3],
    padding: space[4],
    borderRadius: radius.md,
    borderWidth: 1,
    backgroundColor: colors.card,
  },
  bannerError: { borderColor: colors.danger },
  bannerSuccess: { borderColor: colors.secondary },
  bannerText: { flex: 1 },
});
