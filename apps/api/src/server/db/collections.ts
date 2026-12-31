/**
 * Typed collection accessors (DATABASE_SCHEMA.md). Repositories are the only code that should
 * call these. Every user-owned document carries `userId`, and repository queries must filter on it.
 *
 * Only the collections that have a feature using them are declared here. Each later phase adds
 * its own collections alongside the feature, so nothing in this file is speculative.
 */
import type { Binary, Collection, Db, ObjectId } from 'mongodb';
import type {
  ActivityLevel,
  Allergy,
  BodySite,
  DietPreference,
  Equipment,
  ExperienceLevel,
  FitnessGoal,
  InjuryArea,
  Meal,
  Nutrients,
  BodyArea,
  PhotoPose,
  PhotoQualityIssue,
  PlanSplit,
  PrType,
  SetType,
  Sex,
  UnitSystem,
} from '@fito/shared';

export const COLLECTIONS = {
  users: 'users',
  refreshTokens: 'refresh_tokens',
  authCodes: 'auth_codes',
  rateLimits: 'rate_limits',
  nutritionTargets: 'nutrition_targets',
  bodyMeasurements: 'body_measurements',
  foodScans: 'food_scans',
  foodLogEntries: 'food_log_entries',
  foods: 'foods',
  foodFavourites: 'food_favourites',
  aiRequests: 'ai_requests',
  workoutPlans: 'workout_plans',
  workoutSessions: 'workout_sessions',
  exerciseRecords: 'exercise_records',
  progressPhotos: 'progress_photos',
  mediaObjects: 'media_objects',
  bodyScans: 'body_scans',
  accountDeletionReceipts: 'account_deletion_receipts',
} as const;
export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

export interface ConsentRecord {
  granted: boolean;
  at: Date;
  policyVersion: string;
}

