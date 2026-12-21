/**
 * The Progress tab: goals, body weight and measurements, training frequency and consistency,
 * strength, nutrition trends, achievements and private photos. Every number comes from the API,
 * computed from what the user logged; signed out (or in preview) it explains itself instead of
 * showing sample data.
 */
import type { BodyScan, ProgressPhoto } from '@fito/shared';
import { ChartNoAxesCombined, Camera, Images, Plus, ScanFace } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { meStore, useMe } from '@/lib/account/me';
import { useSession } from '@/lib/auth/useSession';
import type { TrendDays } from '@/lib/progress/api';
import { space } from '@/theme';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Screen,
  ScreenHeader,
  SectionHeader,
  Text,
} from '@/ui';
import { BodyScanCard } from '@/features/body-scan/components/BodyScanCard';
import { useWeightUnit } from '@/features/training/hooks';
import { AchievementsCard } from '../components/Achievements';
import { GoalCard, MeasurementsCard, WeightCard } from '../components/BodyCards';
import { NutritionCard } from '../components/NutritionCard';
import { PhotoTile } from '../components/Photos';
import { QueryBlock } from '../components/QueryBlock';
import { StrengthRow, TrainingCard } from '../components/TrainingCards';
import { useBodyUnits } from '../format';
import {
  useAchievements,
  useBodyProgress,
  useBodyScans,
  useNutritionTrend,
  usePhotoList,
  useStrengthProgress,
  useTrainingProgress,
} from '../hooks';

export interface ProgressNavigation {
  onLogBody: () => void;
  onOpenMeasurements: () => void;
  onOpenGoal: () => void;
  onOpenAchievements: () => void;
  onOpenStrength: () => void;
  onOpenExercise: (exerciseId: string) => void;
  onOpenPhotos: () => void;
  onOpenPhoto: (photo: ProgressPhoto) => void;
  onNewBodyScan: () => void;
  onOpenBodyScans: () => void;
  onOpenBodyScan: (scan: BodyScan) => void;
  onOpenTrain: () => void;
  onOpenNutrition: () => void;
}

export function ProgressScreen(nav: ProgressNavigation) {
  const session = useSession();
  if (session.status !== 'signedIn')
    return (
      <Screen testID="progress-screen">
        <ScreenHeader eyebrow="Transformation" title="Progress" />
        <EmptyState
          icon={ChartNoAxesCombined}
          title="Your progress, charted"
          message="Sign in to see your weight trend, measurements, strength, training consistency, nutrition and achievements, built from what you log."
          testID="progress-signed-out"
        />
      </Screen>
    );
  return <ProgressDashboard {...nav} />;
}

