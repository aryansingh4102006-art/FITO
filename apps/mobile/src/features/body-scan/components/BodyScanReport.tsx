/**
 * A body scan result as the user reads it: summary and confidence first, then each observation
 * with its own confidence, posture (only where the photos allowed it), the body-fat range clearly
 * labelled as a rough visual estimate, what to track, the limitations and the disclaimer.
 */
import {
  BODY_AREA_LABELS,
  PHOTO_POSE_LABELS,
  PHOTO_QUALITY_COPY,
  bodyFatRangeLabel,
  compareBodyScans,
  type BodyScan,
} from '@fito/shared';
import {
  ArrowLeftRight,
  Dumbbell,
  Info,
  PersonStanding,
  Scale,
  Target,
  TriangleAlert,
} from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { CONFIDENCE_COPY } from '@/features/scan';
import { colors, dataColors, radius, space } from '@/theme';
import { Badge, Card, Icon, Text, type IconComponent } from '@/ui';
import { fullDayLabel } from '@/features/progress/format';

export function BodyScanReport({ scan, previous }: { scan: BodyScan; previous?: BodyScan | null }) {
  const overall = scan.overallConfidence ? CONFIDENCE_COPY[scan.overallConfidence] : null;
  return (
    <View style={styles.stack} testID="body-scan-report">
      <Card testID="body-scan-summary">
        <View style={styles.headRow}>
          <Text variant="label.sm" color="textMuted">
            {fullDayLabel(scan.localDate)} ·{' '}
            {scan.poses.map((p) => PHOTO_POSE_LABELS[p]).join(', ')}
          </Text>
          {overall ? (
            <Badge label={overall.label} tone={overall.tone} testID="body-scan-confidence" />
          ) : null}
        </View>
        {scan.analysable ? (
          <Text variant="heading.sm" style={styles.top}>
            {scan.summary ?? 'No clear summary from these photos.'}
          </Text>
        ) : (
          <View style={styles.top}>
            <Text variant="heading.sm">These photos couldn&rsquo;t be analysed</Text>
            <Text variant="body.sm" color="textSecondary" style={styles.small}>
              Nothing has been estimated. Retake the photos using the tips below.
            </Text>
          </View>
        )}
      </Card>

      {scan.qualityIssues.length > 0 ? (
        <Section icon={TriangleAlert} tint={colors.warning} title="Photo quality">
          {scan.qualityIssues.map((q) => (
            <View key={`${q.pose ?? 'all'}-${q.issue}`} style={styles.item}>
              <Text variant="label.md">
                {q.pose ? `${PHOTO_POSE_LABELS[q.pose]}: ` : ''}
                {PHOTO_QUALITY_COPY[q.issue].title}
              </Text>
              <Text variant="body.sm" color="textSecondary">
                {PHOTO_QUALITY_COPY[q.issue].tip}
              </Text>
            </View>
          ))}
        </Section>
      ) : null}

      {scan.analysable ? (
        <>
          <Section icon={Dumbbell} tint={dataColors.protein} title="Visible development">
            {scan.observations.length === 0 ? (
              <Text variant="body.sm" color="textSecondary">
                No area could be described with any confidence.
              </Text>
            ) : (
              scan.observations.map((o) => (
                <View key={o.area} style={styles.item} testID={`body-obs-${o.area}`}>
                  <View style={styles.headRow}>
                    <Text variant="label.md">{BODY_AREA_LABELS[o.area]}</Text>
                    <Badge
                      label={CONFIDENCE_COPY[o.confidenceLevel].label}
                      tone={CONFIDENCE_COPY[o.confidenceLevel].tone}
                    />
                  </View>
                  <Text variant="body.sm" color="textSecondary">
                    {o.note}
                  </Text>
                </View>
              ))
            )}
          </Section>

          <Section icon={PersonStanding} tint={dataColors.carbs} title="Posture">
            {scan.posture.assessable && scan.posture.notes.length > 0 ? (
              scan.posture.notes.map((n) => (
                <View key={n.note} style={styles.item}>
                  <Text variant="body.sm" color="textSecondary">
                    {n.note}
                  </Text>
                  <Text variant="label.sm" color="textMuted">
                    {CONFIDENCE_COPY[n.confidenceLevel].label}
                  </Text>
                </View>
              ))
            ) : (
              <Text variant="body.sm" color="textSecondary" testID="body-posture-unavailable">
                Posture couldn&rsquo;t be assessed reliably from these photos. A side photo in good
                light helps.
              </Text>
            )}
          </Section>

          <Section icon={Scale} tint={dataColors.fat} title="Body fat (visual estimate)">
            {scan.bodyFatEstimate ? (
              <View style={styles.item} testID="body-fat-estimate">
                <View style={styles.headRow}>
                  <Text variant="heading.lg">{bodyFatRangeLabel(scan.bodyFatEstimate)}</Text>
                  <Badge
                    label={CONFIDENCE_COPY[scan.bodyFatEstimate.confidenceLevel].label}
                    tone={CONFIDENCE_COPY[scan.bodyFatEstimate.confidenceLevel].tone}
                  />
                </View>
                <Text variant="body.sm" color="textSecondary">
                  A rough range guessed from the photos, not a measurement. Lighting, clothing and
                  posture change it. Use it only to compare scans taken the same way.
                </Text>
              </View>
            ) : (
              <Text variant="body.sm" color="textSecondary" testID="body-fat-none">
                No estimate: these photos don&rsquo;t support a sensible range.
              </Text>
            )}
          </Section>

          {scan.trackingSuggestions.length > 0 ? (
            <Section icon={Target} tint={colors.primary} title="Areas to track">
              {scan.trackingSuggestions.map((s) => (
                <Bullet key={s} text={s} />
              ))}
            </Section>
          ) : null}
        </>
      ) : null}

      {previous ? <BodyScanCompare previous={previous} current={scan} /> : null}

      <Section icon={Info} tint={colors.textSecondary} title="Limitations">
        {scan.limitations.map((l) => (
          <Bullet key={l} text={l} />
        ))}
        <Text variant="body.sm" color="textMuted" testID="body-scan-disclaimer">
          {scan.disclaimer}
        </Text>
      </Section>
    </View>
  );
}

