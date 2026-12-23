# FITO Database Schema (MongoDB Atlas)

## Conventions

- **Database:** `fito` (prod), `fito_staging`, `fito_dev`. Tests use `mongodb-memory-server`.
- **IDs:** `_id: ObjectId`. Foreign keys are `ObjectId` fields named `<thing>Id`.
- **Ownership:** every user-owned document has `userId: ObjectId`, and every user-facing index starts with `userId`.
- **Timestamps:** `createdAt` and `updatedAt` (`Date`, UTC) on every document.
- **Units:** metric only. Mass in **kg** (body and load) or **g** (food), length in **cm**, energy in **kcal**. The client converts for display.
- **Day-scoped data** stores `localDate: "YYYY-MM-DD"` (in the user's timezone at the time of logging), alongside the exact `loggedAt`.
- **Schema enforcement:** application-level Zod schemas (in `packages/shared`) are the source of truth. MongoDB `$jsonSchema` validators with `validationLevel: "moderate"` act as a safety net on core collections.
- **Soft vs hard delete:** user-initiated deletes are hard deletes, apart from plans, which are archived (`status: "archived"`) so that history still resolves. Account deletion hard-deletes everything, except the deletion receipt (`account_deletion_receipts`), which expires 30 days later.
- **AI provenance:** documents produced by AI carry `source: "ai" | "user" | "database"` and an `aiRequestId` that links to `ai_requests`.

Types below use TypeScript notation. `?` means optional.

---

## 1. Identity and account

### `users`
```ts
{
  _id: ObjectId,
  email: string,                    // lowercased, unique
  emailVerifiedAt?: Date,
  passwordHash?: string,            // argon2id. Absent for Google-only accounts
  authProviders: { provider: "password" | "google", providerUserId?: string }[],
  status: "active" | "pending_deletion" | "disabled",
  deletionRequestedAt?: Date,

  // profile, fitness and diet are absent until onboarding (Phase 1.2) fills them in.
  profile?: {
    displayName: string,
    birthYear: number,              // current year (user's zone) minus the age given; age = year − birthYear, so it never goes stale (±1 year)
    sex?: "male" | "female",        // for BMR formulas. Optional, and the user can choose not to say
    heightCm: number,
    timeZone: string,               // IANA, e.g. "Asia/Kolkata". Defines the user's calendar day (localDate)
    avatarMediaId?: ObjectId,
  },
  fitness?: {
    goal: "lose_fat" | "build_muscle" | "recomp" | "maintain" | "strength",
    experience: "beginner" | "intermediate" | "advanced",
    activityLevel: "sedentary" | "light" | "moderate" | "active" | "very_active",
    trainingDaysPerWeek: number,    // 1..7
    sessionMinutes: number,
    equipment: Equipment[],         // ≥1 of "full_gym", "barbell", "dumbbell", "kettlebell", "machine", "cable", "bench", "pull_up_bar", "resistance_band", "bodyweight"
    injuries: InjuryArea[],         // areas to go easy on: "neck", "shoulder", "elbow", "wrist", "upper_back", "lower_back", "hip", "knee", "ankle"
    limitationsNote?: string,       // free text, max 280
  },
  diet?: {
    preference: "non_vegetarian" | "eggetarian" | "vegetarian" | "vegan",
    allergies: Allergy[],           // "peanuts", "tree_nuts", "dairy", "eggs", "gluten", "soy", "fish", "shellfish", "sesame"
    mealsPerDay: number,
  },
  preferences: {
    units: "metric" | "imperial",
    weekStartsOn: 0 | 1,
    notifications: { workoutReminders: boolean, mealReminders: boolean },
  },
  consents: {
    aiFoodPhotos?: { granted: boolean, at: Date, policyVersion: string },
    aiBodyPhotos?: { granted: boolean, at: Date, policyVersion: string },
    storeBodyPhotos?: { granted: boolean, at: Date, policyVersion: string },
    healthData?: { granted: boolean, at: Date, policyVersion: string }, // required to store profile/fitness/diet (built)
    terms: { at: Date, version: string },
  },
  onboardingCompletedAt?: Date,
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ email: 1 }` unique. `{ status: 1, deletionRequestedAt: 1 }`. Both are applied by `src/server/db/indexes.ts`.

`goals.weight` (`{ targetKg, startKg, startDate, setAt }`) is set from the Progress tab; the start is the latest logged weight at the time. `consents.storeBodyPhotos` (`{ grantedAt, policyVersion }`) gates progress photos.

`profile`, `fitness` and `diet` are absent until onboarding saves them through `PATCH /me` (each section is replaced as a whole when sent). `onboardingCompletedAt` is set once all three exist and `consents.healthData` is granted. Weight is not stored on the user: it lives in `body_measurements`. Validation for every field is `packages/shared/src/schemas/me.ts`.

> **Open (Phase 1b, Google sign-in):** the originally proposed `{ "authProviders.provider": 1, "authProviders.providerUserId": 1 }` unique, sparse index does not work. `sparse` only skips documents that lack *every* indexed field. Each password entry has `provider` but no `providerUserId`, so it indexes as `("password", null)`, and a second password-only user would be rejected as a duplicate. Decide in Phase 1b between a unique partial index on a dedicated field (for example `googleSub` with `partialFilterExpression: { googleSub: { $exists: true } }`) and a separate `user_identities` collection.

### `refresh_tokens`
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  tokenHash: string,               // sha-256 of the opaque token. The raw token is never stored
  familyId: string,                // rotation chain. Reuse of a token revokes the whole family
  replacedBy?: ObjectId,
  revokedAt?: Date,
  device?: { platform: "android" | "ios", appVersion: string },
  expiresAt: Date,
  createdAt: Date,
}
```
Indexes: `{ tokenHash: 1 }` unique. `{ userId: 1, familyId: 1 }`. `{ expiresAt: 1 }` TTL (`expireAfterSeconds: 0`).

Rotation inserts the new token first, then marks the old one replaced with a compare-and-set on `{ _id, replacedBy: { $exists: false }, revokedAt: { $exists: false } }`. A request that loses that race, or that presents a token already replaced, revokes every token in the family. A family is one signed-in device: the access token's `sid` claim carries `familyId`, and every authenticated request checks that the family still has an active token.

### `auth_codes`
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  purpose: "email_verification" | "password_reset",
  codeHash: string,                // HMAC-SHA256(AUTH_CODE_SECRET, code). The 6-digit code is never stored
  attempts: number,                // incremented atomically before comparing; deleted at 5
  expiresAt: Date,                 // 15 minutes after issue
  createdAt: Date,
}
```
Indexes: `{ userId: 1, purpose: 1 }` unique (issuing a new code replaces the old one). `{ expiresAt: 1 }` TTL. A successful check deletes the code, so each code works once.

