# FITO Architecture

## 1. System overview

```
┌──────────────────────────┐        HTTPS (JSON, JWT bearer)        ┌──────────────────────────────┐
│  Mobile app (Expo / RN)  │ ─────────────────────────────────────▶ │  API (Next.js route handlers) │
│  Android first, iOS ok   │ ◀───────────────────────────────────── │  /api/v1/*                    │
│  · no secrets            │                                        │  · auth, validation, quotas   │
│  · SecureStore tokens    │        presigned PUT/GET (images)      │  · domain services            │
│  · TanStack Query cache  │ ─────────────┐                         │  · AI orchestration           │
└──────────────────────────┘              │                         └──────┬───────────┬───────────┘
                                          ▼                                │           │
                               ┌─────────────────────┐                     │           │ server-side only
                               │ Object storage       │ ◀───────────────────┘           ▼
                               │ (S3-compatible,      │   signs URLs, reads       ┌─────────────────┐
                               │  private bucket)     │   images for AI           │  Gemini API      │
                               └─────────────────────┘                            └─────────────────┘
                                                                   │
                                                                   ▼
                                                        ┌─────────────────────┐
                                                        │  MongoDB Atlas       │
                                                        └─────────────────────┘
```

Principles:

1. **The backend is the trust boundary.** It validates every input, applies every business rule, holds every secret and makes every AI call. The mobile app only presents data and captures input.
2. **Modules by feature.** Each product area (nutrition, workouts, body and so on) is a self-contained module on both client and server. Modules talk to each other through service interfaces, never by reaching into another module's collections.
3. **One schema source.** Request and response contracts are Zod schemas in `packages/shared`. The API validates with them and the mobile app infers its types from them. A contract change shows up as a compile error on both sides.
4. **AI is a proposal step.** AI produces structured drafts (`detected foods`, `plan draft`). Drafts are validated, shown to the user and saved only once the user confirms them. The deterministic core (logging, tracking, analytics) works with no AI at all.

## 2. Monorepo

The repository uses npm workspaces, because npm is the only package manager installed and nothing else is needed.

```
FITO/
├── package.json                 # workspaces: ["apps/*", "packages/*"], root scripts
├── tsconfig.base.json           # strict TS settings shared by every package
├── .editorconfig  .gitignore  .nvmrc (24)
├── .github/workflows/ci.yml     # typecheck, lint, test on every PR
├── apps/
│   ├── mobile/
│   └── api/
├── packages/
│   └── shared/                  # zod schemas, enums, unit conversion, pure calculators
└── docs/adr/                    # architecture decision records
```

`packages/shared` must not depend on React, React Native, Next.js or the MongoDB driver. It contains only pure TypeScript and Zod, so both runtimes can import it.

## 3. Mobile app (`apps/mobile`)

### 3.1 Key libraries

Each library is added only in the phase that first needs it.

| Concern | Library | Why |
|---|---|---|
| Routing | `expo-router` | File-based routes, typed routes, deep links |
| Server state | `@tanstack/react-query` | Caching, retries, optimistic updates, offline-friendly |
| Client state | `zustand` | Small ephemeral state such as the active workout session or scan flow |
| Forms | `react-hook-form` + `@hookform/resolvers/zod` | Uses the shared Zod schemas |
| Secure storage | `expo-secure-store` | Refresh token, stored in the Android Keystore or iOS Keychain |
| Camera / images | `expo-camera`, `expo-image-picker`, `expo-image-manipulator`, `expo-image` | Capture, downscale and strip metadata before upload, then cached display |
| Animation | `react-native-reanimated`, `react-native-gesture-handler` | Subtle UI-thread motion |
| Fonts | `expo-font` + `@expo-google-fonts/*` | Display and body fonts, see DESIGN_SYSTEM.md |
| Charts | Chosen in Phase 6 (candidates: `victory-native` on Skia, `react-native-gifted-charts`) | ADR at the time |
| Dev builds | `expo-dev-client` | Needed for native modules. Expo Go is not the target |

### 3.2 Folder structure

Route files stay thin. They compose screens from `src/features`, so a feature can move or be reused without rewriting routes.

