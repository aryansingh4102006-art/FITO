/**
 * The AI body scan: consent (once, separate from every other consent) → guide and pose choice →
 * one guided photo per pose → review with retakes → analysis on the FITO API → result → saved to
 * the private history, optionally with the photos kept in the encrypted photo timeline (only if
 * the user has separately turned photo storage on).
 *
 * Every word of the result comes from the server's answer; the app never fills in findings.
 */
import {
  PHOTO_POSE_LABELS,
  PHOTO_POSES,
  type BodyScan,
  type PhotoPose,
  type ProgressPhoto,
  type UploadProgressPhotoRequest,
} from '@fito/shared';
import {
  Camera,
  CircleCheck,
  History,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { preparePhoto as prepareTimelinePhoto } from '@/features/progress/photo-prep';
import { meStore, useMe } from '@/lib/account/me';
import { ApiClientError } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { bodyScanApi, type BodyScanApi } from '@/lib/progress/body-scan-api';
import { progressApi } from '@/lib/progress/api';
import { invalidateBodyScans, invalidatePhotos } from '@/lib/progress/cache';
import { colors, radius, space } from '@/theme';
import { Button, Card, Checkbox, Chip, Icon, PressableScale, Text } from '@/ui';
import { BodyScanCamera, type TimerSeconds } from '../components/BodyScanCamera';
import { BodyScanConsent } from '../components/BodyScanConsent';
import { BodyScanReport } from '../components/BodyScanReport';
import {
  BodyPhotoTooLargeError,
  CAPTURE_TIPS,
  LOCAL_ISSUE_COPY,
  POSE_GUIDE,
  blocksAnalysis,
  checkPhoto,
  newRequestId,
  prepareBodyPhoto,
  type BodyPhoto,
} from '../photo';

type Photos = Partial<Record<PhotoPose, BodyPhoto>>;

type Step =
  | { kind: 'consent' }
  | { kind: 'guide' }
  | { kind: 'camera'; index: number; retake: boolean }
  | { kind: 'review' }
  | { kind: 'analysing' }
  | { kind: 'error'; message: string }
  | { kind: 'result'; scan: BodyScan; previous: BodyScan | null }
  | { kind: 'saved'; scan: BodyScan };

export interface BodyScanScreenProps {
  onClose: () => void;
  onOpenHistory: () => void;
  /** Injected in tests. */
  api?: BodyScanApi;
  prepare?: (photo: BodyPhoto) => Promise<{ mimeType: 'image/jpeg'; data: string }>;
  prepareForTimeline?: (
    photo: BodyPhoto,
  ) => Promise<Pick<UploadProgressPhotoRequest, 'image' | 'thumbnail'>>;
  uploadPhoto?: (body: UploadProgressPhotoRequest) => Promise<ProgressPhoto>;
  pickImage?: () => Promise<BodyPhoto | null>;
}

const isConsentError = (error: unknown) =>
  error instanceof ApiClientError &&
  error.code === 'FORBIDDEN' &&
  JSON.stringify(error.details ?? []).includes('AI_BODY_PHOTOS_CONSENT_REQUIRED');

export function BodyScanScreen({
  onClose,
  onOpenHistory,
  api = bodyScanApi,
  prepare = prepareBodyPhoto,
  prepareForTimeline = prepareTimelinePhoto,
  uploadPhoto = (body) => progressApi.uploadPhoto(body),
  pickImage,
}: BodyScanScreenProps) {
  const me = useMe();
  const [chosenStep, setStep] = useState<Step | null>(null);
  const [poses, setPoses] = useState<PhotoPose[]>([...PHOTO_POSES]);
  const [photos, setPhotos] = useState<Photos>({});
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [keepPhotos, setKeepPhotos] = useState(false);
  const [timer, setTimer] = useState<TimerSeconds>(10);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // One id per set of photos: a retry of the same photos never runs a second analysis.
  const requestId = useRef<string | null>(null);
  // Photos already uploaded to the timeline, so a retried save doesn't upload them twice.
  const uploaded = useRef<Partial<Record<PhotoPose, string>>>({});
  // Responses for an analysis the user cancelled (or left) are ignored.
  const attempt = useRef(0);
  useEffect(() => () => void (attempt.current += 1), []);

  useEffect(() => {
    if (me.status === 'idle') void meStore.load();
  }, [me.status]);

  const consented = me.status === 'ready' && Boolean(me.me.consents.aiBodyPhotos);
  const storageAllowed = me.status === 'ready' && Boolean(me.me.consents.storeBodyPhotos);
  const step: Step | null =
    chosenStep ?? (me.status === 'ready' ? { kind: consented ? 'guide' : 'consent' } : null);

  const allow = async () => {
    setConsentSaving(true);
    setConsentError(null);
    try {
      meStore.commit(await api.setConsent(true));
      setStep({ kind: 'guide' });
    } catch (error) {
      setConsentError(describeError(error));
    } finally {
      setConsentSaving(false);
    }
  };

  const photosChanged = () => {
    requestId.current = null;
    uploaded.current = {};
  };

  const onPhoto = (photo: BodyPhoto) => {
    if (step?.kind !== 'camera') return;
    const pose = poses[step.index];
    if (!pose) return;
    photosChanged();
    setPhotos((p) => ({ ...p, [pose]: photo }));
    const next = step.index + 1;
    setStep(
      step.retake || next >= poses.length
        ? { kind: 'review' }
        : { kind: 'camera', index: next, retake: false },
    );
  };

  const analyse = async () => {
    const id = ++attempt.current;
    setStep({ kind: 'analysing' });
    try {
      const prepared = [];
      for (const pose of poses) {
        const photo = photos[pose];
        if (photo) prepared.push({ pose, image: await prepare(photo) });
      }
      if (id !== attempt.current) return;
      requestId.current ??= newRequestId();
      const scan = await api.scan({ requestId: requestId.current, photos: prepared });
      if (id !== attempt.current) return;
      setKeepPhotos(false);
      setSaveError(null);
      setStep({ kind: 'result', scan, previous: null });
      // The latest saved scan, for a side-by-side. Optional: failure just leaves it out.
      api
        .list()
        .then((history) => {
          const previous = history.scans.find((s) => s.id !== scan.id) ?? null;
          if (id === attempt.current && previous)
            setStep((s) => (s?.kind === 'result' ? { ...s, previous } : s));
        })
        .catch(() => undefined);
    } catch (error) {
      if (id !== attempt.current) return;
      if (isConsentError(error)) {
        setStep({ kind: 'consent' });
        return;
      }
      const message =
        error instanceof BodyPhotoTooLargeError
          ? error.message
          : error instanceof ApiClientError
            ? describeError(error)
            : "These photos couldn't be prepared. Try other photos.";
      setStep({ kind: 'error', message });
    }
  };

  const save = async (scan: BodyScan) => {
    setSaving(true);
    setSaveError(null);
    try {
      const photoIds: string[] = [];
      if (keepPhotos && storageAllowed) {
        for (const pose of scan.poses) {
          const photo = photos[pose];
          if (!photo) continue;
          let kept = uploaded.current[pose];
          if (!kept) {
            const images = await prepareForTimeline(photo);
            kept = (await uploadPhoto({ pose, localDate: scan.localDate, ...images })).id;
            uploaded.current[pose] = kept;
            invalidatePhotos();
          }
          photoIds.push(kept);
        }
      }
      const saved = await api.save(scan.id, photoIds);
      invalidateBodyScans();
      setStep({ kind: 'saved', scan: saved });
    } catch (error) {
      setSaveError(describeError(error));
    } finally {
      setSaving(false);
    }
  };

  const startOver = () => {
    attempt.current += 1;
    photosChanged();
    setPhotos({});
    setStep({ kind: 'guide' });
  };

  if (me.status === 'error') {
    return (
      <Centered testID="body-scan-profile-error">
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
      <Centered testID="body-scan-loading">
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }

  switch (step.kind) {
    case 'consent':
      return (
        <BodyScanConsent
          onAllow={() => void allow()}
          onClose={onClose}
          saving={consentSaving}
          error={consentError}
        />
      );
    case 'guide':
      return (
        <Guide
          poses={poses}
          onTogglePose={(pose) =>
            setPoses((current) =>
              current.includes(pose)
                ? current.filter((p) => p !== pose)
                : PHOTO_POSES.filter((p) => p === pose || current.includes(p)),
            )
          }
          onStart={() => {
            photosChanged();
            setPhotos({});
            setStep({ kind: 'camera', index: 0, retake: false });
          }}
          onClose={onClose}
        />
      );
    case 'camera': {
      const pose = poses[step.index] ?? 'front';
      return (
        <BodyScanCamera
          pose={pose}
          progressLabel={`${step.index + 1} of ${poses.length}`}
          onPhoto={onPhoto}
          onClose={onClose}
          timer={timer}
          onChangeTimer={setTimer}
          {...(pickImage ? { pickImage } : {})}
        />
      );
    }
    case 'review':
      return (
        <Review
          poses={poses}
          photos={photos}
          onRetake={(index) => setStep({ kind: 'camera', index, retake: true })}
          onAnalyse={() => void analyse()}
          onStartOver={startOver}
          onClose={onClose}
        />
      );
    case 'analysing':
      return (
        <Centered testID="body-scan-analysing">
          <ActivityIndicator color={colors.primary} size="large" />
          <Text variant="heading.md" align="center">
            Analysing your photos
          </Text>
          <Text variant="body.md" color="textSecondary" align="center">
            This usually takes 10 to 30 seconds. Your photos are analysed, not stored.
          </Text>
          <Button
            label="Cancel"
            variant="ghost"
            onPress={() => {
              attempt.current += 1;
              setStep({ kind: 'review' });
            }}
            testID="body-scan-cancel"
          />
        </Centered>
      );
    case 'error':
      return (
        <Centered testID="body-scan-error">
          <View style={styles.errorIcon}>
            <Icon icon={TriangleAlert} size={24} color="warning" />
          </View>
          <Text variant="heading.md" align="center">
            Couldn&rsquo;t analyse these photos
          </Text>
          <Text
            variant="body.md"
            color="textSecondary"
            align="center"
            testID="body-scan-error-message"
          >
            {step.message}
          </Text>
          <View style={styles.wide}>
            <Button
              label="Try again"
              leftIcon={RefreshCw}
              size="lg"
              onPress={() => void analyse()}
              testID="body-scan-retry"
            />
            <Button
              label="Review photos"
              variant="secondary"
              onPress={() => setStep({ kind: 'review' })}
              testID="body-scan-error-review"
            />
            <Button label="Close" variant="ghost" onPress={onClose} />
          </View>
        </Centered>
      );
    case 'result':
      return (
        <Result
          scan={step.scan}
          previous={step.previous}
          storageAllowed={storageAllowed}
          keepPhotos={keepPhotos}
          onKeepPhotos={setKeepPhotos}
          saving={saving}
          saveError={saveError}
          onSave={() => void save(step.scan)}
          onRetake={() => setStep({ kind: 'review' })}
          onClose={onClose}
        />
      );
    case 'saved':
      return (
        <Centered testID="body-scan-saved">
          <View style={styles.savedIcon}>
            <Icon icon={CircleCheck} size={28} color="primary" />
          </View>
          <Text variant="heading.lg" align="center">
            Saved to your history
          </Text>
          <Text variant="body.md" color="textSecondary" align="center">
            {step.scan.photoIds.length > 0
              ? `Result and ${step.scan.photoIds.length} photo${step.scan.photoIds.length === 1 ? '' : 's'} kept privately. Only you can see them.`
              : 'Only the written result was kept. Only you can see it.'}
          </Text>
          <View style={styles.wide}>
            <Button
              label="View history"
              leftIcon={History}
              size="lg"
              onPress={onOpenHistory}
              testID="body-scan-open-history"
            />
            <Button label="Done" variant="ghost" onPress={onClose} testID="body-scan-done" />
          </View>
        </Centered>
      );
  }
}

function Centered({ children, testID }: { children: React.ReactNode; testID: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.root, styles.centered, { paddingBottom: insets.bottom + space[6] }]}
      testID={testID}
    >
      {children}
    </View>
  );
}

