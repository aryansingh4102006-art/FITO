import { calculateNutritionTargets, type MeResponse, type UpdateMeRequest } from '@fito/shared';
import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { ApiClientError } from '@/lib/api/client';
import { meStore } from '@/lib/account/me';
import { renderScreen } from '@/test/render';
import { buildUpdate, draftFromMe, initialDraft, type OnboardingDraft } from '../draft';
import { OnboardingScreen } from '../screens/OnboardingScreen';

// Whole-screen flows (render, many presses, waitFor) take 1-4 s on an idle machine and 2-3x
// longer when every Jest worker is busy, which crossed the 5 s default. 15 s keeps headroom; a
// genuinely stuck test still fails.
jest.setTimeout(15_000);

jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x' }));

type User = ReturnType<typeof userEvent.setup>;

function responseFor(update: UpdateMeRequest): MeResponse {
  const profile = update.profile!;
  const fitness = update.fitness!;
  const t = calculateNutritionTargets({
    weightKg: profile.weightKg,
    heightCm: profile.heightCm,
    ageYears: profile.ageYears,
    ...(profile.sex ? { sex: profile.sex } : {}),
    activityLevel: fitness.activityLevel,
    goal: fitness.goal,
  });
  return {
    user: {
      id: 'a'.repeat(24),
      email: 'ada@example.com',
      emailVerified: true,
      onboardingCompleted: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    profile,
    fitness,
    diet: update.diet!,
    preferences: update.preferences!,
    consents: { healthData: { grantedAt: '2026-12-19T09:00:00.000Z', policyVersion: '2026-12' } },
    targets: {
      effectiveFrom: '2026-12-19',
      method: 'calculated',
      kcal: t.kcal,
      proteinG: t.proteinG,
      carbsG: t.carbsG,
      fatG: t.fatG,
      inputs: {
        weightKg: profile.weightKg,
        bmr: t.bmr,
        tdee: t.tdee,
        goalAdjustmentPct: 10,
        flooredToMinimum: false,
      },
    },
  };
}

afterEach(() => jest.restoreAllMocks());

const next = (user: User) => user.press(screen.getByTestId('onboarding-next'));

async function answerUpToNutrition(user: User) {
  // 1. Consent
  await user.press(screen.getByTestId('consent-health'));
  await next(user);
  // 2. About you
  await user.type(screen.getByTestId('about-name'), 'Ada');
  await user.type(screen.getByTestId('about-age'), '29');
  await user.press(screen.getByTestId('about-sex-female'));
  await next(user);
  // 3. Body
  await user.type(screen.getByTestId('body-height-cm'), '168');
  await user.type(screen.getByTestId('body-weight'), '64.5');
  await next(user);
  // 4. Goal and 5. experience
  await user.press(screen.getByTestId('goal-build_muscle'));
  await next(user);
  await user.press(screen.getByTestId('experience-intermediate'));
  await next(user);
  // 6. Training
  await user.press(screen.getByTestId('training-days-4'));
  await user.press(screen.getByTestId('training-minutes-60'));
  await user.press(screen.getByTestId('training-equipment-barbell'));
  await user.press(screen.getByTestId('training-equipment-dumbbell'));
  await user.press(screen.getByTestId('activity-moderate'));
  await next(user);
  // 7. Limitations (optional)
  await user.press(screen.getByTestId('injury-knee'));
  await next(user);
  // 8. Nutrition
  await user.press(screen.getByTestId('diet-eggetarian'));
  await user.press(screen.getByTestId('allergy-peanuts'));
  await user.press(screen.getByTestId('meals-4'));
}

describe('OnboardingScreen', () => {
  it('walks every step, saves the profile, reveals the plan and then enters the app', async () => {
    const update = jest
      .spyOn(meStore, 'update')
      .mockImplementation(async (patch) => responseFor(patch));
    const commit = jest.spyOn(meStore, 'commit').mockImplementation(() => undefined);
    const user = userEvent.setup();
    await renderScreen(<OnboardingScreen timeZone="Asia/Kolkata" />);

    await answerUpToNutrition(user);
    expect(screen.getByText('Build my plan')).toBeOnTheScreen();
    await next(user);

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const [payload, options] = update.mock.calls[0]!;
    expect(options).toEqual({ syncUser: false });
    expect(payload).toEqual({
      consents: { healthData: true },
      profile: {
        displayName: 'Ada',
        ageYears: 29,
        sex: 'female',
        heightCm: 168,
        weightKg: 64.5,
        timeZone: 'Asia/Kolkata',
      },
      fitness: {
        goal: 'build_muscle',
        experience: 'intermediate',
        activityLevel: 'moderate',
        trainingDaysPerWeek: 4,
        sessionMinutes: 60,
        equipment: ['barbell', 'dumbbell'],
        injuries: ['knee'],
      },
      diet: { preference: 'eggetarian', allergies: ['peanuts'], mealsPerDay: 4 },
      preferences: { units: 'metric' },
    });

    const expected = responseFor(payload).targets!;
    expect(await screen.findByTestId('plan-reveal')).toBeOnTheScreen();
    expect(screen.getByText("You're all set, Ada")).toBeOnTheScreen();
    expect(screen.getByTestId('plan-kcal')).toHaveTextContent(
      expected.kcal.toLocaleString('en-US'),
    );
    expect(screen.getByLabelText(`Protein: ${expected.proteinG} grams a day`)).toBeOnTheScreen();
    expect(screen.getByText('+10%')).toBeOnTheScreen();
    expect(commit).not.toHaveBeenCalled();

    await user.press(screen.getByTestId('onboarding-finish'));
    expect(commit).toHaveBeenCalledWith(responseFor(payload));
  }, 20_000); // the full eight-step walk is slow under a parallel run

  it('does not continue without consent, or with invalid answers', async () => {
    const user = userEvent.setup();
    await renderScreen(<OnboardingScreen timeZone="UTC" />);
    await next(user);
    expect(
      screen.getByText('FITO needs your agreement to use these answers for your plan.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('step-consent')).toBeOnTheScreen();

    await user.press(screen.getByTestId('consent-health'));
    await next(user);
    await user.type(screen.getByTestId('about-age'), '15');
    await next(user);
    expect(screen.getByText('Tell us what to call you.')).toBeOnTheScreen();
    expect(screen.getByText('FITO is for people aged 16 and over.')).toBeOnTheScreen();
    expect(screen.getByTestId('step-about')).toBeOnTheScreen();
  });

  it('goes back without losing answers, and converts units on the body step', async () => {
    const user = userEvent.setup();
    await renderScreen(<OnboardingScreen timeZone="UTC" />);
    await user.press(screen.getByTestId('consent-health'));
    await next(user);
    await user.type(screen.getByTestId('about-name'), 'Ada');
    await user.type(screen.getByTestId('about-age'), '29');
    await next(user);
    await user.type(screen.getByTestId('body-height-cm'), '180');
    await user.type(screen.getByTestId('body-weight'), '80');
    await user.press(screen.getByTestId('body-units-imperial'));
    expect(screen.getByTestId('body-height-ft')).toHaveProp('value', '5');
    expect(screen.getByTestId('body-height-in')).toHaveProp('value', '11');
    expect(screen.getByTestId('body-weight')).toHaveProp('value', '176.4');
    expect(screen.getByText('Weight (lb)')).toBeOnTheScreen();

    await user.press(screen.getByTestId('onboarding-back'));
    expect(screen.getByTestId('step-about')).toBeOnTheScreen();
    expect(screen.getByTestId('about-name')).toHaveProp('value', 'Ada');
  });

  it('shows a readable error and stays on the last step when saving fails', async () => {
    jest
      .spyOn(meStore, 'update')
      .mockRejectedValue(new ApiClientError('NETWORK_ERROR', 'Could not reach the FITO server.'));
    const user = userEvent.setup();
    await renderScreen(<OnboardingScreen timeZone="UTC" />);
    await answerUpToNutrition(user);
    await next(user);
    expect(await screen.findByTestId('onboarding-error')).toHaveTextContent(
      'Could not reach the FITO server. Check your connection and try again.',
    );
    expect(screen.getByTestId('step-nutrition')).toBeOnTheScreen();
  });

  it('shows progress for screen readers', async () => {
    await renderScreen(<OnboardingScreen timeZone="UTC" />);
    expect(screen.getByLabelText('Step 1 of 8: Privacy')).toBeOnTheScreen();
  });

  describe('edit mode', () => {
    const saved: OnboardingDraft = {
      ...initialDraft(),
      healthConsent: true,
      displayName: 'Ada',
      age: '29',
      sex: 'female',
      heightCm: '168',
      weight: '64.5',
      goal: 'build_muscle',
      experience: 'intermediate',
      activityLevel: 'moderate',
      trainingDaysPerWeek: 4,
      sessionMinutes: 60,
      equipment: ['barbell'],
      injuries: [],
      limitationsNote: '',
      diet: 'vegetarian',
      allergies: [],
      mealsPerDay: 3,
    };
    const me = responseFor(buildUpdate(saved, 'UTC'));

    it('starts prefilled after consent, saves changes and closes', async () => {
      const update = jest
        .spyOn(meStore, 'update')
        .mockImplementation(async (patch) => responseFor(patch));
      const commit = jest.spyOn(meStore, 'commit').mockImplementation(() => undefined);
      const onClose = jest.fn();
      const user = userEvent.setup();
      await renderScreen(
        <OnboardingScreen mode="edit" initial={draftFromMe(me)} onClose={onClose} timeZone="UTC" />,
      );

      expect(screen.getByTestId('step-about')).toBeOnTheScreen();
      expect(screen.getByLabelText('Step 1 of 7: About you')).toBeOnTheScreen();
      expect(screen.getByTestId('about-name')).toHaveProp('value', 'Ada');
      expect(screen.queryByTestId('onboarding-sign-out')).toBeNull();

      await next(user); // about
      await next(user); // body
      await user.press(screen.getByTestId('goal-lose_fat'));
      for (let i = 0; i < 4; i += 1) await next(user); // goal, experience, training, limitations
      expect(screen.getByText('Save and recalculate')).toBeOnTheScreen();
      await next(user);

      await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
      expect(update.mock.calls[0]![0].fitness?.goal).toBe('lose_fat');
      expect(await screen.findByText('Your new targets')).toBeOnTheScreen();
      await user.press(screen.getByTestId('onboarding-finish'));
      expect(commit).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('closes without saving from the first step', async () => {
      const update = jest.spyOn(meStore, 'update');
      const onClose = jest.fn();
      const user = userEvent.setup();
      await renderScreen(
        <OnboardingScreen mode="edit" initial={draftFromMe(me)} onClose={onClose} timeZone="UTC" />,
      );
      await user.press(screen.getByTestId('onboarding-close'));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(update).not.toHaveBeenCalled();
    });
  });
});
