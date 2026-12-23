/**
 * The private progress-photo timeline. The first visit asks for the storage consent and says
 * exactly what happens to the photos. Afterwards: add a front, side or back photo from the camera
 * or the gallery, filter by pose, page back through months, pick two to compare, or delete
 * everything and turn the feature off.
 */
import {
  MEASUREMENT_LIMITS,
  PHOTO_POSE_LABELS,
  PHOTO_POSES,
  addLocalDays,
  type PhotoPose,
  type ProgressPhoto,
  type ProgressPhotoList,
} from '@fito/shared';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Image as ImageIcon,
  Images,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { LegalLink } from '@/features/legal';
import { meStore, useMe } from '@/lib/account/me';
import { ApiClientError } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { toLocalDate } from '@/lib/dates';
import { progressApi } from '@/lib/progress/api';
import { invalidatePhotos, progressCache, progressKeys } from '@/lib/progress/cache';
import { photoImages } from '@/lib/progress/photo-images';
import { space } from '@/theme';
import { Button, Card, Chip, EmptyState, Icon, IconButton, Screen, Text } from '@/ui';
import { LoadingCard } from '@/features/training/components/QueryStates';
import { StackHeader } from '@/features/training/components/StackHeader';
import { PhotoTile, PrivacyNote } from '../components/Photos';
import { QueryBlock } from '../components/QueryBlock';
import { fullDayLabel, monthTitle } from '../format';
import { usePhotoList } from '../hooks';
import { preparePhoto, type PickedImage } from '../photo-prep';

export interface PhotosScreenProps {
  onBack: () => void;
  onOpenPhoto: (photo: ProgressPhoto) => void;
  onCompare: (a: ProgressPhoto, b: ProgressPhoto) => void;
  /** Injectable for tests. */
  pickImage?: (source: 'camera' | 'library') => Promise<PickedImage | null>;
  today?: string;
}

async function pickWithSystem(source: 'camera' | 'library'): Promise<PickedImage | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('camera-permission');
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    exif: false,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets[0];
  return asset ? { uri: asset.uri, width: asset.width, height: asset.height } : null;
}

export function PhotosScreen(props: PhotosScreenProps) {
  const me = useMe();
  useEffect(() => {
    if (me.status === 'idle') void meStore.load();
  }, [me.status]);

  if (me.status !== 'ready')
    return (
      <Screen testID="photos-screen">
        <StackHeader eyebrow="Progress" title="Progress photos" onBack={props.onBack} />
        {me.status === 'error' ? (
          <Card>
            <Text variant="body.md" color="textSecondary">
              {me.message}
            </Text>
            <View style={styles.top}>
              <Button label="Try again" variant="secondary" onPress={() => void meStore.load()} />
            </View>
          </Card>
        ) : (
          <LoadingCard label="Loading…" />
        )}
      </Screen>
    );
  if (!me.me.consents.storeBodyPhotos) return <ConsentGate onBack={props.onBack} />;
  return <Timeline {...props} />;
}