function TopBar({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <View style={styles.topBar}>
      <Text variant="heading.md">{title}</Text>
      <PressableScale
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close body scan"
        hitSlop={8}
        style={styles.close}
        testID="body-scan-close"
      >
        <Icon icon={X} size={20} />
      </PressableScale>
    </View>
  );
}

function Guide({
  poses,
  onTogglePose,
  onStart,
  onClose,
}: {
  poses: PhotoPose[];
  onTogglePose: (pose: PhotoPose) => void;
  onStart: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + space[3] }]} testID="body-scan-guide">
      <TopBar title="Body scan" onClose={onClose} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text variant="body.md" color="textSecondary">
          Three photos give the fullest picture. Take them the same way each time so scans can be
          compared.
        </Text>
        <Text variant="label.md">Photos to take</Text>
        <View style={styles.chips}>
          {PHOTO_POSES.map((pose) => (
            <Chip
              key={pose}
              label={PHOTO_POSE_LABELS[pose]}
              selected={poses.includes(pose)}
              mode="multiple"
              onPress={() => onTogglePose(pose)}
              testID={`body-pose-${pose}`}
            />
          ))}
        </View>
        {poses.map((pose) => (
          <Card key={pose}>
            <Text variant="heading.sm">{POSE_GUIDE[pose].title}</Text>
            <View style={styles.list}>
              {POSE_GUIDE[pose].steps.map((s) => (
                <Text key={s} variant="body.sm" color="textSecondary">
                  • {s}
                </Text>
              ))}
            </View>
          </Card>
        ))}
        <Card>
          <View style={styles.list}>
            {CAPTURE_TIPS.map((tip) => (
              <View key={tip.title}>
                <Text variant="label.md">{tip.title}</Text>
                <Text variant="body.sm" color="textSecondary">
                  {tip.text}
                </Text>
              </View>
            ))}
          </View>
        </Card>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space[5] }]}>
        <Button
          label={poses.length === 0 ? 'Choose at least one photo' : 'Start'}
          leftIcon={Camera}
          size="lg"
          disabled={poses.length === 0}
          onPress={onStart}
          testID="body-scan-start"
        />
      </View>
    </View>
  );
}

