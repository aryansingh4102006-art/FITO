import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordRequestSchema, type ForgotPasswordRequest } from '@fito/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Button, TextField } from '@/ui';
import { requestPasswordReset } from '../api';
import { AuthScreen, FormBanner } from '../components/AuthScreen';
import { describeAuthFailure } from '../errors';

const FIELDS = ['email'] as const;

export function ForgotPasswordScreen() {
  const [failure, setFailure] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState } = useForm<ForgotPasswordRequest>({
    resolver: zodResolver(forgotPasswordRequestSchema),
    defaultValues: { email: '' },
    mode: 'onBlur',
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      await requestPasswordReset(values);
      router.replace({ pathname: '/reset-password', params: { email: values.email } });
    } catch (error) {
      const result = describeAuthFailure(error, FIELDS);
      if (result.fields.email) setError('email', { message: result.fields.email });
      setFailure(result.message);
    }
  });

  return (
    <AuthScreen
      title="Reset your password"
      subtitle="Enter your account email. If it belongs to a FITO account, we will email you a 6-digit code."
      testID="forgot-password-screen"
      footer={
        <Button
          label="Back to sign in"
          variant="ghost"
          onPress={() => router.back()}
          testID="back-to-sign-in"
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
            returnKeyType="send"
            onSubmitEditing={() => void submit()}
            testID="forgot-email"
          />
        )}
      />
      <Button
        label="Send code"
        size="lg"
        onPress={() => void submit()}
        loading={formState.isSubmitting}
        testID="forgot-submit"
      />
    </AuthScreen>
  );
}
