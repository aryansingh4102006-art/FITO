import { router } from 'expo-router';
import { RefreshCw } from 'lucide-react-native';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { meStore, useMe } from '@/lib/account/me';
import { colors, space } from '@/theme';
import { Button, Screen, Text } from '@/ui';
import { draftFromMe } from '../draft';
import { OnboardingScreen } from './OnboardingScreen';

const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

/** Change saved onboarding answers. Saving recalculates today's targets on the server. */
export function EditProfileScreen() {
  const me = useMe();

  useEffect(() => {
    if (me.status === 'idle') void meStore.load();
  }, [me.status]);

  if (me.status === 'ready') {
    return <OnboardingScreen mode="edit" initial={draftFromMe(me.me)} onClose={close} />;
  }
  return (
    <Screen scroll={false} testID="edit-profile-loading">
      <View style={styles.center}>
        {me.status === 'error' ? (
          <>
            <Text variant="body.md" color="textSecondary" align="center">
              {me.message}
            </Text>
            <Button
              label="Try again"
              variant="secondary"
              leftIcon={RefreshCw}
              onPress={() => void meStore.load()}
            />
            <Button label="Close" variant="ghost" onPress={close} />
          </>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[4] },
});