function Review({
  poses,
  photos,
  onRetake,
  onAnalyse,
  onStartOver,
  onClose,
}: {
  poses: PhotoPose[];
  photos: Photos;
  onRetake: (index: number) => void;
  onAnalyse: () => void;
  onStartOver: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const checks = poses.map((pose) => {
    const photo = photos[pose];
    return { pose, photo, issues: photo ? checkPhoto(photo) : [] };
  });
  const missing = checks.some((c) => !c.photo);
  const blocked = checks.some((c) => blocksAnalysis(c.issues));
  return (
    <View style={[styles.root, { paddingTop: insets.top + space[3] }]} testID="body-scan-review">
      <TopBar title="Review photos" onClose={onClose} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text variant="body.md" color="textSecondary">
          Check each photo shows you from neck to feet, in focus and in even light. Retake any that
          don&rsquo;t.
        </Text>
        {checks.map(({ pose, photo, issues }, index) => (
          <Card key={pose} testID={`body-review-${pose}`}>
            <View style={styles.reviewRow}>
              {photo ? (
                <Image
                  source={{ uri: photo.uri }}
                  style={styles.thumb}
                  resizeMode="cover"
                  accessibilityLabel={`${PHOTO_POSE_LABELS[pose]} photo`}
                />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty]} />
              )}
              <View style={styles.reviewText}>
                <Text variant="heading.sm">{PHOTO_POSE_LABELS[pose]}</Text>
                {!photo ? (
                  <Text variant="body.sm" color="warning">
                    No photo yet.
                  </Text>
                ) : issues.length === 0 ? (
                  <Text variant="body.sm" color="textSecondary">
                    Looks usable. The AI checks light and framing too.
                  </Text>
                ) : (
                  issues.map((issue) => (
                    <Text
                      key={issue}
                      variant="body.sm"
                      color={blocksAnalysis([issue]) ? 'danger' : 'warning'}
                      testID={`body-review-${pose}-${issue}`}
                    >
                      {LOCAL_ISSUE_COPY[issue]}
                    </Text>
                  ))
                )}
                <Button
                  label={photo ? 'Retake' : 'Take photo'}
                  leftIcon={Camera}
                  variant="secondary"
                  onPress={() => onRetake(index)}
                  testID={`body-review-${pose}-retake`}
                />
              </View>
            </View>
          </Card>
        ))}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space[5] }]}>
        <Button
          label="Analyse photos"
          leftIcon={Sparkles}
          size="lg"
          disabled={missing || blocked}
          onPress={onAnalyse}
          testID="body-scan-analyse"
        />
        <Button label="Start over" variant="ghost" onPress={onStartOver} />
      </View>
    </View>
  );
}

