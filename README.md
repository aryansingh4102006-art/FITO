# FITO

An AI-powered fitness and body transformation app for people who train in the gym. FITO tracks nutrition, scans food, analyses physique progress, builds personalised workouts and diets, and shows how your body changes over time.

> **Status:** Phase 0 foundation. The monorepo, design system, five-tab shell and Home dashboard are in place. The backend foundation is done: validated env, MongoDB client and indexes, `withHandler`, a structured logger, and a health endpoint with a database ping. Next is Phase 1 (accounts). No AI features yet (by design).

## Documentation

| Document | What it covers |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | System design, monorepo layout, mobile and backend structure, API boundaries, AI integration, security, privacy and testing |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | MongoDB collections, document shapes, indexes and retention rules |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Design tokens, typography, motion and the reusable UI component set |
| [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) | Phased delivery plan with exit criteria for each phase |

## Product features

1. **AI Food Scanner**: photograph a meal and get the foods it contains with estimated portions and macros, which you confirm before they are logged.
   **Food logging** (built): search 153 common Indian and international foods from USDA FoodData Central (works offline, understands spellings like chapathi, daal and idly), log several foods to a meal by serving or grams, edit or remove entries, and keep custom foods, favourites and recent foods.
2. **AI Body Scanner**: guided photos that give a non-medical estimate of physique changes over time.
3. **AI Workout Planner**: a programme built from your goal, experience, equipment and schedule.
4. **Workout Tracker**: log sets, reps, load and RPE, with rest timers and history for each exercise.
5. **AI Diet Planner**: calorie and macro targets plus meal plans that respect your dietary constraints.
6. **AI Fitness Assistant**: a chat assistant that answers using your own logged data.
7. **Body Transformation Tracker**: weight, measurements and progress photos on a timeline.
8. **Progress Analytics**: trends for strength, volume, nutrition adherence and body composition.

## Technology

| Layer | Choice |
|---|---|
| Mobile | Expo (SDK 58, the current release), React Native, TypeScript, Expo Router |
| Backend | Next.js (App Router route handlers) on Node.js, TypeScript |
| Database | MongoDB Atlas |
| AI | Google Gemini API, called **only from the backend** |
| Shared | npm workspaces monorepo with a shared package for Zod schemas and types |

Android is the first target. Everything is built so that it also works on iOS.

## Repository layout (planned)

```
FITO/
├── apps/
│   ├── mobile/        # Expo app (Android first, iOS compatible)
│   └── api/           # Next.js backend: REST API at /api/v1, the only holder of secrets
├── packages/
│   └── shared/        # Zod schemas, DTO types, constants shared by mobile and api
├── docs/              # Decision records (ADRs) and later documentation
└── *.md               # These planning documents
```

## Development environment

Checked on 2026-12-18 on the primary development machine (Windows 11):

| Tool | Found | Status |
|---|---|---|
| Node.js | v24.22.0 | OK |
| npm | 11.19.1 | OK. This is the package manager the project uses (npm workspaces) |
| Git | 2.55.0 | OK. Global `user.name` is configured |
| Expo | `npx expo` / `create-expo-app@5.0.0` available from the npm registry | OK. No global install needed |
| EAS CLI | Not installed (latest on npm is 28.5.0) | Install when cloud builds are needed (Phase 7) |
| Android SDK | `%LOCALAPPDATA%\Android\Sdk`: platform android-36.1, build-tools 36.0.0 and 36.1.0, emulator, AVD `Medium_Phone_API_36.1` | OK |
| `ANDROID_HOME` | Set (user variable, 2026-12-19) | OK |
| `adb`, `emulator` on PATH | Yes (`%ANDROID_HOME%\platform-tools`, `%ANDROID_HOME%\emulator`) | OK in new terminals |
| MongoDB for tests | `mongodb-memory-server` downloads `mongod` 8.3 on first test run (about 880 MB, cached in `~/.cache/mongodb-binaries`) | OK |
| Java on PATH | Temurin JDK **25.0.2** | **Risk.** React Native's Android Gradle build is tested against JDK 17. JDK 25 is likely to fail |
| Android Studio JBR | JDK 21.0.9 | Usable. JDK 17 is the safest choice |

### Required environment fixes before the first Android build

Use the JDK that ships with Android Studio, or install JDK 17, and point the build at it. Set these as **user** environment variables (System Properties → Environment Variables), then open a new terminal:

