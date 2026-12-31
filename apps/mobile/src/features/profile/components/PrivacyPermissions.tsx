/**
 * Profile → Privacy: the three optional permissions, each independent and each sent to
 * PUT /me/consents with only its own field, so changing one never touches the others. The
 * server enforces every consent and does the deleting; this screen only reflects its answer.
 */
import { Images, RefreshCw, ScanFace, ScanLine } from 'lucide-react-native';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { meStore, useMe } from '@/lib/account/me';
import { useSession } from '@/lib/auth/useSession';
import { nutritionApi } from '@/lib/nutrition/api';
import { progressApi } from '@/lib/progress/api';
import { bodyScanApi } from '@/lib/progress/body-scan-api';
import { invalidateBodyScans, invalidatePhotos } from '@/lib/progress/cache';
import { photoImages } from '@/lib/progress/photo-images';
import { colors, space } from '@/theme';
import { Button, Card, Text } from '@/ui';
import { ConsentToggleCard } from './ConsentToggleCard';

export function PrivacyPermissions() {
  const session = useSession();
  const me = useMe();
  if (session.status !== 'signedIn') return null;

  if (me.status === 'error')
    return (
      <Card testID="privacy-error">
        <Text variant="body.sm" color="textSecondary">
          {me.message}
        </Text>
        <View style={styles.top}>
          <Button
            label="Try again"
            leftIcon={RefreshCw}
            variant="secondary"
            onPress={() => void meStore.load()}
            testID="privacy-retry"
          />
        </View>
      </Card>
    );
  if (me.status !== 'ready')
    return (
      <Card testID="privacy-loading">
        <ActivityIndicator
          color={colors.primary}
          accessibilityLabel="Loading your privacy settings"
        />
      </Card>
    );

  const { consents } = me.me;
  return (
    <View style={styles.list}>
      <ConsentToggleCard
        testID="ai-food-consent"
        details="ai-food-scan-consent"
        icon={ScanLine}
        title="AI food photo analysis"
        description="Meal photos you scan are sent to FITO's AI provider (Google Gemini) to estimate the food. Photos are analysed, not stored."
        consent={consents.aiFoodPhotos ?? null}
        update={(granted) => nutritionApi.setAiFoodConsent(granted)}
        successText={{
          on: 'AI food photo analysis is on.',
          off: 'AI food photo analysis is off. The scanner will ask again before analysing a photo.',
        }}
      />
      <ConsentToggleCard
        testID="ai-body-consent"
        details="ai-body-scan-consent"
        icon={ScanFace}
        title="AI body photo analysis"
        description="Body scan photos are sent to Google Gemini for general observations. Photos are analysed, not stored. Turning this off deletes unsaved body scan results; saved results stay until you delete them."
        consent={consents.aiBodyPhotos ?? null}
        update={(granted) => bodyScanApi.setConsent(granted)}
        confirmWithdraw={{
          title: 'Turn off AI body analysis?',
          message:
            'Unsaved body scan results are deleted now and new scans stop until you turn this on again. Saved results in your history are kept.',
          confirmLabel: 'Turn off',
        }}
        onChanged={() => invalidateBodyScans()}
        successText={{
          on: 'AI body photo analysis is on.',
          off: 'AI body photo analysis is off. Unsaved results were deleted.',
        }}
      />
      <ConsentToggleCard
        testID="photo-storage-consent"
        details="progress-photo-consent"
        icon={Images}
        title="Progress photo storage"
        description="Keep progress photos (and photos from body scans you choose to keep) in your private timeline. They are encrypted on FITO's server and only you can open them. Turning this off permanently deletes every stored photo."
        consent={consents.storeBodyPhotos ?? null}
        update={(granted) => progressApi.setPhotoConsent(granted)}
        confirmWithdraw={{
          title: 'Delete all photos?',
          message:
            'Every progress photo is permanently deleted and FITO stops keeping new ones. This cannot be undone.',
          confirmLabel: 'Delete all',
        }}
        onChanged={(granted) => {
          if (granted) return;
          photoImages.clear();
          invalidatePhotos();
          invalidateBodyScans();
        }}
        successText={{
          on: 'Progress photo storage is on.',
          off: 'Progress photo storage is off. All stored photos were deleted.',
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[3] },
  top: { marginTop: space[3] },
});
