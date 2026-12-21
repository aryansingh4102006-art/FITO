/**
 * The AI food scanner (ARCHITECTURE.md §4.4): consent (once) → camera or gallery → preview →
 * analysis by the FITO API (Gemini, server-side) → editable result → saved to the diary.
 *
 * Nothing here estimates food itself: every number comes from the API's answer, and nothing is
 * logged until the user confirms it.
 */
import {
  localDateIn,
  mealForHour,
  sumNutrients,
  type FoodScanResponse,
  type Meal,
  type Nutrients,
} from '@fito/shared';
import {
  Camera,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { meStore, useMe } from '@/lib/account/me';
import { ApiClientError } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { nutritionApi, type NutritionApi } from '@/lib/nutrition/api';
import { diaryStore } from '@/lib/nutrition/diary';
import { colors, radius, space } from '@/theme';
import { Button, Icon, Text } from '@/ui';
import { ScanAnalysing } from '../components/ScanAnalysing';
import { pickFromGallery, ScanCamera } from '../components/ScanCamera';
import { ScanConsent } from '../components/ScanConsent';
import { ScanResult } from '../components/ScanResult';
import { ScanSaved } from '../components/ScanSaved';
import {
  buildConfirmRequest,
  draftFromScan,
  hasErrors,
  itemNutrients,
  updateItem,
  validateDraft,
  type DraftErrors,
  type ScanDraft,
} from '../draft';
import { PhotoTooLargeError, preparePhoto, type PickedPhoto, type PreparedPhoto } from '../image';

type Step =
  | { kind: 'consent' }
  | { kind: 'camera' }
  | { kind: 'preview'; photo: PickedPhoto }
  | { kind: 'analysing'; photo: PickedPhoto; prepared?: PreparedPhoto }
  | { kind: 'result'; photoUri: string; scan: FoodScanResponse }
  | { kind: 'error'; photo: PickedPhoto; message: string }
  | { kind: 'saved'; meal: Meal; saved: Nutrients; dayKcal: number };

export interface FoodScanScreenProps {
  onClose: () => void;
  onOpenDiary: () => void;
  /** Injected in tests. */
  api?: NutritionApi;
  prepare?: (photo: PickedPhoto) => Promise<PreparedPhoto>;
  now?: () => Date;
}

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const isConsentError = (error: unknown) =>
  error instanceof ApiClientError &&
  error.code === 'FORBIDDEN' &&
  JSON.stringify(error.details ?? []).includes('AI_FOOD_PHOTOS_CONSENT_REQUIRED');

export function FoodScanScreen({
  onClose,
  onOpenDiary,
  api = nutritionApi,
  prepare = preparePhoto,
  now = () => new Date(),
}: FoodScanScreenProps) {
  const me = useMe();
  const [chosenStep, setStep] = useState<Step | null>(null);
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ScanDraft | null>(null);
  const [meal, setMeal] = useState<Meal>(() => mealForHour(now().getHours()));
  const [errors, setErrors] = useState<DraftErrors | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Responses for an analysis the user cancelled (or left) are ignored.
  const attempt = useRef(0);
  useEffect(() => () => void (attempt.current += 1), []);

  useEffect(() => {
    if (me.status === 'idle') void meStore.load();
  }, [me.status]);

  const consented = me.status === 'ready' && Boolean(me.me.consents.aiFoodPhotos);
  // Until the user moves on, the first step follows the profile: consent first if not given.
  const step: Step | null =
    chosenStep ?? (me.status === 'ready' ? { kind: consented ? 'camera' : 'consent' } : null);

  const timeZone =
    me.status === 'ready' ? (me.me.profile?.timeZone ?? deviceTimeZone()) : deviceTimeZone();

  const allow = async () => {
    setConsentSaving(true);
    setConsentError(null);
    try {
      meStore.commit(await api.setAiFoodConsent(true));
      setStep({ kind: 'camera' });
    } catch (error) {
      setConsentError(describeError(error));
    } finally {
      setConsentSaving(false);
    }
  };

  const analyse = async (photo: PickedPhoto) => {
    const id = ++attempt.current;
    setStep({ kind: 'analysing', photo });
    try {
      const prepared = await prepare(photo);
      if (id !== attempt.current) return;
      setStep({ kind: 'analysing', photo, prepared });
      const scan = await api.scanFood(prepared.image);
      if (id !== attempt.current) return;
      setDraft(draftFromScan(scan));
      setErrors(null);
      setSaveError(null);
      setStep({ kind: 'result', photoUri: prepared.uri, scan });
    } catch (error) {
      if (id !== attempt.current) return;
      if (isConsentError(error)) {
        setStep({ kind: 'consent' });
        return;
      }
      const message =
        error instanceof PhotoTooLargeError
          ? error.message
          : error instanceof ApiClientError
            ? describeError(error)
            : "This photo couldn't be prepared. Try another one.";
      setStep({ kind: 'error', photo, message });
    }
  };

  const save = async () => {
    if (!draft || step?.kind !== 'result') return;
    const found = validateDraft(draft);
    setErrors(found);
    if (hasErrors(found)) return;
    setSaving(true);
    setSaveError(null);
    try {
      const body = buildConfirmRequest(draft, meal, localDateIn(timeZone, now()));
      const day = await api.confirmScan(draft.scanId, body);
      diaryStore.apply(day);
      const saved = sumNutrients(draft.items.filter((i) => i.included).map(itemNutrients));
      setStep({ kind: 'saved', meal, saved, dayKcal: day.totals.kcal });
    } catch (error) {
      setSaveError(describeError(error));
    } finally {
      setSaving(false);
    }
  };

  const retake = () => {
    attempt.current += 1;
    setDraft(null);
    setStep({ kind: 'camera' });
  };

  if (me.status === 'error') {
    return (
      <Centered testID="scan-profile-error">
        <Text variant="body.md" color="textSecondary" align="center">
          {me.message}
        </Text>
        <Button label="Try again" leftIcon={RefreshCw} onPress={() => void meStore.load()} />
        <Button label="Close" variant="ghost" onPress={onClose} />
      </Centered>
    );
  }
  if (step === null) {
    return (
      <Centered testID="scan-loading">
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }

  switch (step.kind) {
    case 'consent':
      return (
        <ScanConsent
          onAllow={() => void allow()}
          onClose={onClose}
          saving={consentSaving}
          error={consentError}
        />
      );
    case 'camera':
      return (
        <ScanCamera onPhoto={(photo) => setStep({ kind: 'preview', photo })} onClose={onClose} />
      );
    case 'preview':
      return (
        <PhotoPreview
          photo={step.photo}
          onAnalyse={() => void analyse(step.photo)}
          onRetake={retake}
          onReplace={(photo) => setStep({ kind: 'preview', photo })}
        />
      );
    case 'analysing':
      return <ScanAnalysing photoUri={step.prepared?.uri ?? step.photo.uri} onCancel={retake} />;
    case 'error':
      return (
        <ScanError
          photo={step.photo}
          message={step.message}
          onRetry={() => void analyse(step.photo)}
          onRetake={retake}
          onClose={onClose}
        />
      );
    case 'saved':
      return (
        <ScanSaved
          meal={step.meal}
          saved={step.saved}
          dayKcal={step.dayKcal}
          onOpenDiary={onOpenDiary}
          onScanAnother={retake}
        />
      );
    case 'result':
      return draft ? (
        <ScanResult
          photoUri={step.photoUri}
          draft={draft}
          foodDetected={step.scan.foodDetected}
          notes={step.scan.notes}
          overallConfidence={step.scan.overallConfidence}
          meal={meal}
          errors={errors}
          saving={saving}
          saveError={saveError}
          onChangeItem={(id, patch) => {
            setDraft((d) => (d ? updateItem(d, id, patch) : d));
            setSaveError(null);
          }}
          onChangeMeal={setMeal}
          onSave={() => void save()}
          onRetake={retake}
          onClose={onClose}
        />
      ) : null;
  }
}

function Centered({ children, testID }: { children: React.ReactNode; testID: string }) {
  return (
    <View style={[styles.root, styles.centered]} testID={testID}>
      {children}
    </View>
  );
}

function PhotoPreview({
  photo,
  onAnalyse,
  onRetake,
  onReplace,
}: {
  photo: PickedPhoto;
  onAnalyse: () => void;
  onRetake: () => void;
  onReplace: (photo: PickedPhoto) => void;
}) {
  const insets = useSafeAreaInsets();
  const replace = async () => {
    const next = await pickFromGallery().catch(() => null);
    if (next) onReplace(next);
  };
  return (
    <View style={styles.root} testID="scan-preview">
      <Image
        source={{ uri: photo.uri }}
        style={styles.previewImage}
        resizeMode="cover"
        accessibilityLabel="Your meal photo"
      />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + space[5] }]}>
        <Text variant="heading.md">Use this photo?</Text>
        <Text variant="body.sm" color="textSecondary">
          Make sure every dish is visible and in focus. The photo is analysed, not stored.
        </Text>
        <Button
          label="Analyse meal"
          leftIcon={Sparkles}
          size="lg"
          onPress={onAnalyse}
          testID="scan-analyse"
        />
        <View style={styles.row}>
          <View style={styles.flex}>
            <Button
              label="Retake"
              leftIcon={Camera}
              variant="secondary"
              onPress={onRetake}
              testID="scan-preview-retake"
            />
          </View>
          <View style={styles.flex}>
            <Button
              label="Replace"
              leftIcon={ImageIcon}
              variant="secondary"
              onPress={() => void replace()}
              testID="scan-preview-replace"
            />
          </View>
        </View>
      </View>
    </View>
  );
}

