# FITO Design System

The look is **premium dark fitness technology**: a near-black green-tinted canvas, lime energy accents, bold condensed headlines, generous rounded cards and restrained motion. Photography carries the emotion. The UI stays quiet and precise.

All values below are implemented in `apps/mobile/src/theme/tokens.ts`. Components consume tokens only, so **raw hex values or magic numbers in feature code are a lint error**.

## 1. Color

### 1.1 Core palette

| Token | Value | Use |
|---|---|---|
| `color.bg` | `#080B09` | App background |
| `color.bgElevated` | `#0E1310` | Sheets, tab bar, modal backdrop surface |
| `color.card` | `#151B17` | Cards |
| `color.cardHover` / pressed | `#1B231E` | Pressed state of cards and list rows |
| `color.border` | `#232C26` | Hairline borders and dividers |
| `color.borderStrong` | `#2F3A33` | Input borders |
| `color.primary` | `#A3E635` | Primary actions, active states, key metrics |
| `color.primaryPressed` | `#8FCC2B` | Pressed primary |
| `color.onPrimary` | `#0A0F0B` | Text and icons on lime |
| `color.secondary` | `#16C784` | Success, positive trends, completed sets, workout goals |
| `color.textPrimary` | `#F2F5F3` | Headlines, body |
| `color.textSecondary` | `#A3ADA6` | Supporting text |
| `color.textMuted` | `#858F88` | Captions, placeholders, disabled |
| `color.warning` | `#F5B83D` | Caution, near limits |
| `color.danger` | `#F25C54` | Destructive, errors |
| `color.info` | `#5AB8F0` | Informational |
| `color.overlay` | `rgba(8,11,9,0.72)` | Scrims over photography |

### 1.2 Data colors (charts and macros)

| Token | Value | Meaning |
|---|---|---|
| `data.kcal` | `#A3E635` | Calories |
| `data.protein` | `#4FA8FF` | Protein (blue, 6.9:1 on `card`) |
| `data.carbs` | `#FF9F43` | Carbs (orange, 8.5:1 on `card`) |
| `data.fat` | `#B388FF` | Fat (purple, 6.5:1 on `card`) |
| `data.neutral` | `#3A463E` | Remaining / track |

Macro colors are always paired with a label or icon. Color is never the only signal. They apply everywhere macros appear (Home, Nutrition, Progress, onboarding plan reveal, scanner pills); changed from green / blue / amber to blue / orange / purple in the Home v2 redesign.

### 1.3 Gradients

- `gradient.primaryGlow`: `#A3E635` → `#16C784` at 135°. Used **sparingly**: the hero ring and the scan CTA.
- `gradient.photoScrim`: transparent → `#080B09` at 90%, bottom to top, over photography so text stays legible.
- `gradient.launchBackdrop`: `#0D160E` → `bg` → `#050706`, top to bottom. Launch screen only: a faint lime cast settling into the base.
- `gradient.launchSweep`: transparent → `primary` → `secondary`. The launch loader's moving segment only.

### 1.4 Contrast

Target WCAG 2.x AA.

**Requirement:** every text colour token (`textPrimary`, `textSecondary`, `textMuted`) reaches at least **4.5:1** on every surface text can sit on. Those surfaces are `bg`, `bgElevated`, `card` and `cardPressed`, plus each colour of `gradient.heroCard`. `textMuted` carries essential text too (consent notes, disclaimers, field hints, placeholders, inactive tab labels), so it is held to the same bar; there is no "non-essential" exception. `src/theme/__tests__/contrast.test.ts` enforces this, and a token change that breaks it fails the tests.

Measured ratios (WCAG 2.x relative luminance, rounded to 2 decimals for display; the tests compare unrounded values):

| Text | `bg` | `bgElevated` | `card` | `cardPressed` | hero `#1A2A12` | hero `#121A14` |
|---|---|---|---|---|---|---|
| `textPrimary` `#F2F5F3` | 18.01 | 17.09 | 15.93 | 14.65 | 13.82 | 16.16 |
| `textSecondary` `#A3ADA6` | 8.55 | 8.12 | 7.56 | 6.96 | 6.57 | 7.68 |
| `textMuted` `#858F88` | 5.91 | 5.61 | 5.23 | 4.81 | 4.54 | 5.31 |

