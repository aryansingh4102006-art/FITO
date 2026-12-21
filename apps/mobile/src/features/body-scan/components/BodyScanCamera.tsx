/**
 * One pose at a time: a full-screen preview with a neck-to-feet frame, the pose's positioning
 * steps, a front/back camera switch and a self-timer so the user can step back and pose. Without
 * camera permission it offers the gallery instead.
 */
import { PHOTO_POSE_LABELS, type PhotoPose } from '@fito/shared';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { Camera, Image as ImageIcon, SwitchCamera, Timer, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pickFromGallery } from '@/features/scan/components/ScanCamera';
import { colors, radius, space, touchTarget } from '@/theme';
import { Button, Icon, PressableScale, Text, type IconComponent } from '@/ui';
import { POSE_GUIDE, type BodyPhoto } from '../photo';

const TIMER_STEPS = [0, 5, 10] as const;
export type TimerSeconds = (typeof TIMER_STEPS)[number];

export interface BodyScanCameraProps {
  pose: PhotoPose;
  /** "Photo 2 of 3". */
  progressLabel: string;
  onPhoto: (photo: BodyPhoto) => void;
  onClose: () => void;
  /** The self-timer, kept by the flow so the choice carries across poses. */
  timer: TimerSeconds;
  onChangeTimer: (timer: TimerSeconds) => void;
  /** Injected in tests. */
  pickImage?: () => Promise<BodyPhoto | null>;
}