/** Side by side, in the scans' own words. No AI judgement of change is made or implied. */
export function BodyScanCompare({ previous, current }: { previous: BodyScan; current: BodyScan }) {
  const c = compareBodyScans(previous, current);
  return (
    <Section icon={ArrowLeftRight} tint={colors.primary} title="Compared with your last scan">
      <View testID="body-scan-compare" style={styles.stackSmall}>
        <Text variant="body.sm" color="textSecondary">
          {fullDayLabel(previous.localDate)} · {c.daysBetween} days earlier.{' '}
          {c.sharedPoses.length === current.poses.length
            ? 'Same poses as this scan.'
            : c.sharedPoses.length === 0
              ? 'No poses in common, so the two are hard to compare.'
              : `Poses in common: ${c.sharedPoses.map((p) => PHOTO_POSE_LABELS[p]).join(', ')}.`}
        </Text>
        {c.bodyFat ? (
          <View style={styles.item}>
            <Text variant="label.md">Body fat (visual estimate)</Text>
            <Text variant="body.sm" color="textSecondary">
              Then {c.bodyFat.previous ? bodyFatRangeLabel(c.bodyFat.previous) : 'no estimate'} ·
              Now {c.bodyFat.current ? bodyFatRangeLabel(c.bodyFat.current) : 'no estimate'}
            </Text>
            {c.bodyFat.overlapping ? (
              <Text variant="body.sm" color="textMuted">
                The ranges overlap, so photos can&rsquo;t tell these apart.
              </Text>
            ) : null}
          </View>
        ) : null}
        {c.areas.map((a) => (
          <View key={a.area} style={styles.item} testID={`body-compare-${a.area}`}>
            <Text variant="label.md">{BODY_AREA_LABELS[a.area]}</Text>
            <Text variant="body.sm" color="textMuted">
              Then: {a.previous ?? 'Not described'}
            </Text>
            <Text variant="body.sm" color="textSecondary">
              Now: {a.current ?? 'Not described'}
            </Text>
          </View>
        ))}
        <Text variant="body.sm" color="textMuted">
          Differences in light, distance and clothing can look like change. Compare photos taken the
          same way, and trust your tape measure and scale for numbers.
        </Text>
      </View>
    </Section>
  );
}

function Section({
  icon,
  tint,
  title,
  children,
}: {
  icon: IconComponent;
  tint: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <View style={styles.sectionHead}>
        <View style={styles.sectionIcon}>
          <Icon icon={icon} size={18} rawColor={tint} />
        </View>
        <Text variant="heading.sm">{title}</Text>
      </View>
      <View style={styles.stackSmall}>{children}</View>
    </Card>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <View style={styles.bullet}>
      <View style={styles.dot} />
      <Text variant="body.sm" color="textSecondary" style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[3] },
  stackSmall: { gap: space[3] },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
    flexWrap: 'wrap',
  },
  top: { marginTop: space[3] },
  small: { marginTop: space[1] },
  item: { gap: space[1] },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    marginBottom: space[3],
  },
  sectionIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.cardPressed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bullet: { flexDirection: 'row', gap: space[2], alignItems: 'flex-start' },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
    marginTop: 7,
  },
  flex: { flex: 1 },
});
