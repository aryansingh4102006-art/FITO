# FITO Development Roadmap

## Sequencing

The deterministic core comes first and AI comes on top. Food logging, workout tracking and measurements must be solid before AI writes into them, because every AI feature produces data in those same structures. Each phase ends with a working, tested Android build.

**Definition of done (every phase):**
- Typecheck, lint and all tests pass, **as run in CI or locally, with the output shown**.
- New endpoints have integration tests, including ownership (IDOR) tests.
- New UI uses design-system components only. It has been checked on the Android emulator, and on iOS where available.
- There are no secrets in the mobile package, and the secret scan passes.
- The docs are updated (schema, API table, ADRs).

---

## Phase 0: Foundation

**0.1 Planning** ✅
- [x] Environment inspection
- [x] README, ARCHITECTURE, DATABASE_SCHEMA, DESIGN_SYSTEM, DEVELOPMENT_ROADMAP

**0.2 Environment fixes** (developer machine)
- [x] Set `ANDROID_HOME` and add `platform-tools` and `emulator` to the user PATH (done 2026-12-19)
- [ ] Set `JAVA_HOME` to the Android Studio JBR (or to JDK 17) permanently. Not needed for Expo Go, only for `npm run android` (local dev builds)
- [x] Confirm the emulator `Medium_Phone_API_36.1` boots (cold boot needed: `-no-snapshot-load`)

**0.3 Workspace scaffold** ✅ (except the secret scan)
- [x] `git init`, `.gitignore` (node_modules, .env*, android/, ios/, .expo), `.editorconfig`, `.nvmrc`
- [x] Root `package.json` with npm workspaces, and `tsconfig.base.json` (strict)
- [x] `apps/mobile`: Expo SDK 58, TypeScript, Expo Router (`create-expo-app`, blank TypeScript template, routes in `src/app`)
- [x] `apps/api`: Next.js (App Router, TypeScript, no UI), with a `GET /api/v1/health` route
- [x] `packages/shared`: Zod, consumed as TypeScript source (Metro, and `transpilePackages` in Next)
- [x] ESLint and Prettier shared config, plus import-boundary rules (ARCHITECTURE §3.2)
- [x] Test runners: Vitest (shared, api) and Jest with `jest-expo` and RNTL (mobile)
- [x] GitHub Actions CI: install → typecheck → lint → format check → test → Android export (`.github/workflows/ci.yml`, Phase 2.0)
- [ ] Secret scan in CI

**0.4 Design foundation** (in progress)
- [x] `theme/tokens.ts` from DESIGN_SYSTEM.md
- [ ] Contrast ratios measured and recorded
- [x] Fonts loaded (Barlow Condensed, Inter)
- [x] Primitives: `Text`, `PressableScale`, `Icon`, `Screen` (`Box`/`Stack`/`Row` deferred: plain `View` + tokens so far)
- [x] Core components: `Button`, `Card`, `Badge`, `StatTile`, `ListItem`, `EmptyState`, `ProgressRing`, `MacroBar`, `ScreenHeader`, `SectionHeader`
- [ ] Remaining components: `TextField`, `Chip`, `Skeleton`, `Toast` (built with the first feature that needs them)
- [x] Tab shell (Home, Nutrition, Train, Progress, Profile) with real empty states
- [ ] A dev-only component gallery route, excluded from release builds

**0.5 Backend foundation** ✅ in code (Atlas setup is a developer action, below)
- [x] `server/config/env.ts` (Zod-validated) and `apps/api/.env.example`. Errors name variables, never values. Production without `MONGODB_URI`/`MONGODB_DB_NAME` exits at boot (`src/instrumentation-node.ts`), verified with `next start`
- [x] MongoDB client singleton (`server/db/client.ts`, survives hot reload, retries after a failed connect), typed collections for `users` and `refresh_tokens`, declared indexes plus the deploy step `npm run db:indexes --workspace @fito/api`
- [x] `withHandler` (`server/http/handler.ts`): request ID, JSON body size limit (64 KB, `PAYLOAD_TOO_LARGE`), Zod parsing of body/query/params with unknown fields stripped, auth hook (`Authenticator`; the JWT verifier arrives in Phase 1), error envelope, one access log line per request
- [x] Structured JSON logger (`server/log/logger.ts`) with key redaction and secret scrubbing (S10)
- [x] `GET /health` reports `database: ok | unavailable | not_configured` (no details). Profile screen shows it in words
- [x] Tests: Vitest with `mongodb-memory-server` (39 API tests: env, logger, handler, db and indexes, health, errors), including running the index script against a real `mongod`
- [ ] **Developer action, Atlas:** dev project and cluster, a least-privilege database user (readWrite on `fito_dev` only), IP access list. Put the URI in `apps/api/.env.local`, then run `npm run db:indexes --workspace @fito/api`
- [ ] Deferred to Phase 1b: the `authProviders` unique index. As written in DATABASE_SCHEMA.md it would reject a second password-only user (see the note there)

