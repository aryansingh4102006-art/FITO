/**
 * Progress analytics (ARCHITECTURE.md §4.4 "Progress"). Everything is computed from data that
 * already exists: workouts and records from the workout tracker, food entries and targets from
 * the diary, weight and measurements from `body_measurements`. Nothing is copied or stored again,
 * so a deleted workout or meal disappears from every chart and achievement at once.
 */
import {
  CONSISTENCY_WEEKS,
  KCAL_TOLERANCE,
  MUSCLE_LABELS,
  MUSCLE_WINDOW_DAYS,
  PROTEIN_HIT_SHARE,
  TRAINING_PROGRESS_MONTHS,
  TRAINING_PROGRESS_WEEKS,
  addLocalDays,
  addMonths,
  bucketSessions,
  evaluateAchievements,
  getExercise,
  localDateIn,
  mondayOf,
  monthOf,
  weekStreaks,
  type AchievementsResponse,
  type MuscleGroup,
  type NutritionTrend,
  type StrengthProgress,
  type TrainingProgress,
} from '@fito/shared';
import type { Db, ObjectId } from 'mongodb';
import { getCollections, type UserDoc } from '@/server/db/collections';
import { AppError } from '@/server/http/errors';
import { goals } from '@/server/modules/body/service';
import { findUserById } from '@/server/modules/users/repository';
import { photoDates } from './photos';

async function activeUser(db: Db, userId: ObjectId): Promise<UserDoc> {
  const user = await findUserById(db, userId);
  if (!user || user.status !== 'active')
    throw new AppError('UNAUTHENTICATED', 'Your session has ended. Sign in again.');
  return user;
}

const todayOf = (user: UserDoc, now: Date) => localDateIn(user.profile?.timeZone ?? 'UTC', now);
const round = (n: number, decimals = 1) => Math.round(n * 10 ** decimals) / 10 ** decimals;

// Training ----------------------------------------------------------------------------------------

/** GET /progress/training: weekly and monthly frequency, volume, consistency and muscle focus. */
export async function trainingProgress(
  db: Db,
  userId: ObjectId,
  now = new Date(),
): Promise<TrainingProgress> {
  const user = await activeUser(db, userId);
  const today = todayOf(user, now);
  const currentMonday = mondayOf(today);
  const weekStarts = Array.from({ length: TRAINING_PROGRESS_WEEKS }, (_, i) =>
    addLocalDays(currentMonday, -7 * (TRAINING_PROGRESS_WEEKS - 1 - i)),
  );
  const monthStarts = Array.from({ length: TRAINING_PROGRESS_MONTHS }, (_, i) =>
    addMonths(today, -(TRAINING_PROGRESS_MONTHS - 1 - i)),
  );
  const from = [weekStarts[0] ?? today, monthStarts[0] ?? today].sort()[0] ?? today;
  const sessions = getCollections(db).workoutSessions;

  const [recent, allDates, totals] = await Promise.all([
    sessions
      .find(
        { userId, localDate: { $gte: from, $lte: today } },
        {
          projection: {
            localDate: 1,
            totalVolumeKg: 1,
            totalSets: 1,
            durationSec: 1,
            'exercises.exerciseId': 1,
            'exercises.workingSets': 1,
          },
        },
      )
      .toArray(),
    sessions.distinct('localDate', { userId }),
    sessions
      .aggregate<{ sessions: number; volumeKg: number; durationSec: number }>([
        { $match: { userId } },
        {
          $group: {
            _id: null,
            sessions: { $sum: 1 },
            volumeKg: { $sum: '$totalVolumeKg' },
            durationSec: { $sum: '$durationSec' },
          },
        },
      ])
      .toArray(),
  ]);

  const facts = recent.map((s) => ({
    localDate: s.localDate,
    volumeKg: s.totalVolumeKg,
    sets: s.totalSets,
    durationSec: s.durationSec,
  }));
  const weeks = bucketSessions(facts, weekStarts, mondayOf);
  const months = bucketSessions(facts, monthStarts, monthOf);

  const target = user.fitness?.trainingDaysPerWeek ?? null;
  const complete = weeks.slice(-1 - CONSISTENCY_WEEKS, -1);
  const weeksTrained = complete.filter((w) => w.sessions > 0).length;
  const weeksOnTarget = target
    ? complete.filter((w) => w.activeDays >= target).length
    : weeksTrained;
  const { current, best } = weekStreaks(new Set(allDates.map(mondayOf)), currentMonday);

  const muscleFrom = addLocalDays(today, -(MUSCLE_WINDOW_DAYS - 1));
  const muscleSets = new Map<MuscleGroup, number>();
  for (const s of recent) {
    if (s.localDate < muscleFrom) continue;
    for (const e of s.exercises) {
      const muscle = getExercise(e.exerciseId)?.primary;
      if (muscle) muscleSets.set(muscle, (muscleSets.get(muscle) ?? 0) + e.workingSets);
    }
  }

  const t = totals[0];
  return {
    localDate: today,
    weeklyTarget: target,
    weeks,
    months,
    consistency: {
      weeks: CONSISTENCY_WEEKS,
      weeksTrained,
      weeksOnTarget,
      pct: Math.round((weeksOnTarget / CONSISTENCY_WEEKS) * 100),
    },
    streakWeeks: current,
    bestStreakWeeks: best,
    muscleSets: [...muscleSets.entries()]
      .filter(([, sets]) => sets > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([muscle, sets]) => ({ muscle, label: MUSCLE_LABELS[muscle], sets })),
    totals: {
      sessions: t?.sessions ?? 0,
      volumeKg: round(t?.volumeKg ?? 0),
      durationSec: Math.round(t?.durationSec ?? 0),
    },
  };
}