function ConsentGate({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allow = async () => {
    setBusy(true);
    setError(null);
    try {
      meStore.commit(await progressApi.setPhotoConsent(true));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };
  const points = [
    {
      icon: Lock,
      text: 'Photos are encrypted before they are stored, and only you can open them.',
    },
    { icon: ShieldCheck, text: 'They are never shared, never public and never sent to AI.' },
    {
      icon: Trash2,
      text: 'Delete any photo whenever you like. Turning this off deletes all of them.',
    },
  ];
  return (
    <Screen testID="photos-screen">
      <StackHeader eyebrow="Progress" title="Progress photos" onBack={onBack} />
      <Card variant="accent" testID="photo-consent">
        <Text variant="heading.sm">Keep private progress photos?</Text>
        <Text variant="body.md" color="textSecondary" style={styles.top}>
          Front, side and back photos taken every few weeks show changes the scale and tape can
          miss. FITO keeps them for you if you allow it.
        </Text>
        <View style={styles.points}>
          {points.map((p) => (
            <View key={p.text} style={styles.point}>
              <Icon icon={p.icon} size={18} color="primary" />
              <Text variant="body.sm" color="textSecondary" style={styles.flex}>
                {p.text}
              </Text>
            </View>
          ))}
        </View>
        <View style={styles.top}>
          <LegalLink document="progress-photo-consent" label="Read the full consent" />
        </View>
        {error ? (
          <Text variant="body.sm" color="danger" style={styles.top}>
            {error}
          </Text>
        ) : null}
        <View style={styles.top}>
          <Button
            label="Allow and continue"
            loading={busy}
            onPress={() => void allow()}
            testID="photo-consent-allow"
          />
        </View>
        <View style={styles.top}>
          <Button label="Not now" variant="ghost" onPress={onBack} />
        </View>
      </Card>
    </Screen>
  );
}

const FILTERS: readonly (PhotoPose | null)[] = [null, ...PHOTO_POSES];

function Timeline({
  onBack,
  onOpenPhoto,
  onCompare,
  pickImage = pickWithSystem,
  today = toLocalDate(new Date()),
}: PhotosScreenProps) {
  const [pose, setPose] = useState<PhotoPose | null>(null);
  const [newPose, setNewPose] = useState<PhotoPose>('front');
  const [localDate, setLocalDate] = useState(today);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [picked, setPicked] = useState<ProgressPhoto[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const list = usePhotoList(pose);
  const earliest = addLocalDays(today, -MEASUREMENT_LIMITS.backfillDays);

  const add = async (source: 'camera' | 'library') => {
    setMessage(null);
    let image: PickedImage | null;
    try {
      image = await pickImage(source);
    } catch {
      setMessage(
        'FITO needs camera access to take a photo. You can choose one from your gallery instead.',
      );
      return;
    }
    if (!image) return;
    setUploading(true);
    try {
      const prepared = await preparePhoto(image);
      await progressApi.uploadPhoto({ pose: newPose, localDate, ...prepared });
      invalidatePhotos();
      await list.reload();
      setMessage(`${PHOTO_POSE_LABELS[newPose]} photo saved for ${fullDayLabel(localDate)}.`);
    } catch (error) {
      setMessage(
        error instanceof ApiClientError && error.isConnectivity
          ? "You're offline, so the photo wasn't saved. Try again when you're connected."
          : describeError(error),
      );
    } finally {
      setUploading(false);
    }
  };

  const toggle = (photo: ProgressPhoto) => {
    if (!comparing) return onOpenPhoto(photo);
    setPicked((current) =>
      current.some((p) => p.id === photo.id)
        ? current.filter((p) => p.id !== photo.id)
        : [...current, photo].slice(-2),
    );
  };

  const loadMore = async (page: ProgressPhotoList) => {
    if (!page.nextCursor) return;
    setLoadingMore(true);
    try {
      const next = await progressApi.photos({ cursor: page.nextCursor, pose });
      progressCache.put<ProgressPhotoList>(progressKeys.photos(pose), {
        photos: [...page.photos, ...next.photos],
        nextCursor: next.nextCursor,
        total: next.total,
      });
    } catch (error) {
      setMessage(describeError(error));
    } finally {
      setLoadingMore(false);
    }
  };

  const turnOff = () =>
    Alert.alert(
      'Delete all photos?',
      'Every progress photo is permanently deleted and FITO stops keeping new ones. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete all',
          style: 'destructive',
          onPress: () => {
            void progressApi
              .setPhotoConsent(false)
              .then((me) => {
                photoImages.clear();
                invalidatePhotos();
                meStore.commit(me);
              })
              .catch((error: unknown) => setMessage(describeError(error)));
          },
        },
      ],
    );

  return (
    <Screen testID="photos-screen">
      <StackHeader
        eyebrow="Progress"
        title="Progress photos"
        onBack={onBack}
        trailing={
          <IconButton
            icon={Columns2}
            label={comparing ? 'Stop comparing' : 'Compare two photos'}
            onPress={() => {
              setComparing((c) => !c);
              setPicked([]);
            }}
            testID="photos-compare-toggle"
          />
        }
      />

      <Card testID="photo-add">
        <Text variant="heading.sm">Add a photo</Text>
        <View style={styles.chips}>
          {PHOTO_POSES.map((p) => (
            <Chip
              key={p}
              label={PHOTO_POSE_LABELS[p]}
              selected={newPose === p}
              onPress={() => setNewPose(p)}
              testID={`new-pose-${p}`}
            />
          ))}
        </View>
        <View style={styles.dateRow}>
          <IconButton
            icon={ChevronLeft}
            label="Previous day"
            onPress={() => setLocalDate((d) => (d > earliest ? addLocalDays(d, -1) : d))}
          />
          <Text variant="label.md" style={styles.dateText} testID="photo-date">
            {localDate === today ? 'Today' : fullDayLabel(localDate)}
          </Text>
          <IconButton
            icon={ChevronRight}
            label="Next day"
            onPress={() => setLocalDate((d) => (d < today ? addLocalDays(d, 1) : d))}
          />
        </View>
        <View style={styles.buttons}>
          <View style={styles.flex}>
            <Button
              label="Camera"
              leftIcon={Camera}
              loading={uploading}
              onPress={() => void add('camera')}
              testID="photo-camera"
            />
          </View>
          <View style={styles.flex}>
            <Button
              label="Gallery"
              variant="secondary"
              leftIcon={ImageIcon}
              disabled={uploading}
              onPress={() => void add('library')}
              testID="photo-gallery"
            />
          </View>
        </View>
        <Text variant="body.sm" color="textMuted" style={styles.top}>
          Same spot, same light, same time of day makes the comparison honest.
        </Text>
        {message ? (
          <Text
            variant="body.sm"
            color="textSecondary"
            style={styles.top}
            testID="photo-message"
            accessibilityLiveRegion="polite"
          >
            {message}
          </Text>
        ) : null}
      </Card>

      <View style={styles.chips}>
        {FILTERS.map((p) => (
          <Chip
            key={p ?? 'all'}
            label={p ? PHOTO_POSE_LABELS[p] : 'All'}
            selected={pose === p}
            onPress={() => setPose(p)}
            testID={`filter-${p ?? 'all'}`}
          />
        ))}
      </View>

      {comparing ? (
        <Card testID="compare-bar">
          <Text variant="body.md" color="textSecondary">
            {picked.length < 2
              ? `Pick ${2 - picked.length} more ${picked.length === 1 ? 'photo' : 'photos'} to compare.`
              : 'Ready to compare.'}
          </Text>
          <View style={styles.top}>
            <Button
              label="Compare"
              disabled={picked.length < 2}
              onPress={() => {
                const [a, b] = [...picked].sort((x, y) => (x.localDate < y.localDate ? -1 : 1));
                if (a && b) onCompare(a, b);
              }}
              testID="compare-open"
            />
          </View>
        </Card>
      ) : null}

      <QueryBlock
        state={list.state}
        reload={list.reload}
        loadingLabel="Loading your photos…"
        testID="photo-list"
      >
        {(page) =>
          page.photos.length === 0 ? (
            <EmptyState
              icon={Images}
              title={
                pose ? `No ${PHOTO_POSE_LABELS[pose].toLowerCase()} photos yet` : 'No photos yet'
              }
              message="Add your first photo above. Only you will ever see it."
              testID="photos-none"
            />
          ) : (
            <View style={styles.months}>
              {groupByMonth(page.photos).map(([month, photos]) => (
                <View key={month} style={styles.month}>
                  <Text variant="label.sm" color="textMuted">
                    {monthTitle(month)}
                  </Text>
                  <View style={styles.grid}>
                    {photos.map((p) => {
                      const index = picked.findIndex((x) => x.id === p.id);
                      return (
                        <PhotoTile
                          key={p.id}
                          photo={p}
                          onPress={() => toggle(p)}
                          selected={index >= 0}
                          selectionIndex={index >= 0 ? index + 1 : undefined}
                        />
                      );
                    })}
                  </View>
                </View>
              ))}
              {page.nextCursor ? (
                <Button
                  label="Show older photos"
                  variant="secondary"
                  loading={loadingMore}
                  onPress={() => void loadMore(page)}
                />
              ) : null}
              <Text variant="body.sm" color="textMuted" align="center">
                {page.total} {page.total === 1 ? 'photo' : 'photos'} in your timeline
              </Text>
            </View>
          )
        }
      </QueryBlock>

      <PrivacyNote />
      <Button
        label="Delete all photos and turn off"
        variant="ghost"
        leftIcon={Trash2}
        onPress={turnOff}
        testID="photos-turn-off"
      />
    </Screen>
  );
}

/** Newest month first; photos keep the server's order (newest day first). */
export function groupByMonth(photos: readonly ProgressPhoto[]): [string, ProgressPhoto[]][] {
  const months = new Map<string, ProgressPhoto[]>();
  for (const p of photos) {
    const key = `${p.localDate.slice(0, 7)}-01`;
    months.set(key, [...(months.get(key) ?? []), p]);
  }
  return [...months.entries()];
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { marginTop: space[3] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] },
  buttons: { flexDirection: 'row', gap: space[3], marginTop: space[3] },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[2] },
  dateText: { flex: 1, textAlign: 'center' },
  points: { gap: space[3], marginTop: space[4] },
  point: { flexDirection: 'row', gap: space[3], alignItems: 'flex-start' },
  months: { gap: space[5] },
  month: { gap: space[3] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: '3.5%', rowGap: space[3] },
});