**Exit:** the Android dev build runs the tab shell against the local API health endpoint, and CI is green.

## Phase 1: Accounts and onboarding ✅ (1b, Google sign-in, remains)

**1.1 Email and password authentication** ✅ (custom auth, approved December 2026)
- [x] `POST /auth/register|login|refresh|logout`, `GET /me`, Argon2id (m=19 MiB, t=2, p=1), 15-minute EdDSA access tokens (`jose`), opaque refresh tokens stored as SHA-256 and rotated on every use, with reuse detection that revokes the whole family (S3, S4, S6)
- [x] Every authenticated request checks that its session is still active, so logout and password reset take effect immediately, not after up to 15 minutes
- [x] Email verification and password reset with 6-digit codes: HMAC-hashed, 15-minute TTL, 5 attempts. Forgot-password answers `202` whether or not the account exists. A reset signs out every device and sends a "password changed" email
- [x] Rate limits (per IP behind a trusted proxy, per email, per user) in MongoDB with hashed keys, and `Retry-After`. Login has a generic error and an equal-cost check for unknown emails
- [x] Email over SMTP (`nodemailer`), or printed to the terminal in development. Sent after the response, so timing doesn't reveal whether an account exists
- [x] Mobile: Welcome, Sign in, Create account, Forgot and Reset password, Verify email, and "Can't reach FITO" screens. Refresh token in the Keystore/Keychain via `expo-secure-store`, access token in memory only. Single-flight refresh, retry once on 401, `Stack.Protected` route guards, Account section on Profile
- [x] Tests: API integration tests against an in-memory MongoDB (rotation, reuse, races, revocation, codes, rate limits, enumeration, validation, 503 without config), session manager, token storage, client, forms and route guards. Smoke-tested end to end against `next start` with real SMTP delivery
- [ ] Create the Atlas dev cluster, set the six values in `apps/api/.env.local`, and run `npm run db:indexes` (see README)
- [ ] Before production: pick an email provider (SMTP), and set `TRUST_PROXY=true` behind the host's proxy

**1.2 Onboarding and targets** ✅
- [x] Shared contracts (`schemas/me.ts`): profile, fitness, diet, preferences and consent sections, with the calculator's plausible ranges, minimum age 16, distinct-option lists, IANA time zone and control-character checks. Imperial height helpers and `localDateIn`
- [x] `PATCH /me` and the full `GET /me`: section-by-section updates of the caller's own document only, health-data consent required (`403`), onboarding completes when every section exists, starting weight → `body_measurements`, today's `nutrition_targets` upserted from the shared calculator (recalculated when profile or fitness change), rate limited, no health values in logs
- [x] `user.onboardingCompleted` in every auth response, so the app routes new accounts to onboarding
- [x] Mobile onboarding: 8 animated steps (consent first, then about you, body with kg·cm / lb·ft, goal, experience, training, limitations, nutrition), glowing step progress, choice cards and chips, Android back between steps, readable per-step validation in the user's units, then a plan reveal that shows the targets and how they were worked out
- [x] Home shows the user's own targets (greeting by name, calories card, an explanation of maintenance and the goal adjustment); the preview dataset is now only for development preview mode
- [x] Profile: "Your plan" summary and **Update my answers**, which reruns the flow prefilled (without the consent step) and recalculates
- [x] New design-system components: `ChoiceCard`, `Chip`, `SegmentedControl`, `StepProgress`
- [x] Tests: API (consent gate, completion, exact calculator output, safety floor, same-day recalculation, weight history, time zones, validation details, IDOR and mass assignment, rate limit, log redaction), shared schemas and units, draft logic and unit conversion, the `/me` store (account switches drop stale data), the full onboarding walkthrough, edit mode, components, Home and route guards. Smoke-tested over HTTP against `next start`
- [ ] Settings beyond units (notifications, privacy controls) and consent withdrawal, which goes with `DELETE /me` and data export
- [ ] Phase 1b: Google sign-in (`POST /auth/google`)

