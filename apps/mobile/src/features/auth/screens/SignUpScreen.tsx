import { zodResolver } from '@hookform/resolvers/zod';
import { emailSchema, newPasswordSchema, PASSWORD_MIN_LENGTH } from '@fito/shared';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View, type TextInputInstance } from 'react-native';
import { z } from 'zod';
import { session } from '@/lib/auth/session';
import { space } from '@/theme';
import { Button, Checkbox, TextField } from '@/ui';
import { LegalLink } from '@/features/legal';
import { AuthScreen, FormBanner } from '../components/AuthScreen';
import { describeAuthFailure } from '../errors';

// The same rules the API enforces (packages/shared), plus explicit consent.
const schema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  acceptTerms: z.boolean().refine((v) => v, 'Accept the terms to create an account.'),
});
type Values = z.infer<typeof schema>;
const FIELDS = ['email', 'password', 'acceptTerms'] as const;

export function SignUpScreen() {
  const passwordRef = useRef<TextInputInstance>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', acceptTerms: false },
    mode: 'onBlur',
  });

  const submit = handleSubmit(async ({ email, password }) => {
    setFailure(null);
    try {
      // Signed in on success: the guard shows the app, and the root layout then opens the
      // email verification prompt (it waits until the protected screens are mounted).
      await session.register({ email, password, acceptTerms: true });
    } catch (error) {
      const result = describeAuthFailure(error, FIELDS);
      for (const [field, message] of Object.entries(result.fields)) {
        setError(field as (typeof FIELDS)[number], { message });
      }
      setFailure(result.message);
    }
  });

  return (
    <AuthScreen
      title="Create your account"
      subtitle="Track training and nutrition, and see your progress over time."
      testID="sign-up-screen"
      keyboard
      footer={
        <Button
          label="Already have an account? Sign in"
          variant="ghost"
          onPress={() => router.replace('/sign-in')}
          testID="to-sign-in"
        />
      }
    >
      {failure ? <FormBanner tone="error" message={failure} /> : null}
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState }) => (
          <TextField
            label="Email"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
            testID="sign-up-email"
          />
        )}
      />
      <Controller
        control={control}
        name="password"
        render={({ field, fieldState }) => (
          <TextField
            ref={passwordRef}
            label="Password"
            helper={`At least ${PASSWORD_MIN_LENGTH} characters. A short phrase is easiest to remember.`}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            secure
            autoComplete="new-password"
            textContentType="newPassword"
            autoCapitalize="none"
            returnKeyType="done"
            testID="sign-up-password"
          />
        )}
      />
      <Controller
        control={control}
        name="acceptTerms"
        render={({ field, fieldState }) => (
          <Checkbox
            checked={field.value}
            onChange={field.onChange}
            label="I accept the FITO terms and privacy policy, and confirm I am 16 or older."
            error={fieldState.error?.message}
            testID="sign-up-terms"
          />
        )}
      />
      <View style={styles.legal} testID="sign-up-legal-links">
        <LegalLink document="terms" label="Read the Terms & Conditions" />
        <LegalLink document="privacy-policy" label="Read the Privacy Policy" />
      </View>
      <Button
        label="Create account"
        size="lg"
        onPress={() => void submit()}
        loading={formState.isSubmitting}
        testID="sign-up-submit"
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  legal: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space[5], marginTop: -space[2] },
});
