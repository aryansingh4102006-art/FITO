/**
 * The signed-in user's own profile (GET and PATCH /me): onboarding answers, preferences, the
 * health-data consent, and the nutrition targets calculated from them.
 *
 * Ownership: every read and write here is keyed on the authenticated user id from the access
 * token. Nothing in a request body can name another user (unknown fields are stripped by the
 * shared schema before this code runs).
 */
import {
  AI_BODY_PHOTOS_POLICY_VERSION,
  AI_FOOD_PHOTOS_POLICY_VERSION,
  calculateNutritionTargets,
  GOAL_ENERGY_ADJUSTMENT,
  HEALTH_DATA_POLICY_VERSION,
  localDateIn,
  localYearIn,
  STORE_BODY_PHOTOS_POLICY_VERSION,
  type MeResponse,
  type NutritionTargetsView,
  type UpdateConsentsRequest,
  type UpdateMeRequest,
} from '@fito/shared';
import type { Db, ObjectId, UpdateFilter } from 'mongodb';
import { getCollections, type NutritionTargetDoc, type UserDoc } from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { enforceRateLimit, type RateLimitRule } from '@/server/http/rate-limit';
import { deleteBodyScanDrafts } from '@/server/modules/body-scan/service';
import { deleteAllProgressPhotos } from '@/server/modules/progress/photos';
import { findUserById, toAuthUser } from '@/server/modules/users/repository';
import { findActiveTargets, latestWeight, recordWeight, saveCalculatedTargets } from './repository';

export const ME_LIMITS = {
  updateUser: { name: 'me-update:user', limit: 30, windowSeconds: 15 * 60 },
  consentsUser: { name: 'me-consents:user', limit: 20, windowSeconds: 15 * 60 },
} satisfies Record<string, RateLimitRule>;

export const CONSENT_REQUIRED =
  'Agree to how FITO uses your health information before saving your profile.';
const SESSION_EXPIRED = 'Your session has ended. Sign in again.';

/** Before onboarding there is no time zone yet: UTC defines "today" until then. */
const DEFAULT_TIME_ZONE = 'UTC';

async function activeUser(db: Db, userId: ObjectId): Promise<UserDoc> {
  const user = await findUserById(db, userId);
  if (!user || user.status !== 'active') throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);
  return user;
}

function ageFrom(birthYear: number, timeZone: string, now: Date): number {
  return localYearIn(timeZone, now) - birthYear;
}

function toTargetsView(doc: NutritionTargetDoc | null): NutritionTargetsView | null {
  if (!doc) return null;
  return {
    effectiveFrom: doc.effectiveFrom,
    method: doc.method,
    kcal: doc.kcal,
    proteinG: doc.proteinG,
    carbsG: doc.carbsG,
    fatG: doc.fatG,
    inputs: doc.inputs
      ? {
          weightKg: doc.inputs.weightKg,
          bmr: doc.inputs.bmr,
          tdee: doc.inputs.tdee,
          goalAdjustmentPct: doc.inputs.goalAdjustmentPct,
          flooredToMinimum: doc.inputs.flooredToMinimum,
        }
      : null,
  };
}

