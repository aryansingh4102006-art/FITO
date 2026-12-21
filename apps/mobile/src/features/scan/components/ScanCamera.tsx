/**
 * The scanner's camera: a full-screen preview with a plate frame, shutter, gallery and torch.
 * Without camera permission it explains why and offers the gallery instead, so the scanner always
 * has a way forward.
 */
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Flashlight, FlashlightOff, Image as ImageIcon, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space, touchTarget } from '@/theme';
import { Button, Icon, PressableScale, Text } from '@/ui';
import type { PickedPhoto } from '../image';
import { ScanFrame } from './ScanFrame';

export interface ScanCameraProps {
  onPhoto: (photo: PickedPhoto) => void;
  onClose: () => void;
}

/** Opens the system photo picker. Returns null when the user cancels. */
export async function pickFromGallery(): Promise<PickedPhoto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
    exif: false,
  });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? { uri: asset.uri, width: asset.width, height: asset.height } : null;
}

export function ScanCamera({ onPhoto, onClose }: ScanCameraProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const frame = Math.min(width - space[8] * 2, 360);

  const capture = async () => {
    if (!ready || capturing) return;
    setCapturing(true);
    setError(null);
    try {
      const picture = await camera.current?.takePictureAsync({ quality: 0.85, exif: false });
      if (picture) onPhoto({ uri: picture.uri, width: picture.width, height: picture.height });
    } catch {
      setError("Couldn't take the photo. Try again.");
    } finally {
      setCapturing(false);
    }
  };

  const gallery = async () => {
    setError(null);
    try {
      const photo = await pickFromGallery();
      if (photo) onPhoto(photo);
    } catch {
      setError("Couldn't open your gallery. Try again.");
    }
  };

  const closeButton = (
    <RoundButton icon={X} label="Close scanner" onPress={onClose} testID="scan-close" />
  );

  if (!permission) {
    return (
      <View style={[styles.fill, styles.center]} testID="scan-camera-loading">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View
        style={[styles.fill, { paddingTop: insets.top + space[3] }]}
        testID="scan-camera-permission"
      >
        <View style={[styles.topBar, styles.padX]}>{closeButton}</View>
        <View style={[styles.center, styles.permission]}>
          <View style={styles.permissionIcon}>
            <Icon icon={Camera} size={28} color="primary" />
          </View>
          <Text variant="heading.lg" align="center">
            Point, shoot, log
          </Text>
          <Text variant="body.md" color="textSecondary" align="center">
            FITO needs your camera to photograph meals. Photos are only used to analyse the meal.
            You can also choose a photo you already have.
          </Text>
          <View style={styles.permissionActions}>
            {permission.canAskAgain ? (
              <Button
                label="Allow camera"
                leftIcon={Camera}
                size="lg"
                onPress={() => void requestPermission()}
                testID="scan-allow-camera"
              />
            ) : (
              <Button
                label="Open settings"
                size="lg"
                onPress={() => void Linking.openSettings()}
                testID="scan-open-settings"
              />
            )}
            <Button
              label="Choose from gallery"
              variant="secondary"
              leftIcon={ImageIcon}
              size="lg"
              onPress={() => void gallery()}
              testID="scan-gallery-fallback"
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

  return (
    <View style={styles.fill} testID="scan-camera">
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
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
            <Text variant="label.sm" color="primary">
              AI Food Scan
            </Text>
          </View>
          <RoundButton
            icon={torch ? FlashlightOff : Flashlight}
            label={torch ? 'Turn light off' : 'Turn light on'}
            onPress={() => setTorch((on) => !on)}
            active={torch}
            testID="scan-torch"
          />
        </View>

        <View style={styles.center}>
          <ScanFrame size={frame} />
          <View style={styles.hint}>
            <Text variant="body.sm" color="textPrimary" align="center">
              Fit the whole plate inside the frame, in good light
            </Text>
          </View>
        </View>

        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + space[6] }]}>
          <RoundButton
            icon={ImageIcon}
            label="Choose from gallery"
            onPress={() => void gallery()}
            large
            testID="scan-gallery"
          />
          <PressableScale
            onPress={() => void capture()}
            disabled={!ready || capturing}
            accessibilityRole="button"
            accessibilityLabel="Take photo"
            accessibilityState={{ disabled: !ready || capturing, busy: capturing }}
            style={styles.shutter}
            pressedScale={0.92}
            testID="scan-shutter"
          >
            <View style={[styles.shutterInner, (!ready || capturing) && styles.shutterBusy]}>
              {capturing ? <ActivityIndicator color={colors.onPrimary} /> : null}
            </View>
          </PressableScale>
          <View style={styles.sideSlot} />
        </View>
        {error ? (
          <View style={[styles.errorPill, { bottom: insets.bottom + 132 }]}>
            <Text variant="body.sm" color="textPrimary" align="center">
              {error}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  active = false,
  large = false,
  testID,
}: {
  icon: typeof X;
  label: string;
  onPress: () => void;
  active?: boolean;
  large?: boolean;
  testID?: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={[styles.round, large && styles.roundLarge, active && styles.roundActive]}
      testID={testID}
    >
      <Icon
        icon={icon}
        size={large ? 24 : 20}
        rawColor={active ? colors.onPrimary : colors.textPrimary}
      />
    </PressableScale>
  );
}

const SHUTTER = 78;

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
  hint: {
    marginTop: space[5],
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: radius.full,
    backgroundColor: colors.overlay,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[8],
    paddingTop: space[5],
    backgroundColor: colors.overlay,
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
  sideSlot: { width: 56, height: 56 },
  shutter: {
    width: SHUTTER,
    height: SHUTTER,
    borderRadius: SHUTTER / 2,
    borderWidth: 4,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 0 24px rgba(163,230,53,0.35)',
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
  errorPill: {
    position: 'absolute',
    left: space[8],
    right: space[8],
    padding: space[3],
    borderRadius: radius.md,
    backgroundColor: colors.overlay,
    borderWidth: 1,
    borderColor: colors.danger,
  },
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