- `onPrimary` on `primary`: 12.82.
- Macro colours on `card` (always paired with a label): protein 6.98, carbs 8.57, fat 6.56; each is at least 6:1.
- Hierarchy: `textMuted` stays darker than `textSecondary`, which stays darker than `textPrimary` (perceived lightness L* about 58, 70 and 96).
- `textMuted` was `#6B756E` until Phase 2.2, which measured 3.17 to 4.13 on these surfaces and failed AA.
- `primary` lime as **text** on `card` measures 11.60, so it meets the 4.5:1 normal-text threshold as well as the large-text one. Its use (actions, active states, key metrics; see §1.1) is a design role, not a contrast limit.

**Disabled-control exemption.** A disabled or loading `Button` is drawn at 50% opacity, so its label falls below 4.5:1. The disabled primary button measures 3.84 on `bg`, 3.95 on `bgElevated` and 4.04 on `card`. WCAG 1.4.3 exempts text in inactive user-interface components, so this is accepted. The control must still expose `accessibilityState.disabled`, and the reason it is unavailable must be clear from the surrounding text or form errors. The exemption covers disabled controls only, never ordinary text.

## 2. Typography

| Role | Family | Notes |
|---|---|---|
| Display / headings / numbers | **Barlow Condensed** (600, 700, 800) | Bold, athletic and condensed. Big numbers fit on small screens |
| Body / UI | **Inter** (400, 500, 600, 700) | Highly legible at small sizes, with tabular figures |

Both are open-licensed (SIL OFL) Google Fonts, loaded with `@expo-google-fonts/*`. The native splash screen stays up until the fonts are ready (see §8, Launch).

### Scale

| Token | Family / weight | Size / line height | Use |
|---|---|---|---|
| `display.xl` | Barlow Condensed 800 | 48 / 52 | Hero metric (kcal left, weight) |
| `display.lg` | Barlow Condensed 700 | 36 / 40 | Screen hero titles |
| `heading.lg` | Barlow Condensed 700 | 28 / 32 | Screen titles |
| `heading.md` | Barlow Condensed 700 | 22 / 26 | Card titles |
| `heading.sm` | Inter 700 | 17 / 22 | Section titles |
| `body.lg` | Inter 500 | 16 / 24 | Primary body |
| `body.md` | Inter 400 | 14 / 20 | Default body |
| `body.sm` | Inter 400 | 12 / 16 | Secondary |
| `label.md` | Inter 600 | 14 / 18 | Buttons, tabs |
| `label.sm` | Inter 600, uppercase, letter spacing +0.8 | 11 / 14 | Eyebrows, chip text |
| `numeric.md` | Inter 600, `tabular-nums` | 16 / 20 | Set rows, tables, timers |

Dynamic type: text scales with the OS font size up to a maximum of 1.3×, so layouts never clip at that size.

## 3. Spacing, radius and layout

**Spacing** uses a 4pt base: `space.0=0, 1=4, 2=8, 3=12, 4=16, 5=20, 6=24, 8=32, 10=40, 12=48, 16=64`.

**Radius:**

| Token | Value | Use |
|---|---|---|
| `radius.sm` | 10 | Chips, small inputs |
| `radius.md` | 14 | Buttons, inputs |
| `radius.lg` | 20 | Standard cards |
| `radius.xl` | 24 | Hero cards, sheets |
| `radius.full` | 999 | Pills, avatars, rings |

**Layout:**
- Screen horizontal padding is `space.5` (20).
- Gap between cards is `space.3` (12).
- Card inner padding is `space.4` to `space.5`.
- Minimum touch target is 48×48 dp (Android guideline). Hit slop is added where the visible element is smaller.
- Safe areas come from `react-native-safe-area-context`. Content clears the tab bar.

## 4. Elevation

On a dark UI, depth comes from **surface lightness and borders**, not heavy shadows.

| Level | Surface | Border | Shadow |
|---|---|---|---|
| 0 | `bg` | none | none |
| 1 | `card` | `border` 1px | none |
| 2 | `bgElevated` (sheets) | `border` 1px top | `0 -8 24 rgba(0,0,0,0.5)` |
| Accent | `card` | `primary` at 40% opacity, 1px | soft lime glow `0 0 24 rgba(163,230,53,0.18)`. Used for one focal element per screen at most |

## 5. Motion

Motion should be subtle, quick and purposeful. It is implemented with Reanimated on the UI thread.

