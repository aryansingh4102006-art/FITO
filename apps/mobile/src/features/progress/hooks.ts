import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { useSession } from '@/lib/auth/useSession';
import { progressApi, type TrendDays } from '@/lib/progress/api';
import { bodyScanApi } from '@/lib/progress/body-scan-api';
import { progressCache, progressKeys } from '@/lib/progress/cache';
import { useQuery } from '@/lib/training/cache';
import type { PhotoPose } from '@fito/shared';

const useSignedIn = () => useSession().status === 'signedIn';

/** A Progress query that loads on first use and refreshes whenever its screen is focused. */
function useProgressQuery<T>(key: string, loader: () => Promise<T>, extraEnabled = true) {
  const enabled = useSignedIn() && extraEnabled;
  const query = useQuery(key, loader, { enabled, cache: progressCache });
  const { reload } = query;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  return query;
}

export const useBodyProgress = () => useProgressQuery(progressKeys.body, () => progressApi.body());
export const useTrainingProgress = () =>
  useProgressQuery(progressKeys.training, () => progressApi.training());
export const useStrengthProgress = () =>
  useProgressQuery(progressKeys.strength, () => progressApi.strength());
export const useNutritionTrend = (days: TrendDays) =>
  useProgressQuery(progressKeys.nutrition(days), () => progressApi.nutrition(days));
export const useAchievements = () =>
  useProgressQuery(progressKeys.achievements, () => progressApi.achievements());
export const useMeasurementHistory = () =>
  useProgressQuery(progressKeys.measurements, () => progressApi.measurements());
export const usePhotoList = (pose: PhotoPose | null, enabled = true) =>
  useProgressQuery(progressKeys.photos(pose), () => progressApi.photos({ pose }), enabled);

export const useBodyScans = (enabled = true) =>
  useProgressQuery(progressKeys.bodyScans, () => bodyScanApi.list(), enabled);
export const useBodyScan = (id: string) =>
  useProgressQuery(progressKeys.bodyScan(id), () => bodyScanApi.get(id));
