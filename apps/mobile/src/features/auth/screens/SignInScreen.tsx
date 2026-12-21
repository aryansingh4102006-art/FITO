import { zodResolver } from '@hookform/resolvers/zod';
import { emailSchema } from '@fito/shared';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { TextInputInstance } from 'react-native';
import { z } from 'zod';
import { session } from '@/lib/auth/session';
import { Button, TextField } from '@/ui';
import { AuthScreen, FormBanner } from '../components/AuthScreen';
import { describeAuthFailure } from '../errors';

const schema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});
type Values = z.infer<typeof schema>;
const FIELDS = ['email', 'password'] as const;

export function SignInScreen({ notice }: { notice?: string }) {
  const passwordRef = useRef<TextInputInstance>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
    mode: 'onBlur',
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      // On success the route guard moves to the app.
      await session.signIn(values);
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
      title="Welcome back"
      subtitle="Sign in to pick up where you left off."
      testID="sign-in-screen"
      footer={
        <Button
          label="New to FITO? Create an account"
          variant="ghost"
          onPress={() => router.replace('/sign-up')}
          testID="to-sign-up"
        />
      }
    >
      {failure ? (
        <FormBanner tone="error" message={failure} />
      ) : notice ? (
        <FormBanner tone="error" message={notice} />
      ) : null}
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
            testID="sign-in-email"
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
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            secure
            autoComplete="current-password"
            textContentType="password"
            autoCapitalize="none"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
            testID="sign-in-password"
          />
        )}
      />
      <Button
        label="Sign in"
        size="lg"
        onPress={() => void submit()}
        loading={formState.isSubmitting}
        testID="sign-in-submit"
      />
      <Button
        label="Forgot your password?"
        variant="ghost"
        onPress={() => router.push('/forgot-password')}
        testID="to-forgot-password"
      />
    </AuthScreen>
  );
}
