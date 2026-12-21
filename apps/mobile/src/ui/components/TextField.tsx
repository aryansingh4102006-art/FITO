import { Eye, EyeOff } from 'lucide-react-native';
import { useState, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';
import { colors, fontFamily, maxFontSizeMultiplier, radius, space, touchTarget } from '@/theme';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';

export interface TextFieldProps extends Pick<
  TextInputProps,
  | 'value'
  | 'onChangeText'
  | 'onBlur'
  | 'onSubmitEditing'
  | 'keyboardType'
  | 'inputMode'
  | 'autoComplete'
  | 'textContentType'
  | 'autoCapitalize'
  | 'autoCorrect'
  | 'returnKeyType'
  | 'maxLength'
  | 'editable'
  | 'placeholder'
  | 'submitBehavior'
  | 'multiline'
> {
  label: string;
  /** Shown under the field when there is no error. */
  helper?: string;
  /** Validation message. Replaces the helper and turns the border red. */
  error?: string;
  /** Password field: hides the text and adds a show/hide button. */
  secure?: boolean;
  testID?: string;
  ref?: Ref<TextInputInstance>;
}

/** Labelled single-line input (DESIGN_SYSTEM.md §7). Label above, message below. */
export function TextField({
  label,
  helper,
  error,
  secure = false,
  testID,
  ref,
  editable = true,
  ...input
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const message = error ?? helper;

  return (
    <View style={styles.root}>
      <Text variant="label.md" color="textSecondary">
        {label}
      </Text>
      <View
        style={[
          styles.field,
          focused && styles.focused,
          error ? styles.invalid : null,
          !editable && styles.disabled,
        ]}
      >
        <TextInput
          ref={ref}
          testID={testID}
          style={[styles.input, input.multiline && styles.multiline]}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          maxFontSizeMultiplier={maxFontSizeMultiplier}
          secureTextEntry={secure && !revealed}
          editable={editable}
          accessibilityLabel={label}
          accessibilityHint={error}
          accessibilityState={{ disabled: !editable }}
          {...input}
          onFocus={() => setFocused(true)}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
        />
        {secure ? (
          <Pressable
            onPress={() => setRevealed((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            hitSlop={space[2]}
            style={styles.reveal}
            testID={testID ? `${testID}-reveal` : undefined}
          >
            <Icon icon={revealed ? EyeOff : Eye} size={20} color="textSecondary" />
          </Pressable>
        ) : null}
      </View>
      {message ? (
        <Text
          variant="body.sm"
          color={error ? 'danger' : 'textMuted'}
          accessibilityLiveRegion={error ? 'polite' : 'none'}
          testID={testID ? `${testID}-message` : undefined}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space[2] },
  field: {
    minHeight: touchTarget + 4,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    paddingHorizontal: space[4],
  },
  focused: { borderColor: colors.primary },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  invalid: { borderColor: colors.danger },
  disabled: { opacity: 0.5 },
  input: {
    flex: 1,
    paddingVertical: space[3],
    color: colors.textPrimary,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 16,
  },
  reveal: {
    minWidth: touchTarget,
    minHeight: touchTarget,
    marginRight: -space[3],
    alignItems: 'center',
    justifyContent: 'center',
  },
});
