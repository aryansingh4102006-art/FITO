import { zodResolver } from '@hookform/resolvers/zod';
import {
  ONE_TIME_CODE_LENGTH,
  verifyEmailRequestSchema,
  type VerifyEmailRequest,
} from '@fito/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useSession } from '@/lib/auth/useSession';
import { Button, TextField } from '@/ui';
import { resendVerificationCode, verifyEmail } from '../api';
import { AuthScreen, FormBanner } from '../components/AuthScreen';
import { describeAuthFailure } from '../errors';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export function VerifyEmailScreen() {
  const state = useSession();
  const email = state.status === 'signedIn' ? state.user.email : '';
  const verified = state.status === 'signedIn' && state.user.emailVerified;
  const [banner, setBanner] = useState<{ tone: 'error' | 'success'; message: string } | null>(null);
  const [resending, setResending] = useState(false);
  const { control, handleSubmit, setError, formState } = useForm<VerifyEmailRequest>({
    resolver: zodResolver(verifyEmailRequestSchema),
    defaultValues: { code: '' },
    mode: 'onSubmit',
  });

  const submit = handleSubmit(async ({ code }) => {
    setBanner(null);
    try {
      await verifyEmail(code);
    } catch (error) {
      const result = describeAuthFailure(error, ['code'] as const);
      setError('code', { message: result.fields.code ?? result.message });
    }
  });

  const resend = async () => {
    setResending(true);
    setBanner(null);
    try {
      await resendVerificationCode();
      setBanner({ tone: 'success', message: `A new code is on its way to ${email}.` });
    } catch (error) {
      setBanner({ tone: 'error', message: describeAuthFailure(error, []).message });
    } finally {
      setResending(false);
    }
  };

  if (verified) {
    return (
      <AuthScreen
        title="Email verified"
        subtitle={`${email} is confirmed. You are all set.`}
        testID="verify-done-screen"
      >
        <Button label="Continue" size="lg" onPress={close} testID="verify-continue" />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Verify your email"
      subtitle={`We sent a ${ONE_TIME_CODE_LENGTH}-digit code to ${email}. It expires in 15 minutes.`}
      testID="verify-email-screen"
      footer={
        <>
          <Button
            label="Send a new code"
            variant="ghost"
            onPress={resend}
            loading={resending}
            testID="verify-resend"
          />
          <Button label="Not now" variant="ghost" onPress={close} testID="verify-later" />
        </>
      }
    >
      {banner ? <FormBanner tone={banner.tone} message={banner.message} /> : null}
      <Controller
        control={control}
        name="code"
        render={({ field, fieldState }) => (
          <TextField
            label="Verification code"
            value={field.value}
            onChangeText={(text) => field.onChange(text.replace(/\D/g, ''))}
            error={fieldState.error?.message}
            keyboardType="number-pad"
            inputMode="numeric"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={ONE_TIME_CODE_LENGTH}
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
            testID="verify-code"
          />
        )}
      />
      <Button
        label="Verify email"
        size="lg"
        onPress={() => void submit()}
        loading={formState.isSubmitting}
        testID="verify-submit"
      />
    </AuthScreen>
  );
}
