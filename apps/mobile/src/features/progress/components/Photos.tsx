import { PHOTO_POSE_LABELS, type ProgressPhoto } from '@fito/shared';
import { ImageOff, Lock } from 'lucide-react-native';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { usePhotoImage } from '@/lib/progress/photo-images';
import { colors, radius, space } from '@/theme';
import { Card, Icon, PressableScale, Text } from '@/ui';
import { dayLabel } from '../format';

/** A private photo: decrypted by the API for its owner, shown from memory. */
export function PhotoImage({
  photo,
  variant = 'thumb',
  style,
  testID,
}: {
  photo: Pick<ProgressPhoto, 'id' | 'pose' | 'localDate'>;
  variant?: 'thumb' | 'full';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { state, retry } = usePhotoImage(photo.id, variant);
  const label = `${PHOTO_POSE_LABELS[photo.pose]} photo, ${dayLabel(photo.localDate)}`;
  return (
    <View style={[styles.frame, style]} accessible accessibilityLabel={label} testID={testID}>
      {state.status === 'ready' ? (
        <Image source={{ uri: state.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : state.status === 'error' ? (
        <PressableScale
          onPress={retry}
          accessibilityLabel="Couldn't load the photo. Tap to retry."
          style={styles.center}
        >
          <Icon icon={ImageOff} size={20} color="textMuted" />
        </PressableScale>
      ) : (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      )}
    </View>
  );
}

export function PhotoTile({
  photo,
  onPress,
  selected,
  selectionIndex,
}: {
  photo: ProgressPhoto;
  onPress: () => void;
  selected?: boolean;
  /** 1 or 2 in compare mode. */
  selectionIndex?: number;
}) {
  return (
    <PressableScale
      onPress={onPress}
      style={styles.tile}
      accessibilityLabel={`${PHOTO_POSE_LABELS[photo.pose]} photo, ${dayLabel(photo.localDate)}${selected ? ', selected' : ''}`}
      accessibilityState={{ selected: !!selected }}
      testID={`photo-${photo.id}`}
    >
      <PhotoImage photo={photo} style={[styles.tileImage, selected ? styles.selected : null]} />
      {selectionIndex ? (
        <View style={styles.pick}>
          <Text variant="label.md" color="onPrimary">
            {selectionIndex}
          </Text>
        </View>
      ) : null}
      <Text variant="body.sm" color="textSecondary" numberOfLines={1}>
        {PHOTO_POSE_LABELS[photo.pose]} · {dayLabel(photo.localDate)}
      </Text>
    </PressableScale>
  );
}

export function PrivacyNote() {
  return (
    <Card testID="photo-privacy">
      <View style={styles.row}>
        <Icon icon={Lock} size={18} color="primary" />
        <Text variant="body.sm" color="textSecondary" style={styles.flex}>
          Only you can see these. Photos are stored encrypted, never shared, never used for AI, and
          you can delete any of them, or all of them, at any time.
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  frame: {
    overflow: 'hidden',
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tile: { width: '31%', gap: space[1] },
  tileImage: { width: '100%', aspectRatio: 4 / 5 },
  selected: { borderColor: colors.primary, borderWidth: 2 },
  pick: {
    position: 'absolute',
    top: space[2],
    right: space[2],
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
