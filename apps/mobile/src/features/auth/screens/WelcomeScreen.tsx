import { router } from 'expo-router';
import { Dumbbell, ShieldCheck, TrendingUp } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { session } from '@/lib/auth/session';
import { colors, radius, space } from '@/theme';
import { Button, Card, Icon, Text, type IconComponent } from '@/ui';
import { AuthScreen, FormBanner } from '../components/AuthScreen';

const POINTS: { icon: IconComponent; title: string; body: string }[] = [
  {
    icon: Dumbbell,
    title: 'Train with a plan',
    body: 'Log sets, reps and load, and watch your strength climb.',
  },
  {
    icon: TrendingUp,
    title: 'See real progress',
    body: 'Nutrition, body weight and training trends in one place.',
  },
  {
    icon: ShieldCheck,
    title: 'Your data stays yours',
    body: 'Never sold, never used for ads. Export or delete it anytime.',
  },
];

export function WelcomeScreen({ notice }: { notice?: string }) {
  return (
    <AuthScreen
      eyebrow="FITO"
      title="Build the body you train for"
      subtitle="Training, nutrition and progress, tracked properly."
      testID="welcome-screen"
      footer={
        __DEV__ ? (
          <Button
            label="Explore with preview data (development only)"
            variant="ghost"
            onPress={() => session.enterPreview()}
            testID="welcome-preview"
          />
        ) : null
      }
    >
      {notice ? <FormBanner tone="error" message={notice} /> : null}
      <Card>
        <View style={styles.points}>
          {POINTS.map((point) => (
            <View key={point.title} style={styles.point}>
              <View style={styles.pointIcon}>
                <Icon icon={point.icon} size={20} color="primary" />
              </View>
              <View style={styles.pointText}>
                <Text variant="heading.sm">{point.title}</Text>
                <Text variant="body.md" color="textSecondary">
                  {point.body}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </Card>
      <Button
        label="Create account"
        size="lg"
        onPress={() => router.push('/sign-up')}
        testID="welcome-sign-up"
      />
      <Button
        label="I already have an account"
        variant="secondary"
        size="lg"
        onPress={() => router.push('/sign-in')}
        testID="welcome-sign-in"
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  points: { gap: space[5] },
  point: { flexDirection: 'row', gap: space[4] },
  pointIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointText: { flex: 1, gap: space[1] },
});
