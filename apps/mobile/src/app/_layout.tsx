import { useFonts } from 'expo-font';
import { DarkTheme, router, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { LaunchScreen } from '@/features/launch';
import { accountDeletion } from '@/lib/account/delete-account';
import { session } from '@/lib/auth/session';
import { useSession } from '@/lib/auth/useSession';
import { colors } from '@/theme';
import { fontAssets } from '@/theme/fonts';
export { ErrorBoundary } from '@/features/errors';

SplashScreen.preventAutoHideAsync().catch(() => {
  /* already hidden (e.g. fast refresh) */
});

/** How long a start-up may take before the launch screen is worth showing. */
const LAUNCH_GRACE_MS = 150;

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primary,
    background: colors.bg,
    card: colors.bgElevated,
    text: colors.textPrimary,
    border: colors.border,
    notification: colors.primary,
  },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const fontsReady = fontsLoaded || fontError !== null;
  const state = useSession();
  const loading = state.status === 'loading';
  const ready = fontsReady && !loading;

  // Launch sequence. The native splash stays up until fonts resolve. If the saved session is known
  // by then (or within a brief grace, which covers the secure-storage read of a signed-out start),
  // the app opens directly with no launch screen to flash. Otherwise the branded launch screen
  // takes over for the restore and fades out the moment it is done. Nothing waits on animations.
  const [launch, setLaunch] = useState<'pending' | 'showing' | 'done'>('pending');
  if (launch === 'pending' && fontsReady && !loading) setLaunch('done');
  useEffect(() => {
    if (!fontsReady || launch !== 'pending') return;
    const timer = setTimeout(() => setLaunch('showing'), LAUNCH_GRACE_MS);
    return () => clearTimeout(timer);
  }, [fontsReady, launch]);
  const finishLaunch = useCallback(() => setLaunch('done'), []);

  useEffect(() => {
    void session.bootstrap();
    // Finishes the on-phone clean-up of an account deletion the server confirmed earlier.
    void accountDeletion.reconcile();
    // And again when the app comes back to the foreground (at most every few minutes).
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void accountDeletion.reconcileIfDue();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (launch !== 'pending') SplashScreen.hideAsync().catch(() => undefined);
  }, [launch]);

  // Prompt an unverified account to confirm its email once per app launch, once it is in the
  // app (after onboarding, so the prompt never interrupts it). Waits for the guarded screens.
  const prompted = useRef<string | null>(null);
  const unverifiedId =
    state.status === 'signedIn' && state.user.onboardingCompleted && !state.user.emailVerified
      ? state.user.id
      : null;
  useEffect(() => {
    if (!ready || !unverifiedId || prompted.current === unverifiedId) return;
    prompted.current = unverifiedId;
    const timer = setTimeout(() => router.push('/verify-email'), 0);
    return () => clearTimeout(timer);
  }, [ready, unverifiedId]);

  // Native splash until fonts resolve (system font on error).
  if (launch === 'pending') return null;

  const signedIn = state.status === 'signedIn';
  const onboarded = signedIn && state.user.onboardingCompleted;
  const inApp = onboarded || state.status === 'preview';

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style="light" />
      {/* No screen is mounted until the saved session has been restored or ruled out, so the
          right one appears first. The launch screen covers that wait, in a fixed position so it
          fades out over the first screen instead of remounting. */}
      {!loading && (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Protected guard={inApp}>
            <Stack.Screen name="(tabs)" />
            {/* The exercise library is bundled with the app, so it also works in preview mode. */}
            <Stack.Screen name="training/exercises" />
            <Stack.Screen name="training/exercise/[id]" />
          </Stack.Protected>
          <Stack.Protected guard={onboarded}>
            <Stack.Screen
              name="edit-profile"
              options={{ presentation: 'modal', gestureEnabled: false }}
            />
            <Stack.Screen name="delete-account" options={{ gestureEnabled: false }} />
            <Stack.Screen name="training/plans" />
            <Stack.Screen name="training/plan/[id]" />
            <Stack.Screen name="training/history" />
            <Stack.Screen name="training/workout/[id]" />
            <Stack.Screen
              name="progress/log"
              options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
            />
            <Stack.Screen name="progress/measurements" />
            <Stack.Screen name="progress/goal" />
            <Stack.Screen name="progress/achievements" />
            <Stack.Screen name="progress/strength" />
            <Stack.Screen name="progress/photos" />
            <Stack.Screen name="progress/photo/[id]" />
            <Stack.Screen name="progress/compare" />
            <Stack.Screen name="progress/body-scans" />
            <Stack.Screen name="progress/body-scan/[id]" />
            <Stack.Screen
              name="training/session"
              options={{
                presentation: 'fullScreenModal',
                animation: 'slide_from_bottom',
                gestureEnabled: false,
                contentStyle: { backgroundColor: colors.bg },
              }}
            />
            <Stack.Screen name="food/search" />
            <Stack.Screen name="food/item" />
            <Stack.Screen name="food/entry" />
            <Stack.Screen name="food/custom" />
            <Stack.Screen
              name="scan/food"
              options={{
                presentation: 'fullScreenModal',
                animation: 'slide_from_bottom',
                contentStyle: { backgroundColor: colors.bg },
              }}
            />
            <Stack.Screen
              name="scan/body"
              options={{
                presentation: 'fullScreenModal',
                animation: 'slide_from_bottom',
                gestureEnabled: false,
                contentStyle: { backgroundColor: colors.bg },
              }}
            />
          </Stack.Protected>
          <Stack.Protected guard={signedIn && !onboarded}>
            <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
          </Stack.Protected>
          <Stack.Protected guard={signedIn || state.status === 'preview'}>
            <Stack.Screen name="verify-email" options={{ presentation: 'modal' }} />
          </Stack.Protected>
          <Stack.Protected guard={state.status === 'signedOut'}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard={state.status === 'unreachable'}>
            <Stack.Screen name="session-unavailable" />
          </Stack.Protected>
          {/* Legal documents open in every state: from sign-up (signed out), from consent
              prompts in full-screen scanners (hence a modal above them) and from Profile. */}
          <Stack.Screen name="legal/[id]" options={{ presentation: 'modal' }} />
        </Stack>
      )}
      {(launch === 'showing' || loading) && (
        <LaunchScreen exiting={!loading} onExited={finishLaunch} />
      )}
    </ThemeProvider>
  );
}