### `rate_limits`
```ts
{
  _id: string,                     // sha-256 of limiter name + subject (IP, email or user id) + window start
  count: number,
  expiresAt: Date,                 // end of the fixed window
}
```
Indexes: `{ expiresAt: 1 }` TTL. Subjects are hashed, so the collection holds no emails or IP addresses. Limits are defined in `modules/auth/service.ts` (`AUTH_LIMITS`). Per-IP limits apply only with `TRUST_PROXY=true`.

### `account_deletion_receipts`
```ts
{
  _id: ObjectId,
  receiptHash: string,             // SHA-256 (hex) of the 256-bit receipt the app sent with POST /me/delete
  userId: ObjectId,                // the account whose deletion it was sent with
  createdAt: Date,
  expiresAt: Date,                 // createdAt + 30 days
}
```
Indexes: `{ receiptHash: 1 }` unique. `{ expiresAt: 1 }` TTL. Written after the password check and before the account is locked; the raw receipt is never stored or logged. Kept after the account is deleted (rule `kept_after_deletion` in `ACCOUNT_DATA`), so `POST /api/v1/account-deletions/status` can answer `deleted`, `pending` or `not_found` for it. Expired documents count as `not_found` even before the TTL monitor removes them. Status checks are limited per receipt (10 per 15 minutes) and, with `TRUST_PROXY=true`, per IP (30 per 15 minutes): `RECEIPT_LIMITS` in `modules/account/receipts.ts`.