```
JAVA_HOME    = C:\Program Files\Android\Android Studio\jbr
ANDROID_HOME = C:\Users\Acer\AppData\Local\Android\Sdk
PATH        += %ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator
```

Then check each one:

```
java -version            # should report 17.x or 21.x, not 25
adb version
emulator -list-avds      # should list Medium_Phone_API_36.1
```

If the Gradle build fails on JDK 21, install Temurin JDK 17 and set `JAVA_HOME` to it.

## Getting started

Verified toolchain: Expo SDK 58 (React Native 0.88.2, React 19.3), Next.js 16.5, TypeScript 6.0, Zod 4, ESLint 9, Jest 30 with jest-expo, and Vitest 5.

```
npm install                  # from the repo root (npm workspaces)
npm run dev:mobile           # Metro + QR code: open FITO in Expo Go on your phone
npm run dev:api              # API on http://localhost:3000 → GET /api/v1/health
npm run android              # expo run:android: dev build on the emulator + Metro (needs JAVA_HOME)
npm run check                # typecheck + lint + format check + all tests
```

**API configuration:** copy `apps/api/.env.example` to `apps/api/.env.local` (git-ignored) and set `MONGODB_URI`. Without it, development still runs and `/health` reports `"database": "not_configured"`. Production refuses to start without `MONGODB_URI` and `MONGODB_DB_NAME`. After the database is set up, and on every deploy, apply the indexes:

```
npm run db:indexes --workspace @fito/api
```

**Accounts (email and password):** sign-up, sign-in and the rest of the auth flow need signing keys as well as the database. Generate them once and paste the two lines into `apps/api/.env.local`:

```
npm run auth:keys --workspace @fito/api   # prints JWT_PRIVATE_KEY and AUTH_CODE_SECRET
```

Without the keys, the auth endpoints answer `503` and the app shows the error on the sign-in screen. Without `SMTP_URL` and `EMAIL_FROM`, development prints each email (with its 6-digit code) in the API terminal. Production refuses to start without all six values: `MONGODB_URI`, `MONGODB_DB_NAME`, `JWT_PRIVATE_KEY`, `AUTH_CODE_SECRET`, `SMTP_URL` and `EMAIL_FROM`. Rotating `JWT_PRIVATE_KEY` signs everyone out within 15 minutes, when their access tokens expire. Rotating `AUTH_CODE_SECRET` invalidates codes that are still outstanding.

**Root `overrides`:** `package.json` pins `react-server-dom-webpack` to `19.3.0`. Without it, npm picks 19.3.1, which needs `react@^19.3.1`. That conflict with Expo SDK 58's `react@19.3.0` makes npm nest `expo-router` inside `apps/mobile`, where the Expo CLI cannot find it ("Cannot find module 'expo-router/internal/testing'"). Remove the override only when moving to a React version it no longer conflicts with.

Per-workspace commands:

```
npm run test --workspace @fito/mobile        # Jest + React Native Testing Library
npm run test --workspace @fito/api           # Vitest
npm run test --workspace @fito/shared        # Vitest
node apps/mobile/scripts/generate-icons.mjs  # regenerate the app icon and splash PNGs
```

**Mobile configuration:** copy `apps/mobile/.env.example` to `apps/mobile/.env`. It holds **public values only** (`EXPO_PUBLIC_API_URL`). Development builds default to `http://10.0.2.2:3000` on the Android emulator. On a physical phone running Expo Go, set it to your PC's LAN address, e.g. `EXPO_PUBLIC_API_URL=http://192.168.1.9:3000`. The phone and the PC must be on the same Wi-Fi, and Windows Firewall must allow Node on private networks.

**Signing in:** the app opens on the Welcome screen. Create an account, then enter the code from the verification email (or from the API terminal in development). The refresh token is kept in the Android Keystore or iOS Keychain through `expo-secure-store`, which Expo Go includes. Development builds also offer **Explore with preview data** on the Welcome screen, which skips sign-in. Release builds don't have it.

**Onboarding:** a new account goes through eight short steps (privacy consent first, then about you, body, goal, experience, training, limitations and nutrition) and gets daily calorie and macro targets calculated on the server. Home then shows those targets; Profile → **Update my answers** changes them and recalculates. After pulling this version, run `npm run db:indexes --workspace @fito/api` again: it adds the `nutrition_targets` and `body_measurements` indexes.