**Exit:** a new user can sign up, onboard and see their personal targets on Home. The IDOR and token-reuse tests pass.

## Phase 2: Workout tracker (no AI) ✅

Built: bundled exercise library with search and filters, plan templates (PPL, Upper/Lower, Bro Split, Full Body) and a custom plan editor, the live session (sets, reps, weight, set types, rest timer, saved on the phone and queued when offline), server-computed volume, e1RM and PRs, history, per-exercise progression charts, and the Train dashboard plus Home's workout card, week strip and PR list. Still open: exercise media (licensing), Maestro E2E, timed and distance exercises.


- Seed a curated exercise library (JSON in the repo, plus a seed script). Media licensing is resolved first
- Exercise browser with filters, and an exercise detail screen
- Workout session: start (empty or from a template), add exercises, `SetRow` logging, `RestTimer`, offline-safe local persistence, finish → server summary (volume, PRs)
- History, per-exercise history, e1RM, and `exercise_records`
- Manually created workout plans and templates (this structure is what the AI planner fills later)

**Exit:** a full workout can be logged offline and it syncs. PRs are detected correctly, as covered by calculator tests. Maestro E2E covers "log a workout".

## Phase 3: Nutrition logging and the AI Food Scanner (scanner ✅, manual logging and food database ✅)

Built: the **AI Food Scanner** end to end. Camera and gallery capture with preview and retake, the `aiFoodPhotos` consent (withdrawable in Profile), Gemini recognition through the API with Indian-meal-aware prompts, confidence and uncertainty, server-side plausibility checks, an editable result (names, grams, meal), confirm into the diary, and a Nutrition tab diary with day navigation, meal sections, totals and delete. Home fills the calorie and macro rings from the diary. Photos are sent inline and never stored. Still to do in this phase: the items below except where noted.

Built (manual logging): a **bundled food catalogue** of 153 common Indian and international foods generated from USDA FoodData Central (SR Legacy 2018 and FNDDS 2021-2023, public domain), every value traceable to its FDC record and mixed dishes flagged approximate; on-device **search** that copes with Indian spellings (chapathi/chapati, daal/dal, idly/idli, dahi, aloo, bhindi…), category filters, suggestions, favourites, recent and frequent foods with one-tap add; a **food detail** screen with servings or grams and live totals; **custom foods** (create, edit, delete, owner only, server-validated); **meal logging** of several foods at once (same food more than once allowed) with server-computed nutrients; **edit** an entry's quantity or meal, and remove it. Writes update the diary store, so the Nutrition tab and Home update at once; Progress nutrition analytics and recents refetch on next view.

- Food database: ✅ bundled USDA catalogue, search, custom foods. Remaining: barcode scan and Open Food Facts for packaged and branded foods; more regional dishes (poha, lassi, jalebi, gulab jamun, masala chai and others are not in USDA and need a vetted source)
- Day food log, meal sections, edit and delete: ✅. Remaining: idempotent create (`idempotencyKey`) for retries over a bad network
- Media pipeline: presigned uploads, EXIF stripping on the client, retention job
- **AI Food Scanner:** ✅ Gemini module (`server/ai`), structured output with a schema, confidence, draft → user edits → confirm → log entries, per-user limits, `ai_requests` logging. Remaining: matching to the food DB, a labelled evaluation image set and its documented results, recorded live-response fixtures

**Exit:** a scan → edit → confirm flow writes correct log entries. Recorded-fixture contract tests pass. The evaluation results are documented.

## Phase 4: AI Workout Planner and AI Diet Planner