---

## 2. Media

### `media`
Metadata for objects in private storage. Bytes are never stored in MongoDB.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  kind: "food_photo" | "body_photo" | "progress_photo" | "avatar",
  storageKey: string,              // e.g. "u/<userId>/body/<uuid>.jpg"
  contentType: "image/jpeg" | "image/png" | "image/webp",
  bytes?: number,
  width?: number, height?: number,
  status: "pending_upload" | "ready" | "deleted",
  retention: "30d" | "until_deleted" | "delete_after_analysis",
  deleteAfter?: Date,              // set from retention. A background job deletes the object first, then the document
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ userId: 1, kind: 1, createdAt: -1 }`. `{ deleteAfter: 1 }` (cleanup job, partial on `status: "ready"`). `{ status: 1, createdAt: 1 }` for pending-upload cleanup. (Planned for when object storage is chosen.)

### `media_objects` (built: progress photos)
Encrypted image bytes, used until object storage exists. Never listed or returned directly.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  kind: "progress_photo" | "progress_photo_thumb",
  contentType: "image/jpeg",
  bytes: number,                   // plaintext size
  iv: Binary,                      // 12 bytes, random per object
  tag: Binary,                     // GCM tag; AAD = "fito-media:v1:<userId>:<_id>"
  data: Binary,                    // AES-256-GCM ciphertext (≤ 1.5 MB plaintext)
  keyVersion: 1,                   // MEDIA_ENCRYPTION_KEY generation
  createdAt: Date,
}
```
Indexes: `{ userId: 1, createdAt: -1 }`.

---

## 3. Nutrition

### Food catalogue (code, not a collection) (built)
153 common Indian and international foods in `packages/shared/src/nutrition/food-catalogue.data.ts`, generated by `packages/shared/scripts/build-food-catalogue.mjs` from USDA FoodData Central downloads (SR Legacy, April 2018; FNDDS 2021-2023, October 2024; both public domain). The spec (`scripts/food-catalogue.spec.mjs`) names only the FDC record, aliases and which USDA portions to offer; every per-100 g value and serving weight is read from the USDA files, and each food keeps `{ dataset, fdcId, description }`. Mixed dishes from FNDDS carry an `approximate` note ("recipes vary"); foods without a USDA fibre value have `fiberReported: false`. Ids are stable slugs (`roti`, `dal`, `paneer`): diary entries and favourites refer to them, so they are never renamed or reused. Regenerate with `npm run catalogue:build --workspace @fito/shared -- <usda-dir>`.

### `foods` (built: custom foods)
A user's own foods, typed from a label. Only custom foods are stored; catalogue foods are code.
```ts
{
  _id: ObjectId,
  ownerId: ObjectId,               // always set; every query filters on it
  source: "user",
  name: string,                    // 1..80
  brand?: string,                  // up to 60
  per100g: { kcal: number, proteinG: number, carbsG: number, fatG: number, fiberG: number },
  servings: { id: string, label: string, grams: number }[],   // "s1".."s4", e.g. "1 bowl" = 150
  createdAt: Date, updatedAt: Date,
}
```
Validation (Zod on both sides, re-checked on the server): kcal 0–900, each macro 0–100 g, protein + carbs + fat ≤ 100 g, and kcal within 0.7×(4P+4C+9F)−20 … 1.3×(4P+4C+9F)+30. At most 300 per user, 4 servings each. Indexes: `{ ownerId: 1, name: 1 }` (`ownerId_name`). Planned for barcode support: `{ source: 1, sourceId: 1 }` unique partial, `{ barcode: 1 }` sparse.