function Result({
  scan,
  previous,
  storageAllowed,
  keepPhotos,
  onKeepPhotos,
  saving,
  saveError,
  onSave,
  onRetake,
  onClose,
}: {
  scan: BodyScan;
  previous: BodyScan | null;
  storageAllowed: boolean;
  keepPhotos: boolean;
  onKeepPhotos: (keep: boolean) => void;
  saving: boolean;
  saveError: string | null;
  onSave: () => void;
  onRetake: () => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + space[3] }]} testID="body-scan-result">
      <TopBar title="Your body scan" onClose={onClose} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <BodyScanReport scan={scan} previous={previous} />
        {scan.analysable ? (
          <Card>
            {storageAllowed ? (
              <Checkbox
                checked={keepPhotos}
                onChange={onKeepPhotos}
                label="Also keep these photos in my private photo timeline (encrypted, only visible to me)"
                testID="body-scan-keep-photos"
              />
            ) : (
              <Text variant="body.sm" color="textSecondary" testID="body-scan-photos-not-kept">
                Your photos won&rsquo;t be kept, only the written result. To keep photos with future
                scans, turn on the private photo timeline in Progress.
              </Text>
            )}
          </Card>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space[5] }]}>
        {saveError ? (
          <Text variant="body.sm" color="danger" testID="body-scan-save-error">
            {saveError}
          </Text>
        ) : null}
        {scan.analysable ? (
          <Button
            label="Save to history"
            size="lg"
            loading={saving}
            onPress={onSave}
            testID="body-scan-save"
          />
        ) : null}
        <Button
          label="Retake photos"
          leftIcon={Camera}
          variant={scan.analysable ? 'secondary' : 'primary'}
          onPress={onRetake}
          testID="body-scan-retake"
        />
        {scan.analysable ? (
          <Text variant="body.sm" color="textMuted" align="center">
            Not saved? The result is deleted automatically within 24 hours.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  centered: { alignItems: 'center', justifyContent: 'center', gap: space[3], padding: space[6] },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[5],
    paddingBottom: space[3],
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { paddingHorizontal: space[5], paddingBottom: space[6], gap: space[3] },
  chips: { flexDirection: 'row', gap: space[2], flexWrap: 'wrap' },
  list: { gap: space[2], marginTop: space[2] },
  footer: {
    paddingHorizontal: space[5],
    paddingTop: space[3],
    gap: space[2],
    borderTopWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  reviewRow: { flexDirection: 'row', gap: space[4] },
  thumb: { width: 84, height: 132, borderRadius: radius.md, backgroundColor: colors.cardPressed },
  thumbEmpty: { borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  reviewText: { flex: 1, gap: space[2] },
  errorIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wide: { alignSelf: 'stretch', gap: space[2], marginTop: space[3] },
});