```
apps/mobile/
├── app.json                      # Expo config: public values only (EXPO_PUBLIC_API_URL comes from .env)
├── eas.json
├── src/app/                      # Expo Router routes ONLY (the SDK 58 default location)
│   ├── _layout.tsx               # providers: Query, Auth, Theme, fonts, SplashScreen
│   ├── index.tsx                 # redirect based on auth/onboarding state
│   ├── (auth)/
│   │   ├── _layout.tsx
│   │   ├── welcome.tsx
│   │   ├── sign-in.tsx
│   │   └── sign-up.tsx
│   ├── onboarding.tsx            # one route; the 8 steps live in features/onboarding (built)
│   ├── edit-profile.tsx          # modal: same flow, prefilled, without the consent step (built)
│   ├── (app)/
│   │   ├── _layout.tsx           # auth guard
│   │   ├── (tabs)/
│   │   │   ├── _layout.tsx       # Home · Nutrition · Train · Progress · Profile
│   │   │   ├── index.tsx
│   │   │   ├── nutrition.tsx
│   │   │   ├── train.tsx
│   │   │   ├── progress.tsx
│   │   │   └── profile.tsx
│   │   ├── food/search.tsx, food/item.tsx, food/entry.tsx, food/custom.tsx   # food logging (built)
│   │   ├── scan/food.tsx         # modal
│   │   ├── scan/body.tsx         # modal
│   │   ├── workout/[sessionId].tsx
│   │   ├── workout/plan/[planId].tsx
│   │   ├── exercise/[exerciseId].tsx
│   │   ├── diet/plan/[planId].tsx
│   │   ├── assistant/index.tsx
│   │   ├── assistant/[conversationId].tsx
│   │   └── settings/{account,privacy,units,notifications}.tsx
│   └── +not-found.tsx
├── src/
│   ├── ui/                       # design-system components (no business logic)
│   │   ├── primitives/           # Text, Box/Stack, Pressable, Icon
│   │   ├── components/           # Button, Card, Input, Chip, ProgressRing, ...
│   │   └── index.ts
│   ├── theme/
│   │   ├── tokens.ts             # colors, spacing, radii, typography, motion
│   │   └── index.ts
│   ├── features/
│   │   ├── auth/                 # api/, hooks/, components/, screens/, store.ts
│   │   ├── onboarding/
│   │   ├── nutrition/            # the food diary (built); the scanner is features/scan
│   │   ├── foods/                # food search, food detail, custom foods, meal basket (built)
│   │   ├── workouts/             # tracker, plans, exercise library
│   │   ├── diet/                 # diet plans, targets
│   │   ├── body/                 # body scans, measurements, progress photos
│   │   ├── progress/             # analytics
│   │   ├── assistant/
│   │   └── profile/
│   ├── lib/
│   │   ├── api/client.ts         # fetch wrapper: base URL, auth header, refresh, error mapping
│   │   ├── api/upload.ts         # presigned upload helper
│   │   ├── auth/tokens.ts        # SecureStore access/refresh handling
│   │   ├── query-client.ts
│   │   └── units.ts              # re-exports shared unit conversion
│   └── providers/
├── assets/                       # fonts, icons, licensed images
└── __tests__/  (or colocated *.test.tsx)
```

Each feature folder has the same internal shape:

```
features/nutrition/
├── api/          # query/mutation hooks wrapping lib/api (useFoodLog, useLogFood)
├── components/   # feature-specific UI built from src/ui
├── screens/      # full screens imported by app/ routes
├── hooks/
└── index.ts      # the feature's public surface
```

Import rules, enforced with ESLint `no-restricted-imports`:
- `src/app/` may import from `src/features/*/index` and `src/ui`.
- A feature may import from `src/ui`, `src/lib`, `src/theme` and `@fito/shared`. It may not reach into another feature's internals.
- `src/ui` imports only from `src/theme`.

### 3.3 Auth on the client

