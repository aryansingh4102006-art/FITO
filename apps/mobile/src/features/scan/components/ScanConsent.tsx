import { Camera, EyeOff, ShieldCheck, Sparkles, X } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LegalLink } from '@/features/legal';
import { colors, radius, space } from '@/theme';
import { Button, Card, Icon, PressableScale, Text, type IconComponent } from '@/ui';

export interface ScanConsentProps {
  onAllow: () => void;
  onClose: () => void;
  saving: boolean;
  error: string | null;
}

/**
 * Asked once, before the first scan (ARCHITECTURE.md §8): what happens to a meal photo, in plain
 * words. The answer is stored as `consents.aiFoodPhotos` and can be withdrawn in Profile.
 */
export function ScanConsent({ onAllow, onClose, saving, error }: ScanConsentProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + space[3], paddingBottom: insets.bottom + space[5] },
      ]}
      testID="scan-consent"
    >
      <View style={styles.top}>
        <PressableScale
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          style={styles.close}
        >
          <Icon icon={X} size={20} />
        </PressableScale>
      </View>
      <View style={styles.body}>
        <View style={styles.badge}>
          <Icon icon={Sparkles} size={28} color="primary" />
        </View>
        <Text variant="display.lg">Scan meals with AI</Text>
        <Text variant="body.lg" color="textSecondary">
          Take a photo and FITO estimates each food, its portion and its nutrition. You review
          everything before it is saved.
        </Text>
        <Card>
          <View style={styles.points}>
            <Point
              icon={Camera}
              title="Your photo is analysed by AI"
              text="It is sent securely to FITO's AI provider (Google Gemini) to identify the food."
            />
            <Point
              icon={EyeOff}
              title="Not kept"
              text="FITO does not store your meal photos, and asks the provider not to keep them."
            />
            <Point
              icon={ShieldCheck}
              title="Estimates, not medical advice"
              text="Portions and oil are hard to see. Check the numbers, and change them if needed."
            />
          </View>
        </Card>
        <LegalLink document="ai-food-scan-consent" label="Read the full consent" />
      </View>
      <View style={styles.actions}>
        {error ? (
          <Text variant="body.sm" color="danger" testID="scan-consent-error">
            {error}
          </Text>
        ) : null}
        <Button
          label="Allow and continue"
          size="lg"
          loading={saving}
          onPress={onAllow}
          testID="scan-consent-allow"
        />
        <Button label="Not now" variant="ghost" onPress={onClose} testID="scan-consent-decline" />
        <Text variant="body.sm" color="textMuted" align="center">
          You can withdraw this any time in Profile.
        </Text>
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
      <View style={styles.pointText}>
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
  body: { flex: 1, justifyContent: 'center', gap: space[4] },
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
  pointText: { flex: 1, gap: 2 },
  actions: { gap: space[2] },
});
