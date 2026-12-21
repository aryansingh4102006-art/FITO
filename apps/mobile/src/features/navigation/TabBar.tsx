import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from 'expo-router/js-tabs';
import { ScanLine } from 'lucide-react-native';
import { Fragment, use, useEffect, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { colors, fontFamily, radius, space } from '@/theme';
import { Icon, Text } from '@/ui';

/** Scan takes the third place, right after this tab: Home · Nutrition · Scan · Progress · Profile. */
const SCAN_AFTER = 'nutrition';

const BAR_HEIGHT = 60;

type TabOptions = BottomTabBarProps['descriptors'][string]['options'];

/** Tabs hidden with `href: null` (expo-router marks them `display: 'none'`) stay routable. */
export function isHiddenTab(options: TabOptions | undefined): boolean {
  const style = StyleSheet.flatten(options?.tabBarItemStyle as ViewStyle | undefined);
  return style?.display === 'none';
}

export interface FitoTabBarProps extends BottomTabBarProps {
  /** Opens the AI food scanner. Absent without an account: the Scan tab shows, disabled. */
  onScan?: () => void;
}

/**
 * FITO's bottom bar: Home, Nutrition, Scan, Progress and Profile as five equal tabs. Scan is not a
 * route of its own; it opens the scanner modal. Tab presses go through the navigator's own
 * `tabPress` event, exactly as in the stock bar.
 */
export function FitoTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  onScan,
}: FitoTabBarProps) {
  const keyboardShown = useKeyboardShown();
  const onHeightChange = use(BottomTabBarHeightCallbackContext);
  const handleLayout = (e: LayoutChangeEvent) => onHeightChange?.(e.nativeEvent.layout.height);

  const focusedOptions = descriptors[state.routes[state.index]?.key ?? '']?.options;
  if (focusedOptions?.tabBarHideOnKeyboard && keyboardShown) return null;

  return (
    <View
      style={[styles.bar, { paddingBottom: insets.bottom }]}
      onLayout={handleLayout}
      testID="tab-bar"
    >
      <View style={styles.row} role="tablist">
        {state.routes.map((route, index) => {
          const options = descriptors[route.key]?.options;
          if (isHiddenTab(options)) return null;
          const focused = index === state.index;
          const label = options?.title ?? route.name;
          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          const onLongPress = () => emitter.emit({ type: 'tabLongPress', target: route.key });
          return (
            <Fragment key={route.key}>
              <Pressable
                onPress={onPress}
                onLongPress={onLongPress}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
                testID={options?.tabBarButtonTestID}
                style={styles.tab}
              >
                {({ pressed }) => (
                  <TabContent
                    label={label}
                    active={focused}
                    pressed={pressed}
                    icon={(color) => options?.tabBarIcon?.({ focused, color, size: 24 }) ?? null}
                  />
                )}
              </Pressable>
              {route.name === SCAN_AFTER ? <ScanTab onScan={onScan} /> : null}
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Scan looks and sizes exactly like a tab. It never stays "selected": the scanner opens as a
 * full-screen modal over the tabs, so its lime state shows while pressed.
 */
function ScanTab({ onScan }: { onScan?: () => void }) {
  const disabled = !onScan;
  return (
    <Pressable
      onPress={onScan}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Scan"
      accessibilityHint={disabled ? 'Needs an account' : 'Opens the AI food scanner'}
      accessibilityState={{ disabled }}
      testID="tab-scan"
      style={[styles.tab, disabled && styles.disabled]}
    >
      {({ pressed }) => (
        <TabContent
          label="Scan"
          active={false}
          pressed={pressed}
          icon={(color) => (
            <Icon icon={ScanLine} size={24} rawColor={color} strokeWidth={pressed ? 2.25 : 1.75} />
          )}
        />
      )}
    </Pressable>
  );
}

function TabContent({
  label,
  active,
  pressed,
  icon,
}: {
  label: string;
  active: boolean;
  pressed: boolean;
  icon: (color: string) => ReactNode;
}) {
  const color = active || pressed ? colors.primary : colors.textMuted;
  return (
    <>
      {icon(color)}
      <Text
        style={[styles.label, { color }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={1.15}
      >
        {label}
      </Text>
      <View style={[styles.dot, active && styles.dotActive]} />
    </>
  );
}

/** Mirrors the stock bar's keyboard check for `tabBarHideOnKeyboard`. */
function useKeyboardShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.bgElevated,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    borderColor: colors.borderStrong,
  },
  row: { flexDirection: 'row', height: BAR_HEIGHT },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: space[1] },
  label: { fontFamily: fontFamily.bodySemiBold, fontSize: 11, lineHeight: 14 },
  dot: { width: 4, height: 4, borderRadius: radius.full },
  dotActive: { backgroundColor: colors.primary },
  disabled: { opacity: 0.45 },
});