// Strength ----------------------------------------------------------------------------------------

const STRENGTH_TREND_POINTS = 12;
const STRENGTH_EXERCISES_MAX = 50;

/** GET /progress/strength: every exercise the user has logged, with records and a short trend. */
export async function strengthProgress(db: Db, userId: ObjectId): Promise<StrengthProgress> {
  await activeUser(db, userId);
  const { workoutSessions, exerciseRecords } = getCollections(db);
  const [groups, records] = await Promise.all([
    workoutSessions
      .aggregate<{
        _id: string;
        sessions: number;
        last: string;
        points: { d: string; e: number | null; r: number }[];
      }>([
        { $match: { userId } },
        { $unwind: '$exercises' },
        // One point per session and exercise, even if the exercise was logged twice in it.
        {
          $group: {
            _id: { s: '$_id', x: '$exercises.exerciseId' },
            d: { $first: '$localDate' },
            at: { $first: '$startedAt' },
            e: { $max: '$exercises.bestE1rmKg' },
            r: { $max: '$exercises.topReps' },
          },
        },
        { $sort: { at: 1 } },
        {
          $group: {
            _id: '$_id.x',
            sessions: { $sum: 1 },
            last: { $last: '$d' },
            points: { $push: { d: '$d', e: '$e', r: '$r' } },
          },
        },
        {
          $project: {
            sessions: 1,
            last: 1,
            points: { $slice: ['$points', -STRENGTH_TREND_POINTS] },
          },
        },
        { $sort: { sessions: -1, last: -1 } },
        { $limit: STRENGTH_EXERCISES_MAX },
      ])
      .toArray(),
    exerciseRecords.find({ userId }).toArray(),
  ]);
  const recordsById = new Map(records.map((r) => [r.exerciseId, r]));

  const exercises: StrengthProgress['exercises'] = [];
  for (const g of groups) {
    const exercise = getExercise(g._id);
    if (!exercise) continue;
    const r = recordsById.get(g._id);
    const tracking = exercise.tracking === 'reps' ? 'reps' : 'load';
    const trend = g.points
      .map((p) => ({ localDate: p.d, value: tracking === 'reps' ? p.r : (p.e ?? 0) }))
      .filter((p) => p.value > 0);
    const first = trend[0];
    const last = trend.at(-1);
    exercises.push({
      exerciseId: g._id,
      name: exercise.name,
      muscle: MUSCLE_LABELS[exercise.primary],
      tracking,
      sessions: g.sessions,
      lastLocalDate: g.last,
      bestE1rmKg: r?.e1rmKg?.value ?? null,
      bestWeightKg: r?.weightKg?.value ?? null,
      bestReps: r?.reps?.value ?? null,
      trend,
      changePct:
        trend.length >= 2 && first && last && first.value > 0
          ? round(((last.value - first.value) / first.value) * 100)
          : null,
    });
  }
  return { exercises };
}

// Nutrition ---------------------------------------------------------------------------------------