function ScanError({
  photo,
  message,
  onRetry,
  onRetake,
  onClose,
}: {
  photo: PickedPhoto;
  message: string;
  onRetry: () => void;
  onRetake: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root} testID="scan-error">
      <Image source={{ uri: photo.uri }} style={styles.previewImage} resizeMode="cover" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + space[5] }]}>
        <View style={styles.errorTitle}>
          <View style={styles.errorIcon}>
            <Icon icon={TriangleAlert} size={20} color="warning" />
          </View>
          <Text variant="heading.md">Couldn&rsquo;t analyse this meal</Text>
        </View>
        <Text variant="body.md" color="textSecondary" testID="scan-error-message">
          {message}
        </Text>
        <Button
          label="Try again"
          leftIcon={RefreshCw}
          size="lg"
          onPress={onRetry}
          testID="scan-retry"
        />
        <View style={styles.row}>
          <View style={styles.flex}>
            <Button
              label="Retake"
              leftIcon={Camera}
              variant="secondary"
              onPress={onRetake}
              testID="scan-error-retake"
            />
          </View>
          <View style={styles.flex}>
            <Button label="Close" variant="ghost" onPress={onClose} testID="scan-error-close" />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  centered: { alignItems: 'center', justifyContent: 'center', gap: space[3], padding: space[6] },
  previewImage: { flex: 1, backgroundColor: colors.card },
  sheet: {
    backgroundColor: colors.bgElevated,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    marginTop: -radius.xl,
    padding: space[5],
    gap: space[3],
  },
  row: { flexDirection: 'row', gap: space[3] },
  flex: { flex: 1 },
  errorTitle: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  errorIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