**Food logging:** Nutrition → **Search foods** (or a meal's **+**), or Home → **Log food**. After pulling this version, run `npm run db:indexes --workspace @fito/api` again: it adds the `foods`, `food_favourites` and recent-foods indexes. The catalogue ships with the app; its values come from USDA FoodData Central (public domain) and each food records its FDC id. To rebuild it, download the SR Legacy and FNDDS "Full Download" CSV sets from https://fdc.nal.usda.gov/download-datasets, unzip them into `<dir>/sr` and `<dir>/survey`, and run:

```
npm run catalogue:build --workspace @fito/shared -- <dir>
```

**AI Food Scanner:** Home → **AI SCAN**, or Nutrition → **Scan your food**. It needs a Gemini key on the server only:

```
# apps/api/.env.local (never in apps/mobile)
GEMINI_API_KEY=...                 # from Google AI Studio, on a billing-enabled (paid tier) project
GEMINI_MODEL_FOOD_SCAN=gemini-3.6-flash   # optional; this is the default
```

Restart the API after adding it, then run `npm run db:indexes --workspace @fito/api` (it adds the `food_scans`, `food_log_entries` and `ai_requests` indexes, including the 24-hour draft TTL). Without the key, the API logs a warning at boot and the scanner shows "Food scanning is not set up on this server yet." (`503`); nothing is faked. Use the paid tier: the free tier's terms allow Google to use submitted content. Photos are downscaled on the phone, sent once, and never stored. The camera needs a physical phone; on the emulator, use the gallery.

**Workout tracker:** the **Train** tab. Pick a template (PPL, Upper/Lower, Bro Split, Full Body) or build a custom plan, browse the exercise library, start a workout (from the plan's next day or empty), log weight and reps, tick sets to start the rest timer, and finish. The server computes volume and PRs; the workout appears in history, per-exercise progress and Home's workout card and week strip. The workout in progress is saved on the phone, so closing the app doesn't lose it; finishing offline queues the upload and it syncs when you're back online. After pulling this version, run `npm run db:indexes --workspace @fito/api` again: it adds the `workout_plans`, `workout_sessions` and `exercise_records` indexes.

**Progress:** the **Progress** tab charts body weight (day / week / month), measurements (chest, waist, hips, arms, thighs, calves), a weight goal with milestones, training frequency, volume and consistency, strength per exercise, nutrition trends, achievements and personal records, all computed on the server from what you've logged. **Private progress photos** are encrypted on the server and need one more server-only key:

```
npm run media:key --workspace @fito/api   # prints MEDIA_ENCRYPTION_KEY=...; add that line to apps/api/.env.local
```

Restart the API after adding it. Keep the key safe: without it, stored photos can't be decrypted. Without the key, photo uploads answer "Photo storage isn't set up on this server yet, so nothing was saved." (`503`) and everything else works. After pulling this version, run `npm run db:indexes --workspace @fito/api` again: it adds the `body_measurements`, `progress_photos` and `media_objects` indexes.

**AI body scan:** Progress → **Body Scan History** → **Start a body scan** (or `/scan/body`). It asks for its own consent (AI analysis of body photos), then guides front, side and back photos, sends them once to the API, which analyses them with Gemini and keeps only the written result. It uses the same `GEMINI_API_KEY` (paid tier); `GEMINI_MODEL_BODY_SCAN` optionally picks a different model (it defaults to the food-scan model). Keeping the photos is optional and uses the progress-photo timeline, so it also needs `MEDIA_ENCRYPTION_KEY` and the photo-storage consent. After pulling this version, run `npm run db:indexes --workspace @fito/api` again: it adds the `body_scans` indexes (including the 24-hour draft TTL).

**Account deletion receipts:** when the app deletes an account it sends a random 256-bit receipt with `POST /api/v1/me/delete`, keeps it in the phone's secure storage, and later asks `POST /api/v1/account-deletions/status` whether that deletion finished, because the account's sessions end as soon as deletion starts. The server keeps only the receipt's SHA-256 hash and the account id, for 30 days. After pulling this version, run `npm run db:indexes --workspace @fito/api` again (and as a deploy step on every environment): it adds the `account_deletion_receipts` indexes, including the 30-day TTL. Without them the receipt documents are never removed (status checks still treat expired receipts as `not_found`), and the unique index that keeps one receipt to one account is missing. Limitation: if the phone gets no `deleted` answer within those 30 days (it stays offline, or the app is not opened), every later check says `not_found`, and the deleted account's workouts stay on that phone until the app's data is cleared. They are never deleted on a guess.

**Dashboard data:** Home shows your targets filled by what you've logged with the scanner, plus your training week. The labelled **preview dataset** appears only in development builds, in **Explore with preview data** mode.

**Emulator note:** if `Medium_Phone_API_36.1` closes straight after booting, cold-boot it with `emulator -avd Medium_Phone_API_36.1 -no-snapshot-load`.

## Continuous integration

### Required Node.js version

Node.js **24** (`.nvmrc` says `24`; `package.json` `engines` requires `>=24.3.0`). CI installs the latest Node 24 release from `.nvmrc`; development uses v24.22.0. With nvm: `nvm use` from the repo root. Use npm 11 (bundled with Node 24) and keep `package-lock.json` committed: CI installs exactly what it locks.

### Running the checks locally

```
npm ci                       # clean install from the lockfile (what CI does)
npm run check                # typecheck → lint → format check → all tests; stops at the first failure

# the same checks one at a time, as CI runs them
npm run typecheck
npm run lint
npm run format:check         # if it fails: npm run format, then review the diff
npm run test --workspace @fito/shared
npm run test --workspace @fito/api       # first run downloads MongoDB (~880 MB, cached)
npm run test --workspace @fito/mobile

# the Android export CI runs (from apps/mobile)
cd apps/mobile && npx expo export --platform android --output-dir dist-android
```

None of these need secrets. API tests use an in-memory MongoDB and fake AI and email clients. Mobile tests mock the network. The export builds without a production API URL. `dist-android/` is git-ignored.

### What CI runs

`.github/workflows/ci.yml` runs on every push and every pull request, on `ubuntu-latest`. It has no secrets and read-only repository access. A newer push to the same branch cancels the older run. It has two jobs, which run in parallel:

| Job | Steps (in order) | Time limit |
|---|---|---|
| **Typecheck, lint, format and tests** | `npm ci` → typecheck → lint → format check → shared tests → API tests → mobile tests | 30 min |
| **Android export (Expo)** | `npm ci` → `expo export --platform android` → prints the bundle size | 20 min |

npm downloads and the MongoDB test binary are cached between runs. Both caches are keyed on `package-lock.json`. The export proves the JavaScript bundle compiles for Android. It is not a signed APK or AAB, and nothing is uploaded or deployed.

### Reading a CI failure

Open the failed run, then the red job. The first red step says what broke. Its log ends with the details. Reproduce the failure locally with the matching command above.

| Red step | What it means | What to do |
|---|---|---|
| Install dependencies | `package-lock.json` is out of step with a `package.json`, or a package failed to download | Run `npm install` locally, then commit the updated lockfile. Never hand-edit it |
| Typecheck | A TypeScript error. The log shows `file(line,col): error TS…` | Run `npm run typecheck` |
| Lint | An ESLint rule failed. The log names the file, line and rule | Run `npm run lint`. Fix the code rather than disabling the rule |
| Format check | A file isn't Prettier-formatted. The log lists the files | Run `npm run format`, then commit |
| Test shared / API / mobile | A test failed. Search the log for `FAIL` (Jest) or `×` / `FAIL` (Vitest) to find the test name and assertion | Run that workspace's tests. Add a file path to run one file |
| Export Android bundle | Metro couldn't bundle the app, usually a bad import or a missing asset | Run the export command from `apps/mobile` |

A **timeout** reads `Exceeded timeout of 15000 ms` (Jest) or `Test timed out in 20000ms` (Vitest). Whole-screen mobile tests have 15 s, because they take 1–4 s when the machine is idle and 2–3× longer when it is busy. API tests have 20 s, with 60 s for setup. If a test still times out, look for a missing `await` or a `waitFor` that never matches before assuming the machine was slow. Re-run the job once. If it times out again, treat it as a real failure. Don't raise the limit or skip the test.

## Ground rules

- **No secrets in the mobile app.** The Gemini key, the MongoDB URI and the JWT signing keys exist only on the server. Any `EXPO_PUBLIC_*` variable ends up in the app bundle, so those variables may hold only public values such as the API base URL.
- **No placeholder implementations** for real functionality. A feature is either built properly or not built yet.
- **AI output is a suggestion.** Every AI result is validated against a schema, and the user can edit it before it changes any of their data.
- **Health data is sensitive.** See the Security and Privacy section of [ARCHITECTURE.md](ARCHITECTURE.md).
- **Test claims must be real.** A phase is done only when its tests have been run and pass.