### `food_favourites` (built)
```ts
{ _id: ObjectId, userId: ObjectId, foodRef: { source: "catalog" | "custom", id: string }, createdAt: Date }
```
Indexes: `{ userId: 1, "foodRef.source": 1, "foodRef.id": 1 }` unique (`userId_foodRef_unique`), `{ userId: 1, createdAt: -1 }` (`userId_createdAt`). At most 200 per user. Deleting a custom food removes its favourite.

### `food_log_entries` (built: AI scan entries)
One document per logged item. Day totals are computed by aggregation, never stored.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  localDate: string,               // "2026-12-18"
  loggedAt: Date,
  meal: "breakfast" | "lunch" | "dinner" | "snack",
  foodRef?: { source: "catalog" | "custom", id: string },   // built: manual entries; absent for AI scans
  portion?: { unit: string, amount: number, label: string }, // built: "g" or a serving id, e.g. 2 x "piece" = "2 roti"
  name: string,                    // snapshot, so the entry survives later edits to the food
  grams: number,
  nutrients: { kcal: number, proteinG: number, carbsG: number, fatG: number, fiberG?: number },  // snapshot for this portion
  per100g?: { kcal, proteinG, carbsG, fatG, fiberG },  // built: kept so a later edit of grams can rescale
  confidence?: number,             // built: copied from the AI item (0..1)
  source: "manual" | "search" | "barcode" | "ai_scan" | "diet_plan",   // built: "ai_scan" and "manual"
  foodScanId?: ObjectId,
  idempotencyKey?: string,
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ userId: 1, localDate: -1, loggedAt: 1 }` (built, `userId_localDate_loggedAt`). `{ userId: 1, loggedAt: -1 }` partial on `foodRef` existing (built, `userId_loggedAt_withFood`) for recent and frequent foods, which are read from the diary itself rather than stored twice. Planned: `{ userId: 1, idempotencyKey: 1 }` unique, partial. Built: entries come from `POST /scans/food/:id/confirm` (`source: "ai_scan"`) and `POST /food-logs/entries` (`source: "manual"`, with `foodRef` and `portion`); in both, nutrients are computed on the server from per-100 g values. `PATCH` rescales from the stored `per100g`, so editing or deleting a custom food never rewrites history.

### `food_scans` (built)
An AI food-scan result. It is a draft until the user confirms it. **It holds no photo, no image bytes and no media reference**: the photo is sent inline and discarded after the Gemini call.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  status: "ready" | "confirmed",
  foodDetected: boolean,
  items: {
    name: string,                  // e.g. "Dal tadka"
    portion: string,               // e.g. "1 katori"
    grams: number,                 // 1..2000
    per100g: { kcal: number, proteinG: number, carbsG: number, fatG: number, fiberG: number },
    confidence: number,            // 0..1
    uncertainty?: string,          // e.g. "oil quantity hard to judge"
  }[],                             // at most 12
  notes?: string,
  model: string,
  promptVersion: string,           // FOOD_SCAN_PROMPT_VERSION
  aiRequestId: ObjectId,
  confirmedEntryIds?: ObjectId[],
  confirmedAt?: Date,
  expiresAt?: Date,                // 24 h after the scan; removed on confirm
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ userId: 1, createdAt: -1 }` (`userId_createdAt`). `{ expiresAt: 1 }` TTL 0 (`expiresAt_ttl`), so unconfirmed drafts disappear after a day; confirmed scans keep no `expiresAt`. Confirming is a compare-and-set from `ready` (unexpired) to `confirmed`, so two confirms cannot both write entries.