| Token | Value | Use |
|---|---|---|
| `motion.fast` | 120 ms | Press feedback, toggles |
| `motion.base` | 220 ms | Card enter, tab content |
| `motion.slow` | 400 ms | Progress rings, chart draw |
| `easing.standard` | cubic-bezier(0.2, 0, 0, 1) | Most transitions |
| `easing.emphasized` | cubic-bezier(0.3, 0, 0, 1.2) | Celebratory moments (PR hit) |
| `spring.press` | damping 18, stiffness 300 | Press scale 1 → 0.97 |

Rules:
- Honour **Reduce Motion**: `useReducedMotion()` replaces movement with simple fades, and ring and chart draw become instant.
- Haptics through `expo-haptics`: light on set completion, success on a PR or a confirmed scan. Never on scrolling.
- No looping decorative animation, apart from the scan-in-progress indicator and the launch screen (§8), which loops only while start-up is genuinely in progress.

## 6. Iconography and imagery

- **Icons:** one outline icon set, Lucide (`lucide-react-native`), at 1.75px stroke and sizes 20 and 24. It is wrapped in `<Icon name>` so the set can be swapped later.
- **Photography:** high-contrast, low-key gym imagery with a dark or green grade. It must be **properly licensed**: commissioned, or from a stock licence that allows commercial use in an app. Licence records go in `assets/LICENSES.md`. No unlicensed web images.
- Photos always sit under `gradient.photoScrim` when text is overlaid.
- Images are shown with `expo-image`, with a placeholder colour of `card` and a cross-fade of `motion.base`.

## 7. Component inventory

Every component lives in `src/ui`, is typed, accepts `testID`, has accessibility props, and is covered by a component test.

### Primitives
| Component | Notes |
|---|---|
| `Text` | `variant` = typography token, `color` = color token. Wraps RN `Text` with font mapping and `maxFontSizeMultiplier` |
| `Box` / `Stack` / `Row` | Layout via token props (`p`, `gap`, `bg`, `radius`) |
| `Pressable` | Press scale, haptic option, ripple off, minimum hit area |
| `Icon` | Wrapper around Lucide |
| `Screen` | Safe area, background, optional scroll, standard padding, keyboard avoidance |

