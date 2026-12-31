import { zodResolver } from '@hookform/resolvers/zod';
import {
  ONE_TIME_CODE_LENGTH,
  PASSWORD_MIN_LENGTH,
  resetPasswordRequestSchema,
  type ResetPasswordRequest,
} from '@fito/shared';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { TextInputInstance } from 'react-native';
import { Button, TextField } from '@/ui';
import { requestPasswordReset, resetPassword } from '../api';
import { AuthScreen, FormBanner } from '../components/AuthScreen';
import { describeAuthFailure } from '../errors';

const FIELDS = ['email', 'code', 'newPassword'] as const;

export function ResetPasswordScreen({ email = '' }: { email?: string }) {
  const passwordRef = useRef<TextInputInstance>(null);
  const [banner, setBanner] = useState<{ tone: 'error' | 'success'; message: string } | null>(
    email
      ? { tone: 'success', message: `If ${email} has a FITO account, a code is on its way.` }
      : null,
  );
  const [done, setDone] = useState(false);
  const [resending, setResending] = useState(false);
  const { control, handleSubmit, setError, getValues, formState } = useForm<ResetPasswordRequest>({
    resolver: zodResolver(resetPasswordRequestSchema),
    defaultValues: { email, code: '', newPassword: '' },
    mode: 'onBlur',
  });

  const fail = (error: unknown) => {
    const result = describeAuthFailure(error, FIELDS);
    for (const [field, message] of Object.entries(result.fields)) {
      setError(field as (typeof FIELDS)[number], { message });
    }
    setBanner({ tone: 'error', message: result.message });
  };

  const submit = handleSubmit(async (values) => {
    setBanner(null);
    try {
      await resetPassword(values);
      setDone(true);
    } catch (error) {
      fail(error);
    }
  });

  const resend = async () => {
    const address = getValues('email');
    if (!address) return setError('email', { message: 'Enter your account email.' });
    setResending(true);
    try {
      await requestPasswordReset({ email: address });
      setBanner({ tone: 'success', message: 'A new code is on its way.' });
    } catch (error) {
      fail(error);
    } finally {
      setResending(false);
    }
  };

  if (done) {
    return (
      <AuthScreen
        title="Password changed"
        subtitle="For your security, every device was signed out. Sign in with your new password."
        testID="reset-done-screen"
      >
        <Button
          label="Sign in"
          size="lg"
          onPress={() => router.replace('/sign-in')}
          testID="reset-to-sign-in"
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Enter your code"
      subtitle={`Check your email for a ${ONE_TIME_CODE_LENGTH}-digit code. It expires in 15 minutes.`}
      testID="reset-password-screen"
      keyboard
      footer={
        <Button
          label="Send a new code"
          variant="ghost"
          onPress={resend}
          loading={resending}
          testID="reset-resend"
        />
      }
    >
      {banner ? <FormBanner tone={banner.tone} message={banner.message} /> : null}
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
            autoCapitalize="none"
            autoCorrect={false}
            testID="reset-email"
          />
        )}
      />
      <Controller
        control={control}
        name="code"
        render={({ field, fieldState }) => (
          <TextField
            label="Code"
            value={field.value}
            onChangeText={(text) => field.onChange(text.replace(/\D/g, ''))}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            keyboardType="number-pad"
            inputMode="numeric"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={ONE_TIME_CODE_LENGTH}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
            testID="reset-code"
          />
        )}
      />
      <Controller
        control={control}
        name="newPassword"
        render={({ field, fieldState }) => (
          <TextField
            ref={passwordRef}
            label="New password"
            helper={`At least ${PASSWORD_MIN_LENGTH} characters.`}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            secure
            autoComplete="new-password"
            textContentType="newPassword"
            autoCapitalize="none"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
            testID="reset-new-password"
          />
        )}
      />
      <Button
        label="Set new password"
        size="lg"
        onPress={() => void submit()}
        loading={formState.isSubmitting}
        testID="reset-submit"
      />
    </AuthScreen>
  );
}