async function toMeResponse(db: Db, user: UserDoc, now: Date): Promise<MeResponse> {
  const timeZone = user.profile?.timeZone ?? DEFAULT_TIME_ZONE;
  const [weightKg, targets] = await Promise.all([
    latestWeight(db, user._id),
    findActiveTargets(db, user._id, localDateIn(timeZone, now)),
  ]);
  const { profile, fitness, diet } = user;
  const healthData = user.consents.healthData;
  const aiFoodPhotos = user.consents.aiFoodPhotos;
  const aiBodyPhotos = user.consents.aiBodyPhotos;
  const storeBodyPhotos = user.consents.storeBodyPhotos;

  return {
    user: toAuthUser(user),
    profile: profile
      ? {
          displayName: profile.displayName,
          ageYears: ageFrom(profile.birthYear, profile.timeZone, now),
          sex: profile.sex ?? null,
          heightCm: profile.heightCm,
          weightKg,
          timeZone: profile.timeZone,
        }
      : null,
    fitness: fitness
      ? {
          goal: fitness.goal,
          experience: fitness.experience,
          activityLevel: fitness.activityLevel,
          trainingDaysPerWeek: fitness.trainingDaysPerWeek,
          sessionMinutes: fitness.sessionMinutes,
          equipment: fitness.equipment,
          injuries: fitness.injuries,
          ...(fitness.limitationsNote ? { limitationsNote: fitness.limitationsNote } : {}),
        }
      : null,
    diet: diet
      ? { preference: diet.preference, allergies: diet.allergies, mealsPerDay: diet.mealsPerDay }
      : null,
    preferences: { units: user.preferences.units },
    consents: {
      healthData: healthData?.granted
        ? { grantedAt: healthData.at.toISOString(), policyVersion: healthData.policyVersion }
        : null,
      aiFoodPhotos: aiFoodPhotos?.granted
        ? { grantedAt: aiFoodPhotos.at.toISOString(), policyVersion: aiFoodPhotos.policyVersion }
        : null,
      aiBodyPhotos: aiBodyPhotos?.granted
        ? { grantedAt: aiBodyPhotos.at.toISOString(), policyVersion: aiBodyPhotos.policyVersion }
        : null,
      storeBodyPhotos: storeBodyPhotos?.granted
        ? {
            grantedAt: storeBodyPhotos.at.toISOString(),
            policyVersion: storeBodyPhotos.policyVersion,
          }
        : null,
    },
    targets: toTargetsView(targets),
  };
}

export async function getMe(db: Db, userId: ObjectId, now = new Date()): Promise<MeResponse> {
  return toMeResponse(db, await activeUser(db, userId), now);
}

/**
 * Applies a PATCH /me. Sections that are sent replace the stored ones. Once every onboarding
 * section and the health-data consent exist, onboarding is marked complete, and whenever the
 * inputs to the calculator change, today's calculated targets are replaced.
 */
export async function updateMe(
  db: Db,
  userId: ObjectId,
  patch: UpdateMeRequest,
  now = new Date(),
): Promise<MeResponse> {
  await enforceRateLimit(db, ME_LIMITS.updateUser, userId.toHexString(), now);
  const user = await activeUser(db, userId);

  const sendsHealthData = Boolean(patch.profile || patch.fitness || patch.diet);
  const consented = Boolean(patch.consents?.healthData || user.consents.healthData?.granted);
  if (sendsHealthData && !consented) throw new AppError('FORBIDDEN', CONSENT_REQUIRED);

  const set: Record<string, unknown> = { updatedAt: now };
  const unset: Record<string, ''> = {};

  if (patch.profile) {
    const { displayName, ageYears, sex, heightCm, timeZone } = patch.profile;
    Object.assign(set, {
      'profile.displayName': displayName,
      'profile.birthYear': localYearIn(timeZone, now) - ageYears,
      'profile.heightCm': heightCm,
      'profile.timeZone': timeZone,
    });
    if (sex) set['profile.sex'] = sex;
    else unset['profile.sex'] = '';
  }
  if (patch.fitness) {
    const { limitationsNote, ...fitness } = patch.fitness;
    set.fitness = limitationsNote ? { ...fitness, limitationsNote } : fitness;
  }
  if (patch.diet) set.diet = patch.diet;
  if (patch.preferences) set['preferences.units'] = patch.preferences.units;
  if (patch.consents?.healthData && !user.consents.healthData?.granted) {
    set['consents.healthData'] = {
      granted: true,
      at: now,
      policyVersion: HEALTH_DATA_POLICY_VERSION,
    };
  }

  // Complete once every section exists after this update, with consent: onboarding is done.
  const complete = Boolean(
    (patch.profile ?? user.profile) &&
    (patch.fitness ?? user.fitness) &&
    (patch.diet ?? user.diet) &&
    consented,
  );
  if (complete && !user.onboardingCompletedAt) set.onboardingCompletedAt = now;

  const update: UpdateFilter<UserDoc> = { $set: set };
  if (Object.keys(unset).length > 0) update.$unset = unset;
  const updated = await getCollections(db).users.findOneAndUpdate(
    { _id: userId, status: 'active' },
    update,
    { returnDocument: 'after' },
  );
  if (!updated) throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);

  if (patch.profile)
    await recordWeight(db, userId, patch.profile.weightKg, patch.profile.timeZone, now);

  const calculatorInputsChanged = Boolean(patch.profile || patch.fitness);
  if (complete && (calculatorInputsChanged || !user.onboardingCompletedAt)) {
    await recalculateTargets(db, updated, now);
  }

  return toMeResponse(db, updated, now);
}

