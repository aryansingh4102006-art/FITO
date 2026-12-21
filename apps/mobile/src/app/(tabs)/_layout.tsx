import { useRouter } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { ChartNoAxesCombined, CircleUserRound, House, UtensilsCrossed } from 'lucide-react-native';
import { type ColorValue } from 'react-native';
import { useSession } from '@/lib/auth/useSession';
import { colors } from '@/theme';
import { Icon, type IconComponent } from '@/ui';
import { FitoTabBar } from '@/features/navigation';
export { ErrorBoundary } from '@/features/errors';

function tabIcon(icon: IconComponent) {
  return function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return (
      <Icon
        icon={icon}
        size={24}
        rawColor={typeof color === 'string' ? color : colors.textMuted}
        strokeWidth={focused ? 2.25 : 1.75}
      />
    );
  };
}

export default function TabsLayout() {
  const router = useRouter();
  // Tabs show for onboarded accounts and the development preview; the scanner route is guarded
  // to accounts (app/_layout.tsx), so preview gets a disabled Scan tab rather than a dead end.
  const signedIn = useSession().status === 'signedIn';
  const onScan = signedIn ? () => router.push('/scan/food') : undefined;
  return (
    <Tabs
      tabBar={(props) => <FitoTabBar {...props} onScan={onScan} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarIcon: tabIcon(House), tabBarButtonTestID: 'tab-home' }}
      />
      <Tabs.Screen
        name="nutrition"
        options={{
          title: 'Nutrition',
          tabBarIcon: tabIcon(UtensilsCrossed),
          tabBarButtonTestID: 'tab-nutrition',
        }}
      />
      {/* Off the bar (Scan takes its place) but still a route: Home's workout card and "Train"
          link, Progress, and every workout screen's back fallback open /train. */}
      <Tabs.Screen name="train" options={{ title: 'Train', href: null }} />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progress',
          tabBarIcon: tabIcon(ChartNoAxesCombined),
          tabBarButtonTestID: 'tab-progress',
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: tabIcon(CircleUserRound),
          tabBarButtonTestID: 'tab-profile',
        }}
      />
    </Tabs>
  );
}