- Workout planner: input from the profile, output restricted to library exercise IDs, server-side volume and structure validation, draft review and edit, activate. Today's planned workout appears on Home
- Diet planner: targets from the deterministic calculator, AI meal arrangement, a server-side check that totals stay within tolerance, diet constraints and allergies enforced, safety floors
- Each planner can be regenerated, with quotas

**Exit:** generated plans always pass validation, and invalid model output is rejected with tests. Users can edit everything.

## Home dashboard redesign ✅

- [x] Header: greeting with the profile name, today's date, an initials avatar that opens Profile, the weekly training streak. No notification bell: FITO has no notifications yet
- [x] Daily overview: calorie ring (eaten against target, remaining or over) plus protein, carbs and fat rings, from `/me` targets and today's diary; an honest "targets not set" card instead of invented numbers
- [x] The AI Food Scanner as a full-width lime CTA directly under the overview
- [x] Workout: today's plan day with **Start workout** (starts the plan day on the phone and opens the session), **Resume** for a workout in progress (shown even offline), a done state with time, sets and volume, and a no-plan state (start empty or choose a plan); this week against the profile's training days
- [x] Body progress: latest weight, change over about 30 days, a 90-day sparkline and the weight goal bar (from `/progress/body`)
- [x] Weekly activity: Monday–Sunday dots, workouts against target, active days, 12-week consistency (from `/progress/training`), volume and time
- [x] Quick actions: log food, start workout, add weight, view progress
- [x] Every section loads, fails (with offline wording and retry) and empties on its own; the rest of Home keeps working. No new endpoints or dependencies: Home reuses the existing stores and caches
- [x] Responsive ring size and a 2×2 quick-action grid under 360 dp; entrance animations and ring/goal-bar fills switch off under Reduce Motion

### Bottom navigation ✅

- [x] Custom tab bar: Home, Nutrition, Scan, Progress, Profile as five equal tabs on a rounded near-black bar, lime active state, safe-area padding, hidden while the keyboard is open
- [x] Scan is an ordinary tab in third place that opens the existing scanner (`/scan/food`); disabled in the account-less development preview. The earlier floating scan button was dropped
- [x] Train left the bar but stays a route (`href: null`), with all workout features intact: reached from Home's Workout section and quick actions, Progress, and the workout screens

### Home v2 ✅

- [x] FITO wordmark and tagline, "Welcome back, {first name}!", and a goal chip with the profile's real goal (opens the profile answers to change it). No illustration asset exists, so the hero art is the F mark in lime light
- [x] "Calories Today" card with the date, animated ring, eaten / target, remaining and a message from the actual ratio
- [x] Three macro cards (protein blue, carbs orange, fats purple; the macro colours changed app-wide)
- [x] Glowing "Scan Your Food" card opening the existing scanner
- [x] Today's Meals from the same diary day as the calories (no extra request): edit, delete with confirmation, "View All" to Nutrition, an empty state. Meal icons instead of thumbnails: FITO stores no food photos
- [x] Your Goals: calories, protein and workouts this week. No water goal: FITO does not track water
- [x] The existing workout, body, weekly activity and quick-action sections kept below

**Still open:** a notifications feature (and then its bell), a profile photo instead of initials, food thumbnails (needs stored food photos), and checking it on a physical phone.

## Progress & Analytics ✅ (built ahead of Phases 5 and 6)

- [x] Body weight (daily / weekly / monthly charts), body fat and six circumferences, one manual entry per day, imperial display
- [x] Weight goal with 25/50/75/100 % milestones, from the latest logged weight
- [x] Training frequency, volume, time and 12-week consistency; streaks; sets per muscle; strength trends per exercise, all computed from `workout_sessions` and `exercise_records`
- [x] Nutrition trends (7/30/90 days) and adherence from `food_log_entries` and `nutrition_targets`
- [x] 22 achievements and all-time personal records from the user's own data
- [x] Private progress-photo timeline: consent gate, encrypted at rest in `media_objects`, metadata stripped on the server, owner-only reads, side-by-side comparison, delete one or all
- [x] Charts in `src/ui/charts` (react-native-svg + Reanimated, no chart library); this settles the chart-library decision

