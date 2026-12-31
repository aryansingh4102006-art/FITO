import { EyeOff, Lock, ShieldCheck, Sparkles, Undo2, X } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LegalLink } from '@/features/legal';
import { colors, radius, space } from '@/theme';
import { Button, Card, Icon, PressableScale, Text, type IconComponent } from '@/ui';

export interface BodyScanConsentProps {
  onAllow: () => void;
  onClose: () => void;
  saving: boolean;
  error: string | null;
}

/**
 * Asked before the first body scan. Separate from the food-photo consent and from the
 * progress-photo storage consent: agreeing here allows AI analysis only, never storage.
 */
export function BodyScanConsent({ onAllow, onClose, saving, error }: BodyScanConsentProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + space[3], paddingBottom: insets.bottom + space[5] },
      ]}
      testID="body-scan-consent"
    >
      <View style={styles.top}>
        <PressableScale
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          style={styles.close}
          testID="body-scan-consent-close"
        >
          <Icon icon={X} size={20} />
        </PressableScale>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.badge}>
          <Icon icon={Sparkles} size={28} color="primary" />
        </View>
        <Text variant="display.lg">AI body scan</Text>
        <Text variant="body.lg" color="textSecondary">
          Take front, side and back photos and get general observations to track over time: visible
          muscle development, posture where it can be seen, and areas to watch.
        </Text>
        <Card>
          <View style={styles.points}>
            <Point
              icon={Sparkles}
              title="Your photos are sent to AI"
              text="Up to three photos go securely through FITO's server to Google Gemini, which describes what it can see. Location data is removed first."
            />
            <Point
              icon={EyeOff}
              title="Not stored"
              text="FITO keeps only the written result, and asks the provider not to keep the photos. Keeping photos in your private timeline is a separate choice."
            />
            <Point
              icon={ShieldCheck}
              title="Observations, not measurements"
              text="Photos can't measure body fat, muscle mass or health. Any body-fat figure is a rough visual range, and nothing here is medical advice."
            />
            <Point
              icon={Undo2}
              title="Your choice"
              text="Withdraw any time in Profile. Unsaved results are deleted at once; saved results stay until you delete them."
            />
          </View>
        </Card>
        <View style={styles.note}>
          <Icon icon={Lock} size={16} color="textMuted" />
          <Text variant="body.sm" color="textMuted" style={styles.flex}>
            For adults only. Results are visible only to you.
          </Text>
        </View>
        <LegalLink document="ai-body-scan-consent" label="Read the full consent" />
      </ScrollView>
      <View style={styles.actions}>
        {error ? (
          <Text variant="body.sm" color="danger" testID="body-scan-consent-error">
            {error}
          </Text>
        ) : null}
        <Button
          label="Allow AI analysis"
          size="lg"
          loading={saving}
          onPress={onAllow}
          testID="body-scan-consent-allow"
        />
        <Button
          label="Not now"
          variant="ghost"
          onPress={onClose}
          testID="body-scan-consent-decline"
        />
      </View>
    </View>
  );
}

function Point({ icon, title, text }: { icon: IconComponent; title: string; text: string }) {
  return (
    <View style={styles.point}>
      <View style={styles.pointIcon}>
        <Icon icon={icon} size={18} color="primary" />
      </View>
      <View style={styles.flex}>
        <Text variant="label.md">{title}</Text>
        <Text variant="body.sm" color="textSecondary">
          {text}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space[5] },
  top: { flexDirection: 'row', justifyContent: 'flex-end' },
  close: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { gap: space[4], paddingVertical: space[4] },
  badge: {
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  points: { gap: space[4] },
  point: { flexDirection: 'row', gap: space[3] },
  pointIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1, gap: 2 },
  note: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  actions: { gap: space[2] },
});