- The access token (a 15-minute JWT) is held in memory only, in `lib/auth/session.ts`.
- The refresh token (30 days, rotated on every use) is kept in `expo-secure-store` (`lib/auth/tokens.ts`): Android Keystore encryption, and the iOS Keychain with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, so it is never synced or restored to another device. A token that can't be read is cleared, and the user starts signed out.
- `session.authorized()` attaches the access token and refreshes it 30 seconds before expiry. On a 401 it makes one refresh attempt and retries once. Refreshing is single-flight, because the server treats a second use of a rotated token as theft. A rejected refresh ends the session and shows "Your session has ended" on sign-in.
- Session states: `loading`, `signedOut`, `signedIn`, `unreachable` (a stored session that can't be resumed offline; the token is kept for a retry, never discarded), and `preview` (development builds only). `app/_layout.tsx` keeps the splash up until the first state settles, then uses `Stack.Protected` guards: `onboarding` when signed in without `user.onboardingCompleted`, `(tabs)` and `edit-profile` once onboarded (or in preview), `verify-email` when signed in, `(auth)` when signed out, `session-unavailable` when unreachable. An unverified account is prompted to verify once per launch, after onboarding so the prompt never interrupts it.

### 3.3.1 Onboarding

- `features/onboarding`: consent → about you → body (units, height, weight) → goal → experience → training → limitations → nutrition, then a plan reveal. Consent comes first so no health information is collected before the user agrees.
- Answers stay on the device in a draft (`draft.ts`) until the last step, then go in one `PATCH /me`. Each step is validated with the shared schemas, so the app accepts exactly what the API accepts; range messages use the user's units. Imperial input is converted to metric before sending.
- The response (with the calculated targets) is shown first; the session's user is updated, and the guard opens the app, when the user taps "Go to my dashboard".
- `lib/account/me.ts` keeps the latest `/me` for Home and Profile. It is cleared when the session ends or changes account, and late responses for a previous account are dropped.
- Home shows the signed-in user's own targets (nothing logged yet); the preview dataset appears only in development preview mode.
- Sign-out clears the device first, then revokes on the server, which is best effort when offline.

### 3.3.2 Error boundaries

Every route file in `src/app` (screens and layouts) has the line `export { ErrorBoundary } from '@/features/errors'`. Expo Router wraps the route in a React error boundary, so a render or lifecycle error shows the themed fallback (**Try again** re-renders the route, **Go to Home** replaces it with `/`) in that route's place. A crashing tab keeps the tab bar, and the root layout's boundary is the last resort. The fallback never shows error text in release builds. A test fails if a route file lacks the export. Errors in event handlers and promises are not caught by boundaries. Screens handle them where they happen, with their own error and retry states. There is no crash reporting (decision of 2026-12-21: error boundaries only, no external crash service for now).

### 3.4 Offline behaviour

- TanStack Query keeps cached reads.
- An active workout session lives in a persisted Zustand store, so an app kill never loses sets. It syncs when the workout finishes, or on reconnect.
- Mutations made while offline are queued (TanStack Query paused mutations) for workout and food logs only. AI features need a connection and say so plainly.

## 4. Backend (`apps/api`)

### 4.1 Shape

Next.js App Router is used **only for API route handlers**. It has no UI pages apart from an optional minimal status page. Route handlers are thin adapters and all logic lives in `src/server`.

```
apps/api/
├── src/
│   ├── app/api/v1/
│   │   ├── auth/{register,login,refresh,logout}/route.ts
│   │   ├── me/route.ts
│   │   ├── foods/...  food-logs/...  scans/food/...
│   │   ├── workouts/...  exercises/...  workout-plans/...
│   │   ├── diet-plans/...  targets/...
│   │   ├── body/...  scans/body/...
│   │   ├── analytics/...
│   │   ├── assistant/...
│   │   ├── uploads/route.ts
│   │   └── health/route.ts       # liveness + database ping
│   ├── instrumentation.ts        # boot hook → instrumentation-node.ts: validates env, exits if invalid
│   └── server/
│       ├── http/
│       │   ├── handler.ts        # withHandler(): auth hook, zod parse, body limit, error → JSON, request id, access log
│       │   ├── errors.ts         # AppError (code → status), errorResponse()
│       │   └── rate-limit.ts
│       ├── log/logger.ts         # structured JSON logs, key redaction, secret scrubbing (S10)
│       ├── auth/                 # password hashing, JWT (jose), refresh rotation, guards
│       ├── db/
│       │   ├── client.ts         # singleton MongoClient (survives hot reload)
│       │   ├── collections.ts    # typed collection accessors
│       │   └── indexes.ts        # idempotent index creation (run on deploy: npm run db:indexes)
│       ├── storage/              # S3-compatible client, presign, delete
│       ├── ai/
│       │   ├── gemini.ts         # the only module that imports the Gemini SDK
│       │   ├── prompts/          # versioned prompt templates
│       │   ├── schemas/          # zod + JSON schema for structured outputs
│       │   └── usage.ts          # quota checks, ai_requests logging
│       ├── modules/
│       │   ├── users/            # service.ts, repository.ts
│       │   ├── nutrition/
│       │   ├── workouts/
│       │   ├── diet/
│       │   ├── body/
│       │   ├── analytics/
│       │   └── assistant/
│       └── config/env.ts         # zod-validated env. Fails fast on boot
├── scripts/db-indexes.ts         # deploy step, runs on Node 24 type stripping (no build)
└── test/
```

The files the index script imports (`config/env.ts`, `db/client.ts`, `db/indexes.ts`, `db/collections.ts`) run directly under Node's type stripping. So they use explicit `.ts` relative imports and avoid TypeScript-only runtime syntax (enums, parameter properties).

Layering inside a module: **route handler → service → repository → MongoDB**. Services hold the business rules and are what tests cover. Repositories are the only code that touches collections.

### 4.2 Hosting

The Next.js API is deployable to Vercel or to any Node host. Two constraints decide the choice:
- AI calls on images can take 5 to 20 seconds, so the host's function timeout must be at least 60 seconds.
- The MongoDB connection is reused across invocations through a module-level cached client.

The host is decided in Phase 7, using an ADR. Nothing in the code may depend on one vendor.

### 4.3 API conventions

- Base path `/api/v1`. Breaking changes go to `/api/v2`.
- JSON only. Every request body and query is parsed with a shared Zod schema. Unknown fields are stripped. Bodies must be `application/json` and are limited to 64 KB by default (`PAYLOAD_TOO_LARGE`, 413). Authentication runs before validation, so anonymous callers learn nothing about a route's input shape.
- Auth: `Authorization: Bearer <accessToken>`. Every route except `auth/*` and `health` requires it.
- **Ownership is always derived from the token.** The API never takes a `userId` from the client, and every repository query includes `userId`.
- Errors use one envelope: `{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] }, "requestId": "..." }`.
- Pagination is cursor-based: `?limit=20&cursor=<opaque>` returns `{ items, nextCursor }`.
- Timestamps are ISO-8601 UTC. Day-scoped data (food logs) also carries the user's `localDate` (`YYYY-MM-DD`) and IANA `timezone`.
- Units: the API stores metric (kg, cm, g, kcal). The client converts for display based on the user's preference.
- Idempotency: create endpoints that the client may retry (log food, finish workout) accept an `Idempotency-Key` header.

### 4.4 API surface (v1)

| Area | Endpoint | Purpose |
|---|---|---|
| Auth | `POST /auth/register` | Email + password sign-up (`201`, signed in, verification code emailed) |
| | `POST /auth/login` | Returns access + refresh. Generic error for a wrong email or password |
| | `POST /auth/refresh` | Rotates the refresh token. Reusing an old one revokes the whole family |
| | `POST /auth/logout` | Revokes the refresh token family (`204`, idempotent) |
| | `POST /auth/verify-email` | Bearer. Confirms the email with the 6-digit code |
| | `POST /auth/verify-email/resend` | Bearer. Sends a new code (`202`) |
| | `POST /auth/password/forgot` | Emails a reset code. Always `202`, so it never reveals whether an account exists |
| | `POST /auth/password/reset` | Email + code + new password (`204`). Revokes every session |
| | `POST /auth/google` | Google ID-token sign-in (Phase 1b) |
| Me | `GET /me` (done) | User, profile, fitness, diet, units, consents and the active nutrition targets |
| | `PATCH /me` (done) | Onboarding answers and preferences, by section. Profile, fitness and diet need the health-data consent (`403` otherwise). Completes onboarding and recalculates today's targets when their inputs change. Only ever the caller's own document. 30 per 15 min per user |
| | `GET /me/export` | Full data export (JSON) |
| | `DELETE /me` | Account and data deletion (asynchronous hard delete) |
| | `PUT /me/consents` (done) | `{ aiFoodPhotos?: boolean, aiBodyPhotos?: boolean, storeBodyPhotos?: boolean }` (at least one) grants (with time and policy version) or withdraws the AI food-photo, AI body-photo and progress-photo storage consents. Withdrawing `storeBodyPhotos` deletes every progress photo and its encrypted bytes first; withdrawing `aiBodyPhotos` deletes unsaved body-scan results. Returns the `GET /me` body. 20 per 15 min per user |
| Uploads | `POST /uploads` | Returns a presigned PUT URL plus `mediaId` for an allowed kind (`food_photo`, `body_photo`, `progress_photo`) |
| Foods | (no search endpoint) | The food catalogue (153 USDA-sourced foods, `CATALOGUE_FOODS`) is code in `@fito/shared`, like the exercise library. The app searches it together with the user's custom foods on the device (`createFoodIndex`: normalised words, Indian romanisation folding such as aa/ee/oo and bh/dh/kh, aliases, prefixes, one typo for words of 4+ letters, plurals), so search is instant and works offline. The server checks every catalogue id against the same list |
| | `GET /foods/custom`, `POST /foods/custom` (done) | List your own foods; create one (`201`) from per-100 g values plus up to 4 servings. Zod schema plus plausibility checks (macros ≤ 100 g, kcal consistent with macros), at most 300 per user |
| | `PUT/DELETE /foods/custom/:id` (done) | Replace or delete (`204`) one of your own foods; `404` for anyone else's or a malformed id. Deleting removes it from favourites; logged entries keep their values. Custom-food writes: 60 per 15 min |
| | `GET /foods/favourites` (done) | Your favourites as full food views, newest first |
| | `PUT/DELETE /foods/favourites/:source/:id` (done) | Add (idempotent; the food must exist and be yours) or remove a favourite; returns the list. 120 per 15 min |
| | `GET /foods/recents` (done) | `{ recent, frequent }`: the 20 newest distinct foods you logged and the 8 most logged in 30 days (2+ times), each with its last portion and meal, derived from `food_log_entries` |
| | `GET /foods/barcode/:code` | Barcode lookup (planned, with Open Food Facts) |
| Food log | `GET /food-logs?date=` (done) | The day's entries grouped into breakfast, lunch, dinner and snacks, with totals. Dates from 30 days back to tomorrow, in the user's time zone. Manual entries include `food` and `portion` |
| | `POST /food-logs/entries` (done) | `{ localDate, meal, items: [{ food: { source, id }, portion: { unit: "g" \| servingId, amount } }] }`, 1–12 items; the same food may repeat. Grams are whole numbers 1–2000; servings in quarter steps 0.25–20, resolving to 1–2000 g. The server looks up each food (custom foods only for their owner) and computes grams and nutrients; the request carries no nutrient values. `201` with the day |
| | `DELETE /food-logs/entries/:id` (done) | Remove one of your own entries (`404` for anyone else's). Returns the day |
| | `PATCH /food-logs/entries/:id` (done) | `{ portion?, meal? }`: rescales from the entry's stored per-100 g values, or moves it to another meal of the same day. AI scan entries change by grams only. Returns the day |
| Food scan (AI) | `POST /scans/food` (done) `{ image: { mimeType, data } }` | Photo inline as base64 (JPEG, PNG or WebP, at most 1.5 MB decoded, checked by magic bytes). Needs the `aiFoodPhotos` consent (`403` otherwise) and `GEMINI_API_KEY` (`503` otherwise). Returns a 24-hour draft: items with portion, grams, per-100 g and portion nutrients, confidence (0–1 plus high/medium/low) and an uncertainty note. 10 per 10 min and 60 per day per user. The photo is never stored |
| | `POST /scans/food/:id/confirm` (done) | `{ meal, localDate, items: [{ itemId, name, grams }] }`. Turns the edited items into log entries; the server recomputes nutrients from per-100 g × grams, so the client never sends nutrient values. Once only (`409` after), `404` when expired or someone else's |
| Targets | `GET /targets`, `POST /targets/calculate` | Deterministic TDEE and macro targets (shared calculator) |
| Diet plan (AI) | `POST /diet-plans/generate` | Draft plan |
| | `GET /diet-plans`, `GET/PATCH /diet-plans/:id`, `POST /diet-plans/:id/activate` | |
| Exercises | (no endpoint) | The curated library (about 60 exercises, with muscles, equipment and instructions) is code in `@fito/shared` (`EXERCISES`, `searchExercises`), so browsing and search work offline. Sessions and plans store its stable slug as `exerciseId`, and the server rejects unknown slugs |
| | `GET /exercises/:id/progress` (done) | Your own per-exercise history: the last 50 sessions (oldest first) with top weight, best e1RM, volume and reps, plus your records. `404` for an unknown exercise |
| | `GET /exercises/last-performance?ids=a,b` (done) | Your most recent sets for each listed exercise, for the "previous" column |
| Workout plans | `GET /workout-plans`, `POST /workout-plans` (done) | List your plans; create one (`201`). Splits: `ppl`, `upper_lower`, `bro_split`, `full_body`, `custom`. 1–7 days, 1–15 exercises a day, at most 20 plans. Your first plan becomes active |
| | `GET/PUT/DELETE /workout-plans/:id` (done) | Read, replace or archive (`{ deleted: true }`) one of your own plans; `404` for anyone else's |
| | `POST /workout-plans/:id/activate` (done) | Make it the active plan (one active plan per user, enforced by a partial unique index) |
| Workout plan (AI) | `POST /workout-plans/generate` | Draft programme (Phase 4) |
| Workouts | `POST /workouts` (done) | Uploads a **finished** session once, with a client-generated `clientId` (idempotent: a retry returns the same workout with `200` instead of `201`). Sets carry only type, weight (kg) and reps; the server computes volume, e1RM (Epley), totals and PRs and updates `exercise_records`. Start ≤ 30 days ago, end ≤ now + 5 min, ≤ 8 h, ≤ 300 sets. Plan IDs must be your own |
| | `GET /workouts?cursor=` (done), `GET /workouts/:id` (done), `DELETE /workouts/:id` (done) | History in pages of 20 (newest first); detail; delete (records are rebuilt from the remaining sessions) |
| Training | `GET /training/summary` (done) | Dashboard: this week (Mon–Sun in your time zone), weekly streak, totals, the active plan and its next day, recent workouts and PRs |

Diary writes (scan confirm, add, edit, delete) share one limit of 120 per 15 min per user. On the device, every diary write returns the day, which goes straight into the shared diary store (Nutrition tab and Home update without another request); Progress nutrition analytics and recent foods are marked stale and refetch on their next view.

Workout writes are rate limited to 120 per 15 min per user. The planned in-progress sync (`PATCH /workouts/:id`, `/finish`) was replaced by local persistence on the phone plus one idempotent upload on finish; offline finishes are queued and retried.
| Body | `GET /body/measurements?cursor=` (done) | Your measurement history, newest day first, pages of 30 |
| | `POST /body/measurements` (done) | `{ localDate, weightKg?, bodyFatPct?, circumferencesCm?: { chest, waist, hips, arms, thighs, calves } }`, at least one value. Merges into that day's manual entry (one per day). Dates from 730 days back to today in your time zone. A new latest weight recalculates today's nutrition targets |
| | `PUT/DELETE /body/measurements/:id` (done) | Replace or delete one of your own entries (`404` for anyone else's). Writes: 120 per 15 min |
| Progress photos | `GET /progress-photos?pose=&cursor=` (done) | Metadata only (no image, no URL), newest day first, pages of 30, with a total. Needs the `storeBodyPhotos` consent (`403`) |
| | `POST /progress-photos` (done) | `{ pose, localDate, image, thumbnail }`: JPEG only (≤ 1.5 MB and ≤ 150 KB decoded), checked and stripped of EXIF/XMP/comments on the server, then encrypted (AES-256-GCM) into `media_objects`. `503` without `MEDIA_ENCRYPTION_KEY`. 30 an hour, at most 500 photos |
| | `GET /progress-photos/:id/image?variant=thumb\|full` (done) | The decrypted image as base64 JSON for its owner only, `Cache-Control: private, no-store`. 600 per 15 min |
| | `DELETE /progress-photos/:id` (done) | Deletes the photo and both encrypted objects |
| Body scan (AI) | `POST /scans/body` (done) | `{ requestId (UUID), photos: [{ pose, image: { mimeType: "image/jpeg", data } }] }`, one to three distinct poses, each ≤ 1 MB with a short edge ≥ 480 px. Needs `consents.aiBodyPhotos` (`403` with reason `AI_BODY_PHOTOS_CONSENT_REQUIRED`). JPEG checked and stripped of metadata, sent once to Gemini (`store: false`), never stored. Returns a draft (`201`, or `200` replaying the same `requestId`; `409` while it is still running). 3 per 10 min and 10 a day per user. `503` without `GEMINI_API_KEY` or when the AI fails or times out |
| | `GET /scans/body?cursor=` (done) | Saved scans, newest first, pages of 20 |
| | `GET/DELETE /scans/body/:id` (done) | A draft or saved scan of your own (`404` for anyone else's). Deleting leaves kept photos in the photo timeline |
| | `POST /scans/body/:id/save` (done) | `{ photoIds?: string[] }`: keeps the result in history, optionally linked to your own progress photos (uploaded through `POST /progress-photos`, so they need `storeBodyPhotos`). `409` for an unanalysable result |
| Progress (done) | `GET /progress/body` | Daily weight, body-fat and circumference series (last 730 days, latest entry per day) and the weight goal |
| | `GET /progress/training` | 26 weeks and 12 months of sessions, active days, volume, sets and time; 12-week consistency against the profile's training days; streaks; working sets per muscle (28 days). From `workout_sessions` |
| | `GET /progress/strength` | Per exercise: best e1RM (or reps for bodyweight), the last 12 sessions' trend and change. Aggregated from `workout_sessions` |
| | `GET /progress/nutrition?days=7\|30\|90` | Daily kcal and macros from `food_log_entries`, each day's target from `nutrition_targets`, averages over logged days and adherence |
| | `GET /progress/achievements` | 22 achievements computed from your own data, all-time records from `exercise_records`, recent PRs |
| | `GET/PUT /progress/goals` | `{ weightKg \| null }`. The start is your latest logged weight (`409` without one); milestones at 25/50/75/100 % |

Progress analytics are computed on request from the existing collections. Nothing is copied into a second store, so deleting a workout or a diary entry changes the charts at once.
| Assistant (AI) | `POST /assistant/conversations` | |
| | `POST /assistant/conversations/:id/messages` | Streams the reply (SSE) |
| | `GET /assistant/conversations[/:id]` | |
| | `DELETE /assistant/conversations/:id` | |
| Ops | `GET /health` | Liveness (always 200) plus `database: ok \| unavailable \| not_configured` (no auth, no details) |

## 5. AI integration (Gemini)

The AI Food Scanner is built (`modules/nutrition`, `server/ai`). The other AI features follow in Phases 4 to 6 inside the same boundaries.

- **Server-only.** `server/ai/gemini.ts` is the only code that talks to Gemini. It calls the REST Interactions API (`POST /v1beta/interactions`, `Api-Revision: 2026-05-20`) with `fetch`, sends the key in the `x-goog-api-key` header (never in a URL), sets `store: false`, and never reads or logs upstream error bodies. The mobile package has no Gemini dependency or key. The logger also redacts anything that looks like a Google API key.
- **Failure mapping:** timeouts, 429, 401/403, 4xx rejections, 5xx, incomplete and non-JSON answers become typed `AiCallError`s. The service retries once for upstream, incomplete, invalid-JSON and schema failures, then answers `503 AI_UNAVAILABLE` (or `429` when Gemini itself is rate limiting). Every attempt is recorded in `ai_requests` as metadata only.
- **Structured outputs.** Every feature except the assistant asks for JSON with a response schema and validates the result with Zod. If validation fails, the request is retried once and then returns a typed `AI_UNAVAILABLE` error. The API never passes unvalidated model output through.
- **Model selection** is configured per feature through environment variables (`GEMINI_MODEL_FOOD_SCAN` and so on), so a model can change without a code change. Each `ai_requests` record stores the model and prompt version used.
- **Grounding in deterministic data:**
  - Food scan (built): Gemini identifies each item (with Indian dishes named as eaten, e.g. dal tadka, roti), estimates the portion in grams and its nutrients per 100 g as served, with a confidence and a short uncertainty note. The server makes the numbers consistent before anyone sees them: macros capped at 100 g per 100 g, fibre at most carbs, and kcal replaced by the value implied by the macros when it is off by more than 20 % (such items lose 15 % confidence). Portion nutrients are always per-100 g × grams on the server. All values are shown as AI estimates; matching to a food database comes with Phase 3 logging.
  - Diet plan: calorie and macro targets come from the shared deterministic calculator (Mifflin–St Jeor plus an activity factor). Gemini only arranges foods to meet those targets, and the server checks that the plan totals fall within tolerance.
  - Workout plan: Gemini may only use exercise IDs from the curated library. The server rejects unknown IDs and checks weekly volume per muscle group.
  - Assistant: the user's own aggregates (recent workouts, targets, adherence) are retrieved server-side and passed as context. The model has no direct database access.
- **Quotas and cost:** limits per user per feature per day are kept in `ai_usage` and checked before each call, along with a global circuit breaker on spend.
- **Safety:** system prompts forbid medical diagnosis. Body-scan output is framed as an estimate, never shows "body fat %" as a precise figure, and includes a disclaimer. Content suggesting disordered eating, or extreme calorie targets, is caught server-side by hard floors on calories and rate of loss.
- **Data handling:** only the paid Gemini API tier may receive user data. The unpaid tier's terms allow Google to use submitted content to improve its products, which is not acceptable for body photos. Images are sent inline for the duration of the request and are not stored with the AI provider.

## 6. Media pipeline

**Food scans today:** there is no object storage yet, so the food scanner does not use this pipeline. The app downscales the photo to 1280 px (re-encoded as JPEG, which strips EXIF/GPS) and sends it inline in `POST /scans/food`. The server checks it, passes it to Gemini for that one request and keeps nothing: no file, no bytes in MongoDB, no image in logs. Food photo retention needs a separate opt-in once storage exists.

1. The client captures an image, downscales it to at most 1600px on the long edge, re-encodes it as JPEG (which **strips EXIF/GPS**), and sends `POST /uploads { kind }` to get a presigned PUT URL (5-minute expiry, content-type and size limits).
2. The client uploads straight to the private bucket. The API never buffers large uploads.
3. The client references the returned `mediaId` in the feature call. The server checks that the media belongs to the requesting user and is of the right kind.
4. Images are read back only through presigned GET URLs with short expiry (about 10 minutes). The bucket is never public.
5. Retention: food photos are deleted after 30 days by default. Body and progress photos are kept until the user deletes them. Body-scan photos are analysed only and never stored by the scan; the user can choose, per scan, to also keep them in the encrypted progress-photo timeline (which needs its own `storeBodyPhotos` consent).

**Progress photos today (built):** until an object-storage provider is chosen, progress photos are stored encrypted in MongoDB instead of a bucket. The app downscales each photo to 1440 px plus a 360 px thumbnail and re-encodes it as JPEG. The server accepts JPEG only, checks the structure, strips APP1–APP15 segments (EXIF, XMP, GPS) except the ICC profile, as well as comments, and encrypts each image with AES-256-GCM under `MEDIA_ENCRYPTION_KEY` (32 bytes, server-only). The owner's id and the object's id are bound in as associated data, so ciphertext copied to another user or document fails to decrypt. There are no URLs: images are returned only to their owner, as base64 JSON from an authenticated request with `Cache-Control: private, no-store`, and the app keeps them in memory only (never on disk), dropping them when the account changes. The `media_objects` collection is the one place to change when photos move to a bucket.

## 7. Security requirements

| # | Requirement |
|---|---|
| S1 | No secrets in the mobile bundle. Only `EXPO_PUBLIC_API_URL` is public. CI fails if a known secret pattern (Google API key, Mongo URI, PEM) appears under `apps/mobile`. |
| S2 | Server env is validated at boot with Zod and the server refuses to start if anything is missing. `.env*` files are git-ignored, and `.env.example` lists names only. |
| S3 | Passwords are hashed with Argon2id (or bcrypt cost 12 if native builds fail on the host). Minimum length 10, checked against a breached-password list in Phase 7. |
| S4 | Access JWT of 15 minutes, signed with an asymmetric key (EdDSA via `jose`). Refresh tokens are random 256-bit values stored **hashed**, rotate on every use, and a reused token revokes its whole token family. |
| S5 | Every query is scoped by `userId` taken from the token. Tests prove that user A cannot read or change user B's resources (IDOR tests for every resource). |
| S6 | Rate limits on auth (per IP and per email), uploads and AI endpoints. Generic messages on login failure. |
| S7 | Input validation on every endpoint with Zod (size limits, enums, number ranges such as weight between 20 and 400 kg). |
| S8 | Uploads: presigned with fixed content-type (`image/jpeg`, `image/png`, `image/webp`) and a maximum size of 8 MB. The server checks the magic bytes before sending an image to AI. |
| S9 | Transport: HTTPS only. Android `usesCleartextTraffic` stays false in release builds. HSTS on the API. |
| S10 | Logging: structured logs with a request ID. **No** tokens, passwords, image URLs or health values in logs. |
| S11 | Dependencies: `npm audit` in CI, Dependabot or Renovate, and lockfile committed. |
| S12 | MongoDB Atlas: a dedicated database user with least privilege, an IP access list or private endpoint, encryption at rest (Atlas default), and backups enabled. |
| S13 | Prompt-injection hygiene: user text and image content are always passed as data in their own input fields. Tool or database access is never granted to the model. |

## 8. Privacy requirements

Fitness, body measurements and body photos are **sensitive personal (health-related) data**. Possible jurisdictions include GDPR (EU/UK), India's DPDP Act 2023 and US state laws such as CCPA/CPRA and Washington's My Health My Data Act. Legal review is needed before public launch.

- **Explicit, granular consent** during onboarding and in settings. Built: (0) processing body measurements, goals, injuries and diet answers to personalise the plan, which is required to onboard, asked before any of that is collected, and recorded as `consents.healthData` with time and policy version (`HEALTH_DATA_POLICY_VERSION`). The server refuses those sections without it. Built: (a) AI processing of food photos, asked in the scanner before the first photo, recorded as `consents.aiFoodPhotos`, enforced by `POST /scans/food`, and withdrawable in Profile → Privacy. Built: (c) storing progress photos, asked on the Progress → Photos screen before the first photo, recorded as `consents.storeBodyPhotos` (`STORE_BODY_PHOTOS_POLICY_VERSION`), enforced by every `/progress-photos` endpoint; withdrawing it deletes every photo. Built: (b) AI processing of body photos, asked in the body scanner before the first photo, recorded as `consents.aiBodyPhotos` (`AI_BODY_PHOTOS_POLICY_VERSION`), enforced by `POST /scans/body`, and withdrawable in Profile → Privacy (which deletes unsaved results). Each consent can be withdrawn; withdrawing (0) will mean deleting the profile, with `DELETE /me`.
- **Logs never carry health values:** `PATCH /me` logs only which sections changed.
- **Data minimisation:** collect only what a feature needs. Body scans work without the user's face, and the capture guide frames from the neck down.
- **Export and deletion:** `GET /me/export` and `DELETE /me`. Deletion removes database documents and storage objects within 30 days, and backups age out according to the Atlas retention period.
- **No selling or advertising use** of health data. No third-party analytics SDKs receive health values. Crash reporting, if added, has PII scrubbing turned on.
- **Store compliance:** the Google Play Data safety form and Health apps declaration, Apple privacy nutrition labels, and camera permission strings that explain the purpose.
- **Not a medical device.** In-app disclaimers on body scan, diet plans and the assistant. Users under 16 cannot sign up, and age is collected at onboarding.
- **Legal documents (drafts, Phase 2.1).** The Privacy Policy, Terms & Conditions, the three consent texts (AI food scan, AI body scan, progress photo storage) and the Account Deletion and Data Retention policy live in `packages/shared/src/legal`, written from what is built. Each consent text carries the same version the server records with that consent. Missing business details are `[[TO BE PROVIDED: …]]` placeholders defined once in `legal/business.ts`; the app highlights them and shows a draft banner while any remain, and tests reject any email address, web address or phone number outside a placeholder. The app shows the documents at `/legal/[id]` in every session state: linked from sign-up, from each consent prompt and permission card, and from Profile → Privacy → Policies. **Before launch:** review by an Indian legal professional, a decision on the minimum age (the app accepts 16+, while the DPDP Act treats under-18s as children needing verifiable parental consent and the Gemini API terms exclude apps likely to be used by under-18s), the business details, and public web pages for the policy and deletion request (Phase 2.1 step 5).

## 9. Testing strategy

| Level | Tooling | Scope |
|---|---|---|
| Shared unit | Vitest | Calculators (TDEE, macros, e1RM, volume), unit conversion, schemas |
| API unit | Vitest | Services, using in-memory repositories or `mongodb-memory-server` |
| API integration | Vitest + `mongodb-memory-server` | Route handlers end to end: auth, validation, ownership (IDOR), pagination, idempotency |
| AI contract | Vitest with recorded fixtures | Schema validation of real recorded Gemini responses, retry and failure paths. No live calls in CI |
| AI evaluation | Manual or script runs against a labelled image set | Food-scan accuracy, plan validity. Run before any prompt or model change |
| Mobile unit/component | Jest (`jest-expo`) + React Native Testing Library | UI kit components, feature hooks, form validation |
| E2E | Maestro, on the Android emulator (`Medium_Phone_API_36.1`) | Critical flows: sign-up → onboarding → log food → run a workout |
| Static | `tsc --noEmit`, ESLint, Prettier | Every package |
| Security | `npm audit`, secret scan, IDOR test suite | CI |

CI (GitHub Actions) runs typecheck, lint and unit plus integration tests on every PR. E2E runs before each release. A phase is complete only when its tests have **actually been run** and pass.

## 10. Architecture decisions to confirm

These are proposed defaults. Each becomes an ADR in `docs/adr/` when it is decided.

1. **Auth — decided (December 2026):** custom email+password on our API, no Clerk or Auth0. Google sign-in follows in Phase 1b, once email+password is complete. Codes, not links, are used for verification and reset, because they work in Expo Go and need no deep-link or universal-link setup.
2. **Object storage:** Cloudflare R2 (no egress fees, proposed), AWS S3, or Google Cloud Storage.
3. **Food database:** USDA FoodData Central (generic foods) plus Open Food Facts (barcodes) is proposed. Licensing and attribution need checking.
4. **Exercise library:** a curated in-house seed set (proposed, so we control quality and media licensing) or a licensed dataset.
5. **API host:** Vercel, or a container on Render, Fly.io or Cloud Run.