### `nutrition_targets` (built)
History of targets. The newest document with `effectiveFrom <= today` (in the user's time zone) is the active one.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  effectiveFrom: string,           // localDate. One document per user and day
  kcal: number, proteinG: number, carbsG: number, fatG: number,
  method: "calculated" | "manual" | "diet_plan",
  inputs?: {                       // the calculator inputs and intermediate values, for transparency
    weightKg: number, heightCm: number, ageYears: number, sex?: "male" | "female",
    activityLevel: string, goal: string,
    bmr: number, tdee: number, goalAdjustmentPct: number, flooredToMinimum: boolean,
  },
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ userId: 1, effectiveFrom: -1 }` **unique**: a recalculation on the same day replaces that day's document, and earlier days are kept as history.

Written by `PATCH /me` when onboarding completes and whenever a later change touches the calculator inputs (profile or fitness). Calculated by `calculateNutritionTargets` in `packages/shared`: Mifflin–St Jeor BMR × activity multiplier = TDEE, × goal adjustment (lose fat −20%, recomp −5%, maintain 0, strength +5%, build muscle +10%), never below the safety floor (1,500 kcal male, 1,200 female, 1,350 unspecified). Protein is 1.8–2.2 g/kg by goal; fat is 25% of energy with a floor of 0.6 g/kg; carbohydrate is the remainder. When a manual or diet-plan target arrives (later phases), it will take precedence over `calculated` for its day.

### `diet_plans`
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  status: "draft" | "active" | "archived",
  title: string,
  targets: { kcal: number, proteinG: number, carbsG: number, fatG: number },
  days: {
    dayIndex: number,              // 0..6
    meals: {
      meal: "breakfast" | "lunch" | "dinner" | "snack",
      items: { foodId?: ObjectId, name: string, grams: number, nutrients: { kcal: number, proteinG: number, carbsG: number, fatG: number } }[],
    }[],
  }[],
  source: "ai" | "user",
  aiRequestId?: ObjectId,
  activatedAt?: Date,
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ userId: 1, status: 1, updatedAt: -1 }`. Partial unique `{ userId: 1 }` where `status: "active"`, so only one plan is active at a time.

---

## 4. Training (built)

### Exercise library (code, not a collection)
The curated library is version-controlled code in `packages/shared/src/training/exercises.ts`, so the app can browse and search it offline. Each exercise has a stable slug `id` (`"barbell-bench-press"`), name, primary and secondary muscles, equipment, mechanics, `tracking` (`"weight_reps" | "reps"`) and instructions. Collections store the slug as `exerciseId: string`. Renaming an exercise is safe; changing a slug is not. No media yet.

### `workout_plans`
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  name: string,                    // ≤ 60
  split: "ppl" | "upper_lower" | "bro_split" | "full_body" | "custom",
  status: "active" | "saved" | "archived",   // DELETE archives
  days: {                          // 1–7
    name: string,                  // "Push", ≤ 40
    exercises: {                   // 1–15
      exerciseId: string,          // library slug
      sets: number,                // 1–10
      repMin: number, repMax: number,   // 1–100, repMax ≥ repMin
      restSec: number,             // 0–600
    }[],
  }[],
  activatedAt?: Date,
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `userId_status_updatedAt` `{ userId: 1, status: 1, updatedAt: -1 }`. `userId_active_unique` `{ userId: 1 }` unique, partial `{ status: "active" }`.