### Components
| Component | Variants / props |
|---|---|
| `Button` | `primary` (lime fill), `secondary` (card fill + border), `ghost`, `danger`. Sizes `md` and `lg`. `loading`, `disabled`, `leftIcon` |
| `IconButton` | ✅ Built. Round, 40/48, `default` / `primary` / `ghost`, required `accessibilityLabel` |
| `Card` | `default`, `accent`, `media` (photo background + scrim). Pressable or static |
| `TextField` | Label, helper and error text, `unit` suffix (kg, cm, g), numeric keypad modes. Integrates with react-hook-form |
| `NumberStepper` | For weight and reps. Long-press repeat, configurable step |
| `SegmentedControl` | ✅ Built. Two to four options with a sliding lime thumb (spring, off under reduced motion). `radiogroup` semantics. Used for units; later for ranges (1W / 1M / 3M / 1Y) |
| `Chip` | ✅ Built. Toggle pill: `multiple` (checkbox, with a check icon) or `single` (radio). Lime fill when selected. Equipment, injuries, allergies, days, durations |
| `ChoiceCard` | ✅ Built. Large selectable card: icon tile, title, one-line description, radio or check indicator. Selected = `primaryTint` fill + `primaryBorder`. Goals, experience, activity, diet |
| `StepProgress` | ✅ Built. Multi-step flows: label + "n / N", 6 pt track with an animated lime→green gradient fill. `progressbar` role announcing "Step n of N: label" |
| `Checkbox` | ✅ Built. Consent and terms: label, error, `checkbox` semantics |
| `Toggle` | ✅ Built (`ui/components/Toggle`). ON/OFF switch: 56 × 32 dp track inside a 64 × 48 dp touch target; lime `primary` track with a dark knob when on, muted `dataColors.neutral` track with a grey knob when off; the knob slides and the colour fades over `motion.base` (instant under Reduce Motion). `busy` shows a spinner in the knob and ignores presses. `switch` semantics with checked, disabled and busy states. It shows the value it is given: callers move it only when the server confirms |
| `ConfirmDialog` | ✅ Built (`ui/components/ConfirmDialog`). Confirmation before an action that deletes data, in place of the white system Alert on Android: a `scrim` backdrop (`#080B09` at 88 %), a `card` (`#151B17`) with 24 dp corners and a `warningBorder` hairline, a 48 dp amber warning icon on `warningTint`, a `heading.md` title (header role) and `body.md` `textSecondary` message, then Cancel (outlined, on `bg`) and an amber `warning` confirm with dark text, both ≥ 48 dp. Fades in with the card scaling from 94 % over 200 ms (none under Reduce Motion). Cancel, Android Back and a tap outside all cancel; the backdrop is hidden from screen readers. The text scrolls and the buttons wrap with large accessibility text |
| `Badge` | PR, AI, Draft, Estimated |
| `ProgressRing` | Calories or goal ring with animated sweep |
| `MacroBar` | Stacked protein/carbs/fat with labels |
| `StatTile` | Label, big number, unit, trend delta (colour plus arrow icon) |
| `ListItem` | Leading icon or image, title, subtitle, trailing value or chevron |
| `SetRow` | ✅ Built (`features/training`). Set number or type letter (tap to cycle W/D/F), previous, weight and reps inputs with the previous value as placeholder, lime done check. Done rows tint `primaryTint` |
| `RestTimer` | ✅ Built as `RestTimerBar`: countdown with a lime progress track, −15 s, +15 s and skip |
| `BottomSheet` | Modal sheet (`@gorhom/bottom-sheet`, decided when first needed) |
| `EmptyState` | Illustration or icon, message, CTA |
| `Skeleton` | Shimmer-free pulse in `card` / `cardHover` |
| `Toast` | Success, error and info |
| `ConfidenceIndicator` | ✅ Built in the scanner (`ScanItemCard`, `CONFIDENCE_COPY`): `Badge` in `primary` (high), `neutral` (medium) or `warning` (low) tone with the words "High / Medium / Low confidence", never colour alone, with the uncertainty note under it |
| `AIDisclaimer` | A standard non-medical notice block |
| `CameraFrame` | ✅ Built for food as `ScanFrame`: lime corner brackets; while analysing, a lime scan line sweeps the frame (looping only during the request, removed under Reduce Motion) |
| `ScanFoodButton` | ✅ Built. Lime `primary` gradient CTA with a scan icon: "Scan your food" in Nutrition (`nutrition-scan`) |
| `ScanFoodCard` | ✅ Built (`features/dashboard`). Home's scanner CTA (`home-scan`): `scanCard` gradient, 1.5 dp lime border and lime glow, a camera in lime viewfinder corners, "Scan Your Food" / "Get instant nutrition analysis", an arrow in a `primaryTint` circle |
| `FitoMark` | ✅ Built (`src/ui`). The F mark as SVG (launch screen, Home header and hero art) |
| `NutrientPills` | ✅ Built. Protein / carbs / fat / fibre values in compact pills using the macro data colours |
| `ProgressChart` | ✅ Built (`features/training`). `react-native-svg` line chart of an exercise's e1RM, top weight or volume over sessions, lime line and dots, empty state under two points |
| `ChartContainer` | Title, range control, loading and empty states around a chart |
| `LineChart` | ✅ Built (`src/ui/charts`). Points spaced by date, monotone curve (never overshoots the data) with a lime gradient area, nice-number gridlines, dashed target line, optional second series. Draws in with a stroke animation (static under Reduce Motion). Drag to scrub: a guide, dot and value label follow the finger. TalkBack: adjustable, swipe up/down steps through points and announces each value |
| `BarChart` | ✅ Built. Bars grow in (spring, off under Reduce Motion), tap one to select it and read its value, optional dashed target line. Used for training frequency, volume and time, and daily macros |
| `Sparkline` | ✅ Built. Small trend line for list rows (strength) |
| Progress cards | ✅ Built (`features/progress`). Goal card with a milestone track, weight card (Day / Week / Month), measurement tiles with change, training card (frequency, volume, time, consistency, muscle sets), nutrition card (7/30/90 days, macro picker, averages, adherence), achievement badges, private photo tiles with a lock note |

## 8. Screen patterns

