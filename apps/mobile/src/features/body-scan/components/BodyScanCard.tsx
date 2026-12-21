import { PHOTO_POSE_LABELS, bodyFatRangeLabel, type BodyScan } from '@fito/shared';
import { ChevronRight, ScanFace } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { fullDayLabel } from '@/features/progress/format';
import { colors, radius, space } from '@/theme';
import { Card, Icon, Text } from '@/ui';

/** One saved scan in a list: date, poses, the summary and the visual range if there was one. */
export function BodyScanCard({ scan, onPress }: { scan: BodyScan; onPress: () => void }) {
  const poses = scan.poses.map((p) => PHOTO_POSE_LABELS[p]).join(', ');
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`Body scan from ${fullDayLabel(scan.localDate)}`}
      testID={`body-scan-${scan.id}`}
    >
      <View style={styles.row}>
        <View style={styles.icon}>
          <Icon icon={ScanFace} size={20} color="primary" />
        </View>
        <View style={styles.text}>
          <Text variant="label.md">{fullDayLabel(scan.localDate)}</Text>
          <Text variant="body.sm" color="textMuted">
            {poses}
            {scan.bodyFatEstimate
              ? ` · ~${bodyFatRangeLabel(scan.bodyFatEstimate)} body fat (visual estimate)`
              : ''}
          </Text>
          {scan.summary ? (
            <Text variant="body.sm" color="textSecondary" numberOfLines={2}>
              {scan.summary}
            </Text>
          ) : null}
        </View>
        <Icon icon={ChevronRight} size={20} color="textMuted" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
});