**Still open:** a pose guide for the photo timeline (`CameraFrame`), moving photos to object storage.

## Phase 5: Body Transformation Tracker and AI Body Scanner

- Measurements (weight, circumferences), progress photos with a pose guide (`CameraFrame`), timeline, side-by-side comparison
- **AI Body Scanner:** an explicit consent gate, guided capture (neck down), a range-based non-medical estimate, comparison with the previous scan, an "analyse only, don't keep" option, and the disclaimer
- [x] AI Body Scanner built: `consents.aiBodyPhotos` gate (separate from food photos and photo storage), guided front/side/back capture with a neck-to-feet frame, self-timer, front/back camera and gallery, on-device orientation and resolution checks, review and retake, `POST /scans/body` (Gemini, server-side, photos never stored), cautious observations with confidence and limitations, a body-fat range only when estimable (whole numbers, ≥ 5 points), a deterministic side-by-side with the last saved scan, a Body Scan History section in Progress, and optional keeping of the photos in the encrypted timeline
- Still open for the scanner: an on-device pose or lighting model (today the AI reports those quality issues after upload), and physical-device testing of capture

**Exit:** consent withdrawal stops processing and photo deletion removes the storage objects, both verified by tests.

## Phase 6: Progress Analytics and AI Fitness Assistant

- Analytics endpoints (aggregation pipelines) and charts (ADR for the chart library): strength, volume per muscle, nutrition adherence, weight trend (moving average)
- **Assistant:** streaming chat, context built server-side from the user's aggregates, a refusal policy (medical), conversation history and deletion

**Exit:** the charts are correct against fixture data. The assistant's context never includes another user's data, which is covered by tests.

## Phase 7: Hardening and release (Android, then iOS)

- Data export and account deletion (end to end), breached-password check, rate-limit tuning
- Performance: start-up time, list virtualisation, image caching. Accessibility audit with TalkBack
- Crash reporting with PII scrubbing (ADR)
- EAS Build and Submit setup, signing keys, release channels
- Play Console: Data safety form, Health apps declaration, privacy policy URL, content rating
- API production host (ADR), Atlas production cluster with backups and alerts
- iOS: build, VoiceOver pass, permission strings, App Store privacy labels

**Exit:** a closed testing track on Google Play, and a TestFlight build for iOS.

---

## Open decisions (they block the phase shown)

| Decision | Needed by |
|---|---|
| Object storage provider (R2 / S3 / GCS) | Phase 3 (avatar upload could move it to Phase 1) |
| Food database sources and licences | Decided for the catalogue: USDA FoodData Central (public domain). Open Food Facts (ODbL) still to decide with barcode scan |
| Exercise library source and demo-media licensing | Phase 2 |
| Chart library | Decided: in-house SVG charts (`src/ui/charts`) |
| API hosting | Phase 7, though staging is needed by Phase 3 |
| Gemini paid tier and billing account | Phase 3 |

## Next step

The AI Food Scanner is done; it needs `GEMINI_API_KEY` (paid tier) in `apps/api/.env.local` and `npm run db:indexes` for its TTL indexes. The workout tracker (Phase 2) is done; run `npm run db:indexes --workspace @fito/api` for its indexes. Progress & Analytics is done; it needs `MEDIA_ENCRYPTION_KEY` (`npm run media:key --workspace @fito/api`) in `apps/api/.env.local` for photos, and `npm run db:indexes --workspace @fito/api` for its indexes. The Home redesign is done. Manual nutrition logging and the food database are done; run `npm run db:indexes --workspace @fito/api` for the `foods`, `food_favourites` and recent-foods indexes. Next, once this phase is validated on a device: barcode scan with Open Food Facts, or Phase 1b (Google sign-in). The account-data work owed before public launch (`GET /me/export`, `DELETE /me` with consent withdrawal) can go in alongside either.

The database and auth secrets are still optional in development: the API runs without them and the account endpoints answer `503`. Real accounts need the Atlas dev cluster (README, "Accounts").

Still open from Phase 0: a secret scan in CI (0.3), measured contrast ratios and the dev-only component gallery (0.4), and `JAVA_HOME` (0.2).