- **Bottom navigation** (✅ built, `features/navigation/FitoTabBar`, used by `app/(tabs)/_layout.tsx`): five equal tabs, Home, Nutrition, Scan, Progress, Profile, on a `bgElevated` bar with 24 dp rounded top corners and a hairline `borderStrong` edge, 60 dp tall plus the bottom safe-area inset (gesture or button navigation). Each tab is a 24 dp icon over an 11 pt label (shrinks to fit on narrow phones) and a 4 dp dot. Active: lime icon with a heavier stroke, lime label, lime dot; inactive: `textMuted`. Scan (`ScanLine` icon, label "Scan") has the same size, spacing and alignment as the others; it is a button, not a route: it opens the existing `/scan/food` full-screen modal, so it is never left selected and shows lime while pressed. Without an account (development preview) it is dimmed and disabled. Train is not on the bar but remains a route (`href: null`): Home's Workout section ("Train" link, Start workout, choose a plan), the Start workout quick action, Progress and the workout screens open it; on Train no tab is marked active, and Android back returns to Home. Tab presses use the navigator's own `tabPress` event, and the bar hides while the keyboard is open. No floating button, cradle or glow.
- **Home** (✅ built, `features/dashboard`, v2 layout), top to bottom:
  1. `HomeHeader`: a 36 dp `FitoMark` tile, the `FITO` wordmark (Barlow Condensed 800, 24 pt, +4 tracking) over the tagline ("TRAIN SMART." muted, "TRANSFORM BETTER." lime), and a 44 dp initials avatar that opens Profile. Then "Welcome back," in `heading.lg` with the first name and "!" in lime `display.xl` (shrinks to fit), "Stay consistent. Reach your goals!", and the goal chip ("Goal: Build muscle", lime outline on `primaryTint`, the goal's icon, a chevron) that opens the profile answers where the goal is changed. The week streak sits beside the chip. On the right, the hero art: the F mark in a lime-bordered tile with a radial lime glow and three faint diagonal light streaks (static, hidden from screen readers; FITO has no illustration asset). No notification bell and no plan badge: neither feature exists.
  2. `DailyOverviewCard` ("Calories Today", `hero` card): flame icon, title and today's date with a calendar icon; the gradient calorie `ProgressRing` (44 % of the content width, 128–176 dp) with eaten kcal inside over "/ target" and "kcal"; a hairline; remaining kcal in `display.lg` with "Remaining" in lime (or the overshoot in warning with "Over target"); a lime rule; and a message from the real ratio ("Good start", "Great progress!", "Almost there", "On target", or a kind over-target line; a neutral prompt when nothing is logged). Without targets: a "targets not set" card, never invented numbers.
  3. `MacroCards`: three cards (Protein blue, Carbs orange, Fats purple), each a 40 dp ring with the percentage, grams eaten in `heading.md` over "/ target g", the label with its icon, and a 6 dp bar. The ring sits beside the grams when a card is at least 112 dp wide, and stacks above them on narrower phones.
  4. `ScanFoodCard`, full width: the one glowing element on Home.
  5. "Today's Meals" (`SectionHeader` with a lime utensils icon and "View All →" to the Nutrition tab) then `TodayMeals`: one card per logged meal (72 dp meal-icon thumbnail, since FITO keeps no food photos; meal name; up to three food names joined with "+"; meal kcal in lime; edit and delete `IconButton`s, side by side on cards of at least 340 dp). Several meals scroll horizontally with the next card peeking in by 40 dp. Edit opens the food's editor, or the diary when the meal has several foods; delete confirms first and removes the meal's foods. Empty: "No meals logged yet" with "Log food".
  6. `DailyGoalsCard` ("Your Goals", trophy icon): Calories and Protein for today, and Workouts this week against the profile's training days, each with a bar. A dash while data loads, "Not set" without targets. No water goal, because FITO does not track water.
  7. `WorkoutCard`: status badge (Planned / In progress / Done), the day name in `heading.lg`, muscle chips, exercises and minutes, one large primary button (Start or Resume), and "n of target workouts this week". The in-progress state uses the `accent` card.
  8. `BodyProgressCard`: latest weight in `display.lg`, a 112 × 44 sparkline, the 30-day change (lime tint only when it moves towards the goal; never red, since weight change isn't a failure), and a goal bar that fills on mount.
  9. `WeeklyActivityCard`: Monday–Sunday 34 dp dots (lime with a check when trained, lime outline for today, dimmed for days to come), workouts against target, active days, and a secondary-green consistency ring.
  10. `QuickActions`: four tiles (log food, start workout, add weight, view progress), 2 × 2 under 360 dp.
  Sections rise in once (`FadeInDown`, 50 ms stagger) and never loop; under Reduce Motion they appear at once and the rings and bars draw at their final value. Nutrition, meals, workout, body and week each have their own loading, error/offline (with retry) and empty state.
- **AI Food Scanner** (`features/scan`, full-screen modal sliding up from the bottom): consent card (first time only) → full-bleed camera on `bg` with `ScanFrame`, torch, a large shutter and a gallery button (gallery remains when camera permission is refused) → preview with Retake / Replace and "Analyse meal" → analysing (photo under the scan line, step labels) → result: hero photo, "AI estimate" badge, totals card, meal `SegmentedControl` (preselected from the time of day), one `ScanItemCard` per item (editable name, ±10 g stepper, kcal, `NutrientPills`, confidence, remove with undo), a non-medical disclaimer, a "Save to {meal} · {kcal} kcal" button and "Retake photo" → saved state with "View today's diary" and "Scan another meal". A photo with no food shows a friendly no-food state with Retake. Errors keep the photo and offer Try again.
- **AI Body Scanner** (`features/body-scan`, full-screen modal at `/scan/body`, no swipe-to-dismiss): its own consent card (what goes to Gemini, not stored, observations not measurements, withdrawal) → guide with pose `Chip`s (front, side, back; at least one) and per-pose positioning steps plus light / distance / visibility tips → camera per pose: lime corner brackets on a tall neck-to-feet frame with a hairline centre line, a pose pill ("Side · 2 of 3"), front/back camera switch, a self-timer button (10 s default, then off and 5 s, remembered for the whole scan) with a large lime countdown, gallery → review: one card per pose with thumbnail, on-device notes (sideways in `warning`, too small in `danger`, which disables "Analyse photos") and Retake → analysing (spinner, "10 to 30 seconds", Cancel) → result: summary card with a confidence `Badge`, photo-quality tips (`warning` icon), Visible development (protein blue icon, one row per area with its own confidence), Posture (carbs orange; "couldn't be assessed reliably" when not assessable), Body fat (visual estimate) (fat purple; a range such as "15–20%" in `heading.lg` with "not a measurement" copy, or "No estimate"), Areas to track, "Compared with your last scan" (Then / Now per area, overlapping ranges called out, no judgement of change), Limitations and the disclaimer → Save to history (with a keep-photos `Checkbox` only when photo storage is on) → saved state. Unanalysable photos show tips and Retake only. Progress shows a **Body Scan History** section (latest `BodyScanCard`, or an empty state with "Start a body scan"); history and detail screens reuse `BodyScanReport`.
- **Screen error fallback** (✅ built, `features/errors/ErrorFallback`, shown by `RouteErrorBoundary`): when a screen fails to render, it appears in that screen's place; the tab bar and the rest of the app keep working. A `card` with a `warningBorder` hairline and 24 dp corners, a 64 dp amber `TriangleAlert` on `warningTint`, "Something went wrong" (`heading.md`, header role) and "This screen ran into a problem. Anything you already saved is safe. Try again, or go back to Home." (`body.md`, `textSecondary`). Then a full-width primary **Try again** and a secondary **Go to Home**, both at least 48 dp. While either action runs, both are disabled, so repeated taps do nothing. Announced at once as an assertive alert. The error message is shown only in development builds, never in release. It scrolls with large text.
- **Profile → Privacy** (`features/profile/components/PrivacyPermissions`): the "Your health data stays yours" explanation card first, then one `ConsentToggleCard` per optional permission, each its own card: AI food photo analysis, AI body photo analysis and progress photo storage. Each card: a 40 dp icon tile (lime tint when on, `cardPressed` when off), the title, a status line ("On since 21 Dec 2026" in lime, "Off" muted, "Saving…" while pending), a `Toggle` on the right and the explanation below. Each switch sends only its own field to `PUT /me/consents` and moves only on the server's answer. Withdrawals that delete data (body analysis deletes unsaved scan results; photo storage deletes every photo) ask first in a `ConfirmDialog`, never the system Alert; food analysis deletes nothing and switches straight off. Results show inline and fade in: a lime success note (hidden after 4 s) or a `danger` error note with "Try again", which repeats the same change. All announced as a polite live region.
- **Food logging** (`features/foods`, pushed screens over the tabs):
  - **Add food** (`FoodSearchScreen`): back header with the diary day as eyebrow and a "+" to create a custom food, the meal `SegmentedControl`, a search `TextField` ("Roti, dal, paneer, banana…"), then horizontal category `Chip`s (All, My foods, Indian dishes, Rice & grains, Roti & breads…). With nothing typed it shows popular-search chips, "Eaten often" (Sparkles icon) and "Recent" rows with a round lime quick-add button that adds the last portion, and Favourites. While typing: completion chips, a count, and `FoodRow`s (category icon tile in `primaryTint`, name, "1 roti · 129 kcal", "≈" before approximate values). No match: an `EmptyState` with "Create a custom food". Recent foods have their own loading row and a quiet error with Retry; search itself never waits for the network.
  - **Basket**: picked foods collect in a pinned footer (`bgElevated`, hairline top border) as removable lime-tint pills, with one large button "Log 3 foods to Lunch · 540 kcal". Logging closes the flow on the Nutrition tab.
  - **Food detail** (`FoodDetailScreen`): category eyebrow, name, a heart `IconButton` (primary variant when favourited), a hero card with the portion ("2 roti · 86 g"), kcal in `display.xl` and `NutrientPills`, the `QuantitySelector` (serving chips plus Grams; 56 dp −/+ steppers by ½, by ¼ below one; grams by 10 with 50–250 g presets and a numeric field), the meal control, an "Approximate" note (warning Info icon) for typical-recipe values, and a per-100 g row with its USDA source. Footer: "Log to {meal} · {kcal} kcal" and a ghost "Add and pick another food". Every number recalculates as the quantity changes. In edit mode the footer is "Save · {kcal} kcal" and "Remove from diary".
  - **Custom food** (`CustomFoodScreen`): name, brand, a per-100 g card with five decimal fields and a live "about N kcal from these macros" hint, up to four servings, field errors under each input, and delete for existing foods.
  - **Nutrition tab**: "Search foods" (secondary button) under the scan button, a lime "+" on each meal header, and each entry opens its editor; entries logged by serving read "2 roti · 86 g · 257 kcal".
- **AI result screens** always show a `Badge` saying "AI estimate" and a `ConfidenceIndicator`. Every field can be edited, the primary CTA is "Confirm", and the secondary is "Discard".
- **Launch** (`features/launch/LaunchScreen`):
  - **Native splash:** the native splash (`bg` with the lime F mark, set in `app.json`) hands over as soon as fonts load. Expo Go shows its own icon screen instead.
  - **When it shows:** the branded launch screen appears only if the saved session is still being restored after a 150 ms grace. A fast start, such as signed out, opens directly, so nothing flashes.
  - **Leaving:** it never waits for its animation. The first real screen mounts underneath the moment start-up is done, and the launch screen fades out over it in 320 ms without blocking touches. A restore that cannot reach the API ends at the request timeout on the "cannot reach FITO" screen.
  - **Sequence:**
    1. The backdrop fades in (500 ms).
    2. The F-mark tile (`card`, `heroCard` gradient, `primaryBorder`) scales from 0.82 to 1 and fades in.
    3. The `FITO` wordmark rises in (Barlow Condensed 800, 52 pt, +14 tracking).
    4. The tagline follows, after a short `primaryGlow` rule: "TRAIN SMART." in `textSecondary`, "TRANSFORM BETTER." in `primary`.
    5. The loader fades in.
    - Easing is cubic-bezier(0.16, 1, 0.3, 1), staggered by about 200 ms.
  - **Loops:** a soft radial lime glow breathes (3 s cycle), and a thin `primaryBorder` ring radiates from the tile (2.4 s). A 60 pt `launchSweep` segment travels a 148 × 3 pt `border` track.
  - **Copy:** the message under the loader rotates every 2.2 s. After 6 s it switches to "Still connecting to FITO…".
  - **Reduce Motion:** everything appears in its final state, with no loops (the segment rests mid-track), messages swap without fading, and there is no exit fade.
  - **Accessibility:** a single `progressbar` element labelled "Loading FITO".
- **Forms** use one column, put labels above fields, and validate on blur. The error text says how to fix the problem.

## 9. Accessibility checklist

- Every interactive element has `accessibilityRole` and `accessibilityLabel`. Numeric values carry units in the label ("82.5 kilograms").
- Focus order follows the visual order. Modals trap focus.
- Contrast is AA (see 1.4). Colour is never the only signal.
- Everything works with TalkBack (Android first) and VoiceOver.
- Text scales up to 1.3× without clipping.
- Reduce Motion is respected.