/** GET /progress/nutrition?days=: daily totals from the diary against the targets in force. */
export async function nutritionTrend(
  db: Db,
  userId: ObjectId,
  days: number,
  now = new Date(),
): Promise<NutritionTrend> {
  const user = await activeUser(db, userId);
  const today = todayOf(user, now);
  const from = addLocalDays(today, -(days - 1));
  const { foodLogEntries, nutritionTargets } = getCollections(db);
  const [totals, targets] = await Promise.all([
    foodLogEntries
      .aggregate<{
        _id: string;
        entries: number;
        kcal: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
      }>([
        { $match: { userId, localDate: { $gte: from, $lte: today } } },
        {
          $group: {
            _id: '$localDate',
            entries: { $sum: 1 },
            kcal: { $sum: '$nutrients.kcal' },
            proteinG: { $sum: '$nutrients.proteinG' },
            carbsG: { $sum: '$nutrients.carbsG' },
            fatG: { $sum: '$nutrients.fatG' },
          },
        },
      ])
      .toArray(),
    nutritionTargets
      .find({ userId, effectiveFrom: { $lte: today } })
      .sort({ effectiveFrom: 1 })
      .toArray(),
  ]);
  const byDay = new Map(totals.map((t) => [t._id, t]));

  const series: NutritionTrend['days'] = [];
  let ti = -1;
  for (let i = 0; i < days; i++) {
    const localDate = addLocalDays(from, i);
    while ((targets[ti + 1]?.effectiveFrom ?? '9999') <= localDate) ti += 1;
    const target = targets[ti];
    const t = byDay.get(localDate);
    series.push({
      localDate,
      entries: t?.entries ?? 0,
      kcal: Math.round(t?.kcal ?? 0),
      proteinG: round(t?.proteinG ?? 0),
      carbsG: round(t?.carbsG ?? 0),
      fatG: round(t?.fatG ?? 0),
      target: target
        ? {
            kcal: target.kcal,
            proteinG: target.proteinG,
            carbsG: target.carbsG,
            fatG: target.fatG,
          }
        : null,
    });
  }

  const logged = series.filter((d) => d.entries > 0);
  const withTarget = logged.filter((d) => d.target);
  const avg = (pick: (d: (typeof series)[number]) => number, decimals: number) =>
    round(logged.reduce((sum, d) => sum + pick(d), 0) / logged.length, decimals);
  return {
    localDate: today,
    days: series,
    averages:
      logged.length > 0
        ? {
            kcal: avg((d) => d.kcal, 0),
            proteinG: avg((d) => d.proteinG, 1),
            carbsG: avg((d) => d.carbsG, 1),
            fatG: avg((d) => d.fatG, 1),
          }
        : null,
    adherence: {
      loggedDays: logged.length,
      daysWithTarget: withTarget.length,
      kcalOnTargetDays: withTarget.filter(
        (d) => d.target && Math.abs(d.kcal - d.target.kcal) <= d.target.kcal * KCAL_TOLERANCE,
      ).length,
      proteinHitDays: withTarget.filter(
        (d) => d.target && d.proteinG >= d.target.proteinG * PROTEIN_HIT_SHARE,
      ).length,
    },
  };
}

// Achievements and records ---------------------------------------------------------------------

const RECENT_PRS = 20;

/** GET /progress/achievements: achievements, all-time records and the newest PRs. */
export async function achievements(db: Db, userId: ObjectId): Promise<AchievementsResponse> {
  const user = await activeUser(db, userId);
  const { workoutSessions, foodLogEntries, bodyMeasurements, exerciseRecords } = getCollections(db);
  const sites = ['chest', 'waist', 'hips', 'arms', 'thighs', 'calves'] as const;
  const [sessions, foodDays, weightDays, measurementDays, photos, records, goal] =
    await Promise.all([
      workoutSessions
        .find({ userId }, { projection: { localDate: 1, totalVolumeKg: 1, startedAt: 1, prs: 1 } })
        .sort({ startedAt: 1 })
        .toArray(),
      foodLogEntries.distinct('localDate', { userId }),
      bodyMeasurements.distinct('localDate', { userId, weightKg: { $exists: true } }),
      bodyMeasurements.distinct('localDate', {
        userId,
        $or: sites.map((s) => ({ [`circumferencesCm.${s}`]: { $exists: true } })),
      }),
      photoDates(db, userId),
      exerciseRecords.find({ userId }).toArray(),
      goals(db, user),
    ]);

  const list = evaluateAchievements({
    sessionDates: sessions.map((s) => s.localDate),
    sessionVolumesKg: sessions.map((s) => s.totalVolumeKg),
    prDates: sessions.flatMap((s) => s.prs.map(() => s.localDate)),
    foodDays: [...foodDays].sort(),
    weightDays: [...weightDays].sort(),
    measurementDays: [...measurementDays].sort(),
    photoDates: photos,
    goalReachedOn: goal.weight?.reachedOn ?? null,
  });

  const at = (v: { value: number; localDate: string } | undefined) =>
    v ? { value: v.value, localDate: v.localDate } : null;
  const recordViews = records
    .flatMap((r) => {
      const exercise = getExercise(r.exerciseId);
      if (!exercise) return [];
      return [
        {
          exerciseId: r.exerciseId,
          name: exercise.name,
          e1rmKg: at(r.e1rmKg),
          weightKg: r.weightKg
            ? { value: r.weightKg.value, localDate: r.weightKg.localDate, reps: r.weightKg.reps }
            : null,
          reps: at(r.reps),
          volumeKg: at(r.volumeKg),
        },
      ];
    })
    .map((r) => ({
      r,
      latest: [r.e1rmKg, r.weightKg, r.reps, r.volumeKg]
        .map((v) => v?.localDate ?? '')
        .sort()
        .at(-1),
    }))
    .sort((a, b) => ((a.latest ?? '') < (b.latest ?? '') ? 1 : -1))
    .map(({ r }) => r);

  const recentPrs: AchievementsResponse['recentPrs'] = [];
  for (const s of [...sessions].reverse()) {
    for (const pr of s.prs) {
      if (recentPrs.length >= RECENT_PRS) break;
      recentPrs.push({ ...pr, localDate: s.localDate, sessionId: s._id.toHexString() });
    }
  }
  return { achievements: list, records: recordViews, recentPrs };
}