### `workout_sessions`
One document per **finished** session, uploaded once. The in-progress workout lives on the phone.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  clientId: string,                // idempotency key from the phone
  name: string,
  planId?: ObjectId, planDayIndex?: number,
  startedAt: Date, endedAt: Date,
  localDate: string,               // user's time zone, from startedAt
  durationSec: number,
  notes?: string,
  exercises: {
    exerciseId: string,
    exerciseName: string,          // snapshot
    sets: { type: "working" | "warmup" | "drop" | "failure", weightKg: number, reps: number }[],
    volumeKg: number, workingSets: number, topReps: number,   // computed by the server
    bestE1rmKg?: number, topWeightKg?: number,
  }[],
  totalVolumeKg: number, totalSets: number, totalReps: number,
  prs: { exerciseId: string, exerciseName: string, type: "e1rm" | "weight" | "reps" | "volume", value: number, previous: number }[],
  createdAt: Date, updatedAt: Date,
}
```
Volume and PRs count non-warm-up sets only. The first session of an exercise sets the baseline; later ones are PRs only when they beat it.
Indexes: `userId_startedAt` `{ userId: 1, startedAt: -1 }`. `userId_exerciseId_startedAt` `{ userId: 1, "exercises.exerciseId": 1, startedAt: -1 }`. `userId_clientId_unique` `{ userId: 1, clientId: 1 }` unique.

### `exercise_records`
Personal bests per user and exercise, raised atomically when a session is logged and rebuilt when one is deleted.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  exerciseId: string,
  e1rmKg?:   { value: number, sessionId: ObjectId, localDate: string },
  weightKg?: { value: number, reps: number, sessionId: ObjectId, localDate: string },
  volumeKg?: { value: number, sessionId: ObjectId, localDate: string },
  reps?:     { value: number, sessionId: ObjectId, localDate: string },   // bodyweight exercises
  updatedAt: Date,
}
```
Indexes: `userId_exerciseId_unique` `{ userId: 1, exerciseId: 1 }` unique.

---

## 5. Body and transformation

### `body_measurements`
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  localDate: string,
  measuredAt: Date,
  weightKg?: number,
  bodyFatPct?: number,             // user-entered, e.g. from a smart scale
  circumferencesCm?: { chest?: number, waist?: number, hips?: number, arms?: number, thighs?: number, calves?: number },
  source: "manual" | "device",
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ userId: 1, measuredAt: -1 }`, `{ userId: 1, localDate: -1, measuredAt: -1 }` (history pages and the day's entry). Built: onboarding records the starting weight (`source: "manual"`), a profile update with a different weight adds a new entry, and the Progress tab logs at most one manual entry per day (later values merge into it). Past days are stored at 12:00 UTC of that day. The latest weight feeds the calculator.

### `progress_photos`
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  pose: "front" | "side" | "back",
  localDate: string,
  fullMediaId: ObjectId,           // → media_objects (≤ 1440 px)
  thumbMediaId: ObjectId,          // → media_objects (≤ 360 px)
  width?: number, height?: number, // read from the JPEG
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ userId: 1, localDate: -1, _id: -1 }`, `{ userId: 1, pose: 1, localDate: -1, _id: -1 }`. Built. Requires `consents.storeBodyPhotos`; withdrawing it deletes every photo and its `media_objects`. At most 500 per user.

### `body_scans`
AI body-scan results (text only). Built. The photos are sent inline to `POST /scans/body`, analysed once and never stored by this collection or the scan endpoint.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  requestId: string,               // client UUID: a retried request returns the same scan
  status: "processing" | "draft" | "saved",
  localDate: string,               // the scan day in the user's time zone
  poses: ("front" | "side" | "back")[],
  result?: {
    analysable: boolean,           // false: nothing was estimated (see qualityIssues)
    qualityIssues: { pose: Pose | null, issue: PhotoQualityIssue }[],
    summary: string | null,
    observations: { area: BodyArea, note: string, confidence: number }[],   // one per area
    posture: { assessable: boolean, notes: { note: string, confidence: number }[] },
    trackingSuggestions: string[],
    bodyFatEstimate: { lowPct: number, highPct: number, confidence: number } | null,
                                   // whole numbers, ≥ 5 points wide, 3–60; null unless clearly estimable
    overallConfidence: number | null,
    limitations: string[],
    disclaimerVersion: string,
  },
  photoIds: ObjectId[],            // optional links to the user's own progress_photos (kept only
                                   // if they separately consented to storeBodyPhotos)
  model?: string, promptVersion?: string, aiRequestId?: ObjectId,
  savedAt?: Date,
  expiresAt?: Date,                // processing: +5 min; draft: +24 h; removed when saved
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ userId: 1, requestId: 1 }` unique, `{ userId: 1, status: 1, _id: -1 }` (history), `{ expiresAt: 1 }` TTL. Requires `consents.aiBodyPhotos`. Withdrawing it deletes drafts and placeholders; saved results stay until the user deletes them. Deleting a linked photo (or withdrawing `storeBodyPhotos`) drops it from the scan's `photoIds` on read. AI results never touch `body_measurements`: manual measurements and AI observations are kept apart.

---

## 6. Assistant

### `assistant_conversations`
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  title: string,
  lastMessageAt: Date,
  messageCount: number,
  createdAt: Date, updatedAt: Date,
}
```
Indexes: `{ userId: 1, lastMessageAt: -1 }`.