/**
 * Replaces today's calculated targets from the stored profile and the latest weight. Also called
 * when a newer weight is logged from the Progress tab, so targets follow the body they are for.
 */
export async function recalculateTargets(db: Db, user: UserDoc, now: Date): Promise<void> {
  const { profile, fitness } = user;
  const weightKg = await latestWeight(db, user._id);
  if (!profile || !fitness || weightKg === null) return;

  const ageYears = ageFrom(profile.birthYear, profile.timeZone, now);
  const input = {
    weightKg,
    heightCm: profile.heightCm,
    ageYears,
    ...(profile.sex ? { sex: profile.sex } : {}),
    activityLevel: fitness.activityLevel,
    goal: fitness.goal,
  };
  const targets = calculateNutritionTargets(input);

  await saveCalculatedTargets(db, user._id, localDateIn(profile.timeZone, now), now, {
    kcal: targets.kcal,
    proteinG: targets.proteinG,
    carbsG: targets.carbsG,
    fatG: targets.fatG,
    inputs: {
      ...input,
      bmr: targets.bmr,
      tdee: targets.tdee,
      goalAdjustmentPct: Math.round(GOAL_ENERGY_ADJUSTMENT[fitness.goal] * 100),
      flooredToMinimum: targets.flooredToMinimum,
    },
  });
}

/**
 * PUT /me/consents: grants or withdraws optional consents. Granting records when and under which
 * policy version; withdrawing removes the record, and the feature stops working at once.
 * Withdrawing `storeBodyPhotos` also deletes every stored progress photo; withdrawing
 * `aiBodyPhotos` deletes unsaved body-scan results.
 */
export async function updateConsents(
  db: Db,
  userId: ObjectId,
  body: UpdateConsentsRequest,
  now = new Date(),
): Promise<MeResponse> {
  await enforceRateLimit(db, ME_LIMITS.consentsUser, userId.toHexString(), now);
  const user = await activeUser(db, userId);
  const set: Record<string, unknown> = { updatedAt: now };
  const unset: Record<string, ''> = {};
  const apply = (
    field: 'aiFoodPhotos' | 'aiBodyPhotos' | 'storeBodyPhotos',
    granted: boolean | undefined,
    policyVersion: string,
  ) => {
    if (granted === undefined) return;
    if (!granted) unset[`consents.${field}`] = '';
    else if (!user.consents[field]?.granted)
      set[`consents.${field}`] = { granted: true, at: now, policyVersion };
  };
  apply('aiFoodPhotos', body.aiFoodPhotos, AI_FOOD_PHOTOS_POLICY_VERSION);
  apply('aiBodyPhotos', body.aiBodyPhotos, AI_BODY_PHOTOS_POLICY_VERSION);
  apply('storeBodyPhotos', body.storeBodyPhotos, STORE_BODY_PHOTOS_POLICY_VERSION);

  // Photos go first: if deleting fails, the consent is still on record and can be withdrawn again.
  if (body.storeBodyPhotos === false) await deleteAllProgressPhotos(db, userId);
  // Withdrawing AI body analysis drops unsaved results; saved history stays until deleted.
  if (body.aiBodyPhotos === false) await deleteBodyScanDrafts(db, userId);

  const update: UpdateFilter<UserDoc> = { $set: set };
  if (Object.keys(unset).length > 0) update.$unset = unset;
  const updated = await getCollections(db).users.findOneAndUpdate(
    { _id: userId, status: 'active' },
    update,
    { returnDocument: 'after' },
  );
  if (!updated) throw new AppError('UNAUTHENTICATED', SESSION_EXPIRED);
  return toMeResponse(db, updated, now);
}