export function BodyScanCamera({
  pose,
  progressLabel,
  onPhoto,
  onClose,
  timer,
  onChangeTimer,
  pickImage = pickFromGallery,
}: BodyScanCameraProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [facing, setFacing] = useState<CameraType>('back');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const insets = useSafeAreaInsets();
  const guide = POSE_GUIDE[pose];

  const stopCountdown = () => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
    setCountdown(null);
  };
  useEffect(
    () => () => {
      if (tick.current) clearInterval(tick.current);
    },
    [],
  );

  const take = async () => {
    setCapturing(true);
    try {
      const picture = await camera.current?.takePictureAsync({ quality: 0.85, exif: false });
      if (picture) onPhoto({ uri: picture.uri, width: picture.width, height: picture.height });
    } catch {
      setError("Couldn't take the photo. Try again.");
    } finally {
      setCapturing(false);
    }
  };

  const shutter = () => {
    if (!ready || capturing) return;
    if (countdown !== null) {
      stopCountdown();
      return;
    }
    setError(null);
    if (timer === 0) {
      void take();
      return;
    }
    let left: number = timer;
    setCountdown(left);
    tick.current = setInterval(() => {
      left -= 1;
      if (left > 0) {
        setCountdown(left);
        return;
      }
      stopCountdown();
      void take();
    }, 1000);
  };

  const gallery = async () => {
    setError(null);
    stopCountdown();
    try {
      const photo = await pickImage();
      if (photo) onPhoto(photo);
    } catch {
      setError("Couldn't open your gallery. Try again.");
    }
  };

  const nextTimer = () =>
    onChangeTimer(TIMER_STEPS[(TIMER_STEPS.indexOf(timer) + 1) % TIMER_STEPS.length] ?? 0);

  const closeButton = (
    <RoundButton icon={X} label="Close body scan" onPress={onClose} testID="body-camera-close" />
  );

  if (!permission) {
    return (
      <View style={[styles.fill, styles.center]} testID="body-camera-loading">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View
        style={[styles.fill, { paddingTop: insets.top + space[3] }]}
        testID="body-camera-permission"
      >
        <View style={[styles.topBar, styles.padX]}>{closeButton}</View>
        <View style={[styles.center, styles.permission]}>
          <View style={styles.permissionIcon}>
            <Icon icon={Camera} size={28} color="primary" />
          </View>
          <Text variant="heading.lg" align="center">
            {PHOTO_POSE_LABELS[pose]} photo
          </Text>
          <Text variant="body.md" color="textSecondary" align="center">
            FITO needs your camera to take body scan photos. You can also choose photos you already
            have.
          </Text>
          <View style={styles.permissionActions}>
            {permission.canAskAgain ? (
              <Button
                label="Allow camera"
                leftIcon={Camera}
                size="lg"
                onPress={() => void requestPermission()}
                testID="body-camera-allow"
              />
            ) : (
              <Button label="Open settings" size="lg" onPress={() => void Linking.openSettings()} />
            )}
            <Button
              label="Choose from gallery"
              variant="secondary"
              leftIcon={ImageIcon}
              size="lg"
              onPress={() => void gallery()}
              testID="body-camera-gallery-fallback"
            />
          </View>
          {error ? (
            <Text variant="body.sm" color="danger" align="center">
              {error}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }

  const busy = !ready || capturing;
  return (
    <View style={styles.fill} testID="body-camera">
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        facing={facing}
        animateShutter
        onCameraReady={() => setReady(true)}
        onMountError={() => setError('The camera could not start. Choose a photo instead.')}
      />
      <View
        style={[styles.overlay, { paddingTop: insets.top + space[3] }]}
        pointerEvents="box-none"
      >
        <View style={[styles.topBar, styles.padX]}>
          {closeButton}
          <View style={styles.titlePill}>
            <Text variant="label.sm" color="primary" testID="body-camera-pose">
              {PHOTO_POSE_LABELS[pose]} · {progressLabel}
            </Text>
          </View>
          <RoundButton
            icon={SwitchCamera}
            label={facing === 'back' ? 'Use the front camera' : 'Use the back camera'}
            onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
            testID="body-camera-flip"
          />
        </View>

        <View style={styles.frameArea} pointerEvents="none">
          <View style={styles.frame}>
            <View style={[styles.corner, styles.tl]} />
            <View style={[styles.corner, styles.tr]} />
            <View style={[styles.corner, styles.bl]} />
            <View style={[styles.corner, styles.br]} />
            <View style={styles.centreLine} />
            {countdown !== null ? (
              <View style={styles.countdown}>
                <Text variant="display.lg" color="primary" testID="body-camera-countdown">
                  {countdown}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + space[5] }]}>
          <View style={styles.steps}>
            {guide.steps.map((s) => (
              <Text key={s} variant="body.sm" color="textPrimary" align="center">
                {s}
              </Text>
            ))}
          </View>
          {error ? (
            <Text variant="body.sm" color="danger" align="center" testID="body-camera-error">
              {error}
            </Text>
          ) : null}
          <View style={styles.controls}>
            <RoundButton
              icon={ImageIcon}
              label="Choose from gallery"
              onPress={() => void gallery()}
              large
              testID="body-camera-gallery"
            />
            <PressableScale
              onPress={shutter}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={
                countdown !== null
                  ? 'Cancel timer'
                  : timer === 0
                    ? 'Take photo'
                    : `Take photo in ${timer} seconds`
              }
              accessibilityState={{ disabled: busy, busy: capturing }}
              style={styles.shutter}
              pressedScale={0.92}
              testID="body-camera-shutter"
            >
              <View style={[styles.shutterInner, busy && styles.shutterBusy]}>
                {capturing ? <ActivityIndicator color={colors.onPrimary} /> : null}
              </View>
            </PressableScale>
            <PressableScale
              onPress={nextTimer}
              accessibilityRole="button"
              accessibilityLabel={timer === 0 ? 'Self-timer off' : `Self-timer ${timer} seconds`}
              accessibilityHint="Changes the self-timer"
              style={[styles.round, styles.roundLarge, timer > 0 && styles.roundActive]}
              testID="body-camera-timer"
            >
              <Icon
                icon={Timer}
                size={20}
                rawColor={timer > 0 ? colors.onPrimary : colors.textPrimary}
              />
              <Text variant="label.sm" color={timer > 0 ? 'onPrimary' : 'textPrimary'}>
                {timer === 0 ? 'Off' : `${timer}s`}
              </Text>
            </PressableScale>
          </View>
        </View>
      </View>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  large = false,
  testID,
}: {
  icon: IconComponent;
  label: string;
  onPress: () => void;
  large?: boolean;
  testID?: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={[styles.round, large && styles.roundLarge]}
      testID={testID}
    >
      <Icon icon={icon} size={large ? 24 : 20} />
    </PressableScale>
  );
}

const SHUTTER = 78;
const CORNER = 28;

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  padX: { paddingHorizontal: space[5] },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titlePill: {
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: radius.full,
    backgroundColor: colors.overlay,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  frameArea: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[5] },
  frame: { width: '62%', aspectRatio: 0.42, maxHeight: '100%', justifyContent: 'center' },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: colors.primary },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: radius.md },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: radius.md },
  bl: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: radius.md,
  },
  br: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: radius.md,
  },
  centreLine: {
    position: 'absolute',
    top: CORNER,
    bottom: CORNER,
    left: '50%',
    width: 1,
    backgroundColor: colors.primaryBorder,
  },
  countdown: { alignSelf: 'center' },
  bottom: { backgroundColor: colors.overlay, paddingTop: space[4], gap: space[3] },
  steps: { paddingHorizontal: space[5], gap: 2 },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[8],
  },
  round: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.full,
    backgroundColor: colors.overlay,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundLarge: { width: 56, height: 56 },
  roundActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  shutter: {
    width: SHUTTER,
    height: SHUTTER,
    borderRadius: SHUTTER / 2,
    borderWidth: 4,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: SHUTTER - 16,
    height: SHUTTER - 16,
    borderRadius: (SHUTTER - 16) / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterBusy: { opacity: 0.6 },
  permission: { paddingHorizontal: space[8], gap: space[4] },
  permissionIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[2],
  },
  permissionActions: { alignSelf: 'stretch', gap: space[3], marginTop: space[4] },
});