### `assistant_messages`
```ts
{
  _id: ObjectId,
  conversationId: ObjectId,
  userId: ObjectId,
  role: "user" | "assistant",
  content: string,                 // max 4,000 characters for user messages
  contextSnapshot?: { kinds: string[] },  // which data summaries were used (no raw values duplicated)
  aiRequestId?: ObjectId,
  createdAt: Date,
}
```
Indexes: `{ conversationId: 1, createdAt: 1 }`. `{ userId: 1, createdAt: -1 }`.

---

## 7. AI operations

### `ai_requests` (built for food scans)
An audit and cost log. It **does not store prompts with user health values or images**: it stores only metadata.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  feature: "food_scan" | "body_scan" | "workout_plan" | "diet_plan" | "assistant",
  model: string,
  promptVersion: string,
  status: "success" | "validation_failed" | "error" | "blocked",
  latencyMs: number,
  inputTokens?: number,
  outputTokens?: number,
  errorCode?: string,
  attempts?: number,               // built: 2 when the call was retried
  createdAt: Date,
}
```
Indexes: `{ userId: 1, feature: 1, createdAt: -1 }` (`userId_feature_createdAt`). `{ createdAt: 1 }` TTL of 180 days (`createdAt_ttl`). No food names, nutrients or image data are written here.

### `ai_usage`
Daily quota counters.
```ts
{
  _id: ObjectId,
  userId: ObjectId,
  date: string,                    // UTC date
  counts: { food_scan: number, body_scan: number, workout_plan: number, diet_plan: number, assistant: number },
}
```
Indexes: `{ userId: 1, date: 1 }` unique. `{ date: 1 }` for cleanup (or a TTL on a `expiresAt` field of 35 days).

---

## Relationships

```
users ─┬─< refresh_tokens
       ├─< auth_codes
       ├─< media >─┬─ food_scans ──< food_log_entries
       │           ├─ progress_photos
       │           └─ body_scans
       ├─< food_log_entries >── foods (custom) / food catalogue (code)
       ├─< food_favourites >── foods (custom) / food catalogue (code)
       ├─< nutrition_targets
       ├─< diet_plans
       ├─< workout_plans >── exercises
       ├─< workout_sessions >── exercises
       ├─< exercise_records
       ├─< body_measurements
       ├─< assistant_conversations ──< assistant_messages
       └─< ai_requests, ai_usage
```

## Account deletion order

When a user requests deletion, `status` becomes `pending_deletion` and a job then runs these steps:
1. Delete storage objects for every `media` document belonging to the user, then the `media` documents themselves.
2. Delete from every collection keyed on `userId`.
3. Delete custom `foods` where `ownerId` matches.
4. Delete the `users` document.

The job is idempotent and safe to re-run. Completion is logged without PII. The account's deletion receipt, if the app sent one, is not deleted: it expires through its TTL index 30 days after the request.

## Index management

`apps/api/src/server/db/indexes.ts` declares every index in code and applies them with `createIndexes` as a deploy step. Index changes are reviewed like code changes, and there are no manual index edits in the Atlas UI.