export interface UserDoc {
  _id: ObjectId;
  /** Lowercased. Unique. */
  email: string;
  emailVerifiedAt?: Date;
  /** Argon2id hash. Absent for Google-only accounts. */
  passwordHash?: string;
  authProviders: { provider: 'password' | 'google'; providerUserId?: string }[];
  status: 'active' | 'pending_deletion' | 'disabled';
  deletionRequestedAt?: Date;
  /** Filled in during onboarding (PATCH /me). Absent until then. */
  profile?: {
    displayName: string;
    /** Derived from the age given at onboarding (current year minus age), so age is never stale. */
    birthYear: number;
    /** Absent when the user prefers not to say. */
    sex?: Sex;
    heightCm: number;
    /** IANA zone: defines the user's calendar day (localDate). */
    timeZone: string;
    avatarMediaId?: ObjectId;
  };
  fitness?: {
    goal: FitnessGoal;
    experience: ExperienceLevel;
    activityLevel: ActivityLevel;
    trainingDaysPerWeek: number;
    sessionMinutes: number;
    equipment: Equipment[];
    injuries: InjuryArea[];
    limitationsNote?: string;
  };
  diet?: {
    preference: DietPreference;
    allergies: Allergy[];
    mealsPerDay: number;
  };
  preferences: {
    units: UnitSystem;
    weekStartsOn: 0 | 1;
    notifications: { workoutReminders: boolean; mealReminders: boolean };
  };
  consents: {
    aiFoodPhotos?: ConsentRecord;
    aiBodyPhotos?: ConsentRecord;
    storeBodyPhotos?: ConsentRecord;
    /** Processing of body stats, goals, injuries and diet to personalise FITO. Required to onboard. */
    healthData?: ConsentRecord;
    terms: { at: Date; version: string };
  };
  /** Set from the Progress tab. Absent until the user sets one. */
  goals?: {
    weight?: {
      targetKg: number;
      /** The latest logged weight when the goal was set, and its day. */
      startKg: number;
      startDate: string;
      setAt: Date;
    };
  };
  onboardingCompletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface RefreshTokenDoc {
  _id: ObjectId;
  userId: ObjectId;
  /** SHA-256 of the opaque token. The raw token is never stored. */
  tokenHash: string;
  /** Rotation chain. Reusing a rotated token revokes the whole family. */
  familyId: string;
  replacedBy?: ObjectId;
  revokedAt?: Date;
  device?: { platform: 'android' | 'ios'; appVersion: string };
  /** A TTL index deletes the document once this passes. */
  expiresAt: Date;
  createdAt: Date;
}

export type AuthCodePurpose = 'email_verification' | 'password_reset';

/** A one-time emailed code. At most one live code per user and purpose (unique index). */
export interface AuthCodeDoc {
  _id: ObjectId;
  userId: ObjectId;
  purpose: AuthCodePurpose;
  /** HMAC-SHA256 of the code with AUTH_CODE_SECRET. A database leak alone cannot brute-force it. */
  codeHash: string;
  /** Failed guesses so far. The code is deleted once the limit is reached. */
  attempts: number;
  /** A TTL index deletes the document once this passes. */
  expiresAt: Date;
  createdAt: Date;
}

/** One fixed-window rate-limit counter. `_id` is a hash of limiter, subject and window. */
export interface RateLimitDoc {
  _id: string;
  count: number;
  /** End of the window. A TTL index deletes the counter after it. */
  expiresAt: Date;
}

/** Daily targets history. The newest `effectiveFrom <= today` (user's local date) is active. */
export interface NutritionTargetDoc {
  _id: ObjectId;
  userId: ObjectId;
  /** YYYY-MM-DD in the user's time zone. Unique per user: a same-day recalculation replaces it. */
  effectiveFrom: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  method: 'calculated' | 'manual' | 'diet_plan';
  inputs?: {
    weightKg: number;
    heightCm: number;
    ageYears: number;
    sex?: Sex;
    activityLevel: ActivityLevel;
    goal: FitnessGoal;
    bmr: number;
    tdee: number;
    goalAdjustmentPct: number;
    flooredToMinimum: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface BodyMeasurementDoc {
  _id: ObjectId;
  userId: ObjectId;
  localDate: string;
  measuredAt: Date;
  weightKg?: number;
  /** User-entered, e.g. from a smart scale. */
  bodyFatPct?: number;
  circumferencesCm?: Partial<Record<BodySite, number>>;
  source: 'manual' | 'device';
  createdAt: Date;
  updatedAt: Date;
}

/**
 * An AI food-scan draft. It never holds the photo: the image is sent to Gemini for the length of
 * one request and then dropped. Unconfirmed drafts are deleted by a TTL on `expiresAt`.
 */
export interface FoodScanDoc {
  _id: ObjectId;
  userId: ObjectId;
  status: 'ready' | 'confirmed';
  foodDetected: boolean;
  items: {
    name: string;
    portion: string;
    grams: number;
    per100g: Nutrients;
    confidence: number;
    uncertainty?: string;
  }[];
  notes?: string;
  model: string;
  promptVersion: string;
  aiRequestId: ObjectId;
  confirmedEntryIds?: ObjectId[];
  confirmedAt?: Date;
  /** Set while a draft; removed on confirmation, so confirmed scans are kept. */
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/** One logged food. Day totals are computed from these, never stored. */
export interface FoodLogEntryDoc {
  _id: ObjectId;
  userId: ObjectId;
  localDate: string;
  loggedAt: Date;
  meal: Meal;
  name: string;
  grams: number;
  /** Snapshot for this portion. */
  nutrients: Nutrients;
  /** Per 100 g, kept so a later edit of the grams rescales exactly. */
  per100g?: Nutrients;
  source: 'ai_scan' | 'manual';
  foodScanId?: ObjectId;
  /** Manual entries: the catalogue slug or custom food id it was logged from. */
  foodRef?: FoodRefDoc;
  /** Manual entries: what the user picked ("2 roti"), so an edit can start from it. */
  portion?: { unit: string; amount: number; label: string };
  /** The model's confidence for AI estimates (0..1). */
  confidence?: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Which food an entry or favourite refers to: a catalogue slug or a custom food's id (hex). */
export interface FoodRefDoc {
  source: 'catalog' | 'custom';
  id: string;
}

/**
 * A user's custom food, typed from a label (DATABASE_SCHEMA.md `foods`). Only its owner can read,
 * change, log or delete it. Catalogue foods are code, not documents.
 */
export interface FoodDoc {
  _id: ObjectId;
  ownerId: ObjectId;
  source: 'user';
  name: string;
  brand?: string;
  per100g: Nutrients;
  servings: { id: string; label: string; grams: number }[];
  createdAt: Date;
  updatedAt: Date;
}

/** A favourite food. One per user and food (unique index). */
export interface FoodFavouriteDoc {
  _id: ObjectId;
  userId: ObjectId;
  foodRef: FoodRefDoc;
  createdAt: Date;
}

/** Audit and cost log for AI calls: metadata only, never prompts, images or answers. */
export interface AiRequestDoc {
  _id: ObjectId;
  userId: ObjectId;
  feature: 'food_scan' | 'body_scan';
  model: string;
  promptVersion: string;
  status: 'success' | 'validation_failed' | 'error';
  attempts: number;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  errorCode?: string;
  createdAt: Date;
}

/** A user's workout plan. Deleting archives it, so history that refers to it still resolves. */
export interface WorkoutPlanDoc {
  _id: ObjectId;
  userId: ObjectId;
  name: string;
  split: PlanSplit;
  /** At most one `active` plan per user (partial unique index). */
  status: 'active' | 'saved' | 'archived';
  days: {
    name: string;
    exercises: {
      exerciseId: string;
      sets: number;
      repMin: number;
      repMax: number;
      restSec: number;
    }[];
  }[];
  activatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkoutSetDoc {
  type: SetType;
  weightKg: number;
  reps: number;
}

/** A completed workout. Every number below `exercises[].sets` is computed by the server. */
export interface WorkoutSessionDoc {
  _id: ObjectId;
  userId: ObjectId;
  /** The app's id for the workout: a retried upload returns the stored session. */
  clientId: string;
  name: string;
  planId?: ObjectId;
  planDayIndex?: number;
  startedAt: Date;
  endedAt: Date;
  /** Day of `startedAt` in the user's time zone. */
  localDate: string;
  durationSec: number;
  notes?: string;
  exercises: {
    /** A library id (packages/shared/src/training/exercises.ts). */
    exerciseId: string;
    /** Snapshot of the library name when logged. */
    exerciseName: string;
    sets: WorkoutSetDoc[];
    volumeKg: number;
    bestE1rmKg?: number;
    topWeightKg?: number;
    topReps: number;
    workingSets: number;
  }[];
  totalVolumeKg: number;
  totalSets: number;
  totalReps: number;
  prs: {
    exerciseId: string;
    exerciseName: string;
    type: PrType;
    value: number;
    previous: number;
  }[];
  createdAt: Date;
  updatedAt: Date;
}

interface RecordValue {
  value: number;
  sessionId: ObjectId;
  localDate: string;
}

/** All-time bests per user and exercise, kept current when workouts are logged or deleted. */
export interface ExerciseRecordDoc {
  _id: ObjectId;
  userId: ObjectId;
  exerciseId: string;
  e1rmKg?: RecordValue;
  weightKg?: RecordValue & { reps: number };
  reps?: RecordValue;
  volumeKg?: RecordValue;
  updatedAt: Date;
}

/** A private progress photo. The image bytes live encrypted in `media_objects`. */
export interface ProgressPhotoDoc {
  _id: ObjectId;
  userId: ObjectId;
  pose: PhotoPose;
  localDate: string;
  fullMediaId: ObjectId;
  thumbMediaId: ObjectId;
  width?: number;
  height?: number;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Encrypted bytes of a private image (AES-256-GCM). The owner's id and the object's id are bound
 * into the authentication tag, so ciphertext copied to another user or object fails to decrypt.
 * Never returned by any listing; read only through its owner's photo endpoints.
 */
export interface MediaObjectDoc {
  _id: ObjectId;
  userId: ObjectId;
  kind: 'progress_photo' | 'progress_photo_thumb';
  contentType: 'image/jpeg';
  /** Plaintext size. */
  bytes: number;
  iv: Binary;
  tag: Binary;
  data: Binary;
  keyVersion: 1;
  createdAt: Date;
}

/**
 * An AI body-scan result. It never holds the photos: they are sent to Gemini for one request and
 * dropped. A `processing` placeholder reserves the request id so a retried request never runs a
 * second analysis. Drafts (and stuck placeholders) expire through the TTL on `expiresAt`; saving
 * removes it. Photos the user chose to keep are ordinary progress photos, linked by id.
 */
export interface BodyScanDoc {
  _id: ObjectId;
  userId: ObjectId;
  /** Client-generated id of the analysis request (idempotency). */
  requestId: string;
  status: 'processing' | 'draft' | 'saved';
  localDate: string;
  poses: PhotoPose[];
  result?: {
    analysable: boolean;
    qualityIssues: { pose: PhotoPose | null; issue: PhotoQualityIssue }[];
    summary: string | null;
    observations: { area: BodyArea; note: string; confidence: number }[];
    posture: { assessable: boolean; notes: { note: string; confidence: number }[] };
    trackingSuggestions: string[];
    bodyFatEstimate: { lowPct: number; highPct: number; confidence: number } | null;
    overallConfidence: number | null;
    limitations: string[];
    disclaimerVersion: string;
  };
  photoIds: ObjectId[];
  model?: string;
  promptVersion?: string;
  aiRequestId?: ObjectId;
  savedAt?: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Proof that this account's deletion was requested, kept after the account is gone so the phone
 * that asked can learn the outcome (POST /api/v1/account-deletions/status). It holds only the
 * account id and a SHA-256 hash of the receipt the phone sent: never the receipt itself, an email
 * or any profile data. A TTL index deletes it 30 days after the request.
 */
export interface AccountDeletionReceiptDoc {
  _id: ObjectId;
  /** SHA-256 (hex) of the receipt. Unique. */
  receiptHash: string;
  userId: ObjectId;
  createdAt: Date;
  /** A TTL index deletes the document once this passes. */
  expiresAt: Date;
}

export interface Collections {
  users: Collection<UserDoc>;
  refreshTokens: Collection<RefreshTokenDoc>;
  authCodes: Collection<AuthCodeDoc>;
  rateLimits: Collection<RateLimitDoc>;
  nutritionTargets: Collection<NutritionTargetDoc>;
  bodyMeasurements: Collection<BodyMeasurementDoc>;
  foodScans: Collection<FoodScanDoc>;
  foodLogEntries: Collection<FoodLogEntryDoc>;
  foods: Collection<FoodDoc>;
  foodFavourites: Collection<FoodFavouriteDoc>;
  aiRequests: Collection<AiRequestDoc>;
  workoutPlans: Collection<WorkoutPlanDoc>;
  workoutSessions: Collection<WorkoutSessionDoc>;
  exerciseRecords: Collection<ExerciseRecordDoc>;
  progressPhotos: Collection<ProgressPhotoDoc>;
  mediaObjects: Collection<MediaObjectDoc>;
  bodyScans: Collection<BodyScanDoc>;
  accountDeletionReceipts: Collection<AccountDeletionReceiptDoc>;
}

export function getCollections(db: Db): Collections {
  return {
    users: db.collection<UserDoc>(COLLECTIONS.users),
    refreshTokens: db.collection<RefreshTokenDoc>(COLLECTIONS.refreshTokens),
    authCodes: db.collection<AuthCodeDoc>(COLLECTIONS.authCodes),
    rateLimits: db.collection<RateLimitDoc>(COLLECTIONS.rateLimits),
    nutritionTargets: db.collection<NutritionTargetDoc>(COLLECTIONS.nutritionTargets),
    bodyMeasurements: db.collection<BodyMeasurementDoc>(COLLECTIONS.bodyMeasurements),
    foodScans: db.collection<FoodScanDoc>(COLLECTIONS.foodScans),
    foodLogEntries: db.collection<FoodLogEntryDoc>(COLLECTIONS.foodLogEntries),
    foods: db.collection<FoodDoc>(COLLECTIONS.foods),
    foodFavourites: db.collection<FoodFavouriteDoc>(COLLECTIONS.foodFavourites),
    aiRequests: db.collection<AiRequestDoc>(COLLECTIONS.aiRequests),
    workoutPlans: db.collection<WorkoutPlanDoc>(COLLECTIONS.workoutPlans),
    workoutSessions: db.collection<WorkoutSessionDoc>(COLLECTIONS.workoutSessions),
    exerciseRecords: db.collection<ExerciseRecordDoc>(COLLECTIONS.exerciseRecords),
    progressPhotos: db.collection<ProgressPhotoDoc>(COLLECTIONS.progressPhotos),
    mediaObjects: db.collection<MediaObjectDoc>(COLLECTIONS.mediaObjects),
    bodyScans: db.collection<BodyScanDoc>(COLLECTIONS.bodyScans),
    accountDeletionReceipts: db.collection<AccountDeletionReceiptDoc>(
      COLLECTIONS.accountDeletionReceipts,
    ),
  };
}