function ProgressDashboard(nav: ProgressNavigation) {
  const units = useBodyUnits();
  const unit = useWeightUnit();
  const [days, setDays] = useState<TrendDays>(30);
  const body = useBodyProgress();
  const training = useTrainingProgress();
  const strength = useStrengthProgress();
  const nutrition = useNutritionTrend(days);
  const achievements = useAchievements();
  const me = useMe();
  const photosAllowed = me.status === 'ready' && !!me.me.consents.storeBodyPhotos;
  const photos = usePhotoList(null, photosAllowed);
  const bodyScans = useBodyScans();

  useEffect(() => {
    if (me.status === 'idle') void meStore.load();
  }, [me.status]);

  return (
    <Screen testID="progress-screen">
      <ScreenHeader
        eyebrow="Transformation"
        title="Progress"
        trailing={
          <IconButton
            icon={Plus}
            label="Log weight or measurements"
            onPress={nav.onLogBody}
            testID="progress-log"
          />
        }
      />

      <QueryBlock
        state={body.state}
        reload={body.reload}
        loadingLabel="Loading your body data…"
        testID="body"
      >
        {(data) => (
          <>
            <GoalCard
              goal={data.goal}
              hasWeight={data.weight.length > 0}
              units={units}
              onOpenGoal={nav.onOpenGoal}
            />
            <SectionHeader title="Body weight" actionLabel="Log" onAction={nav.onLogBody} />
            <WeightCard body={data} units={units} onLog={nav.onLogBody} />
            <SectionHeader
              title="Measurements"
              actionLabel="History"
              onAction={nav.onOpenMeasurements}
            />
            <MeasurementsCard
              body={data}
              units={units}
              onOpen={nav.onOpenMeasurements}
              onLog={nav.onLogBody}
            />
          </>
        )}
      </QueryBlock>

      <SectionHeader title="Training" />
      <QueryBlock
        state={training.state}
        reload={training.reload}
        loadingLabel="Loading your training…"
        testID="training"
      >
        {(data) => <TrainingCard progress={data} units={units} onStartTraining={nav.onOpenTrain} />}
      </QueryBlock>

      <SectionHeader title="Strength" actionLabel="All exercises" onAction={nav.onOpenStrength} />
      <QueryBlock
        state={strength.state}
        reload={strength.reload}
        loadingLabel="Loading your lifts…"
        testID="strength"
      >
        {(data) =>
          data.exercises.length === 0 ? (
            <Card testID="strength-empty">
              <Text variant="body.md" color="textSecondary">
                Your strongest lifts and their trend appear after your first workout.
              </Text>
            </Card>
          ) : (
            <View style={styles.list}>
              {data.exercises.slice(0, 4).map((e) => (
                <StrengthRow
                  key={e.exerciseId}
                  exercise={e}
                  units={units}
                  onPress={() => nav.onOpenExercise(e.exerciseId)}
                />
              ))}
            </View>
          )
        }
      </QueryBlock>

      <SectionHeader title="Nutrition" />
      {nutrition.state.status === 'error' ? (
        <QueryBlock
          state={nutrition.state}
          reload={nutrition.reload}
          loadingLabel="Loading your nutrition…"
          testID="nutrition"
        >
          {() => null}
        </QueryBlock>
      ) : (
        <NutritionCard
          trend={nutrition.state.status === 'ready' ? nutrition.state.data : null}
          days={days}
          onChangeDays={setDays}
          onOpenNutrition={nav.onOpenNutrition}
        />
      )}

      <SectionHeader title="Achievements" actionLabel="See all" onAction={nav.onOpenAchievements} />
      <QueryBlock
        state={achievements.state}
        reload={achievements.reload}
        loadingLabel="Loading achievements…"
        testID="achievements"
      >
        {(data) => <AchievementsCard data={data} unit={unit} onOpen={nav.onOpenAchievements} />}
      </QueryBlock>

      <SectionHeader
        title="Body Scan History"
        actionLabel="See all"
        onAction={nav.onOpenBodyScans}
      />
      <QueryBlock
        state={bodyScans.state}
        reload={bodyScans.reload}
        loadingLabel="Loading your body scans…"
        testID="body-scans"
      >
        {(data) => {
          const latest = data.scans[0];
          return latest ? (
            <View style={styles.list}>
              <BodyScanCard scan={latest} onPress={() => nav.onOpenBodyScan(latest)} />
              <Button
                label="New body scan"
                variant="secondary"
                leftIcon={ScanFace}
                onPress={nav.onNewBodyScan}
                testID="body-scans-new"
              />
            </View>
          ) : (
            <EmptyState
              icon={ScanFace}
              title="AI body scan"
              message="Front, side and back photos give general observations to track over time. Photos are analysed, not stored, unless you choose to keep them."
              testID="body-scans-empty"
              action={
                <Button
                  label="Start a body scan"
                  leftIcon={ScanFace}
                  onPress={nav.onNewBodyScan}
                  testID="body-scans-start"
                />
              }
            />
          );
        }}
      </QueryBlock>

      <SectionHeader
        title="Progress photos"
        actionLabel={photosAllowed ? 'Timeline' : undefined}
        onAction={nav.onOpenPhotos}
      />
      {!photosAllowed ? (
        <Card
          onPress={nav.onOpenPhotos}
          testID="photos-intro"
          accessibilityLabel="Set up private progress photos"
        >
          <Text variant="heading.sm">Private photo timeline</Text>
          <Text variant="body.sm" color="textSecondary" style={styles.top}>
            Front, side and back photos show change the scale can miss. Stored encrypted, visible
            only to you.
          </Text>
          <View style={styles.top}>
            <Button
              label="Set up photos"
              variant="secondary"
              leftIcon={Camera}
              onPress={nav.onOpenPhotos}
            />
          </View>
        </Card>
      ) : (
        <QueryBlock
          state={photos.state}
          reload={photos.reload}
          loadingLabel="Loading your photos…"
          testID="photos"
        >
          {(data) =>
            data.photos.length === 0 ? (
              <EmptyState
                icon={Images}
                title="No photos yet"
                message="Add your first front, side or back photo to start your timeline."
                testID="photos-empty"
                action={<Button label="Add a photo" leftIcon={Camera} onPress={nav.onOpenPhotos} />}
              />
            ) : (
              <View style={styles.photoRow}>
                {data.photos.slice(0, 3).map((p) => (
                  <PhotoTile key={p.id} photo={p} onPress={() => nav.onOpenPhoto(p)} />
                ))}
              </View>
            )
          }
        </QueryBlock>
      )}
      <View style={styles.bottom} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[3] },
  top: { marginTop: space[3] },
  photoRow: { flexDirection: 'row', justifyContent: 'space-between' },
  bottom: { height: space[4] },
});
