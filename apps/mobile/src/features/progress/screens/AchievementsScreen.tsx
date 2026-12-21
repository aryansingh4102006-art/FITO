import { ACHIEVEMENT_CATEGORIES, PR_LABELS } from '@fito/shared';
import { Trophy } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { space } from '@/theme';
import { Card, EmptyState, Icon, Screen, Text } from '@/ui';
import { StackHeader } from '@/features/training/components/StackHeader';
import { useWeightUnit } from '@/features/training/hooks';
import { formatPr } from '@/features/training/screens/TrainScreen';
import { AchievementBadge, CATEGORY_LABELS } from '../components/Achievements';
import { QueryBlock } from '../components/QueryBlock';
import { dayLabel, formatMass, useBodyUnits } from '../format';
import { useAchievements } from '../hooks';

export function AchievementsScreen({
  onBack,
  onOpenExercise,
}: {
  onBack: () => void;
  onOpenExercise: (exerciseId: string) => void;
}) {
  const query = useAchievements();
  const unit = useWeightUnit();
  const units = useBodyUnits();
  return (
    <Screen testID="achievements-screen">
      <StackHeader eyebrow="Progress" title="Achievements" onBack={onBack} />
      <QueryBlock
        state={query.state}
        reload={query.reload}
        loadingLabel="Loading achievements…"
        testID="all-achievements"
      >
        {(data) => (
          <>
            {ACHIEVEMENT_CATEGORIES.map((category) => {
              const list = data.achievements.filter((a) => a.category === category);
              const done = list.filter((a) => a.achieved).length;
              return (
                <View key={category} style={styles.section}>
                  <Text variant="heading.sm" accessibilityRole="header">
                    {CATEGORY_LABELS[category]}{' '}
                    <Text variant="body.sm" color="textMuted">
                      {done}/{list.length}
                    </Text>
                  </Text>
                  <View style={styles.grid}>
                    {list.map((a) => (
                      <View key={a.id} style={styles.cell}>
                        <AchievementBadge achievement={a} />
                      </View>
                    ))}
                  </View>
                </View>
              );
            })}

            <Text variant="heading.md" style={styles.section} accessibilityRole="header">
              Personal records
            </Text>
            {data.records.length === 0 ? (
              <EmptyState
                icon={Trophy}
                title="No records yet"
                message="Your heaviest lift, best estimated 1RM and most reps for every exercise are kept here."
                testID="records-empty"
              />
            ) : (
              data.records.map((r) => (
                <Card
                  key={r.exerciseId}
                  onPress={() => onOpenExercise(r.exerciseId)}
                  testID={`record-${r.exerciseId}`}
                >
                  <Text variant="label.md">{r.name}</Text>
                  <View style={styles.recordRow}>
                    {r.e1rmKg ? (
                      <Value
                        label="Est. 1RM"
                        value={formatMass(r.e1rmKg.value, units)}
                        date={r.e1rmKg.localDate}
                      />
                    ) : null}
                    {r.weightKg ? (
                      <Value
                        label="Heaviest"
                        value={`${formatMass(r.weightKg.value, units)} × ${r.weightKg.reps}`}
                        date={r.weightKg.localDate}
                      />
                    ) : null}
                    {!r.weightKg && r.reps ? (
                      <Value
                        label="Most reps"
                        value={String(r.reps.value)}
                        date={r.reps.localDate}
                      />
                    ) : null}
                  </View>
                </Card>
              ))
            )}

            {data.recentPrs.length > 0 ? (
              <>
                <Text variant="heading.md" style={styles.section} accessibilityRole="header">
                  Recent PRs
                </Text>
                <Card>
                  <View style={styles.prs}>
                    {data.recentPrs.map((pr) => (
                      <View
                        key={`${pr.sessionId}-${pr.exerciseId}-${pr.type}`}
                        style={styles.prRow}
                      >
                        <Icon icon={Trophy} size={16} color="primary" />
                        <View style={styles.flex}>
                          <Text variant="body.md" numberOfLines={1}>
                            {pr.exerciseName} · {PR_LABELS[pr.type]}
                          </Text>
                          <Text variant="body.sm" color="textMuted">
                            {dayLabel(pr.localDate)}
                          </Text>
                        </View>
                        <Text variant="numeric.md" color="primary">
                          {formatPr(pr, unit)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </Card>
              </>
            ) : null}
          </>
        )}
      </QueryBlock>
    </Screen>
  );
}

function Value({ label, value, date }: { label: string; value: string; date: string }) {
  return (
    <View style={styles.value}>
      <Text variant="label.sm" color="textMuted">
        {label}
      </Text>
      <Text variant="numeric.md">{value}</Text>
      <Text variant="body.sm" color="textMuted">
        {dayLabel(date)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space[3], gap: space[3] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space[1] },
  cell: { width: '33.33%', padding: space[1] },
  recordRow: { flexDirection: 'row', gap: space[4], marginTop: space[2] },
  value: { gap: 2 },
  prs: { gap: space[3] },
  prRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  flex: { flex: 1 },
});
