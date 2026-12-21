/**
 * Set or clear the weight goal. The start is the latest logged weight (set by the server), and
 * milestones are each quarter of the way. The current goal, if any, is shown with its progress.
 */
import { Target, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { describeError } from '@/lib/api/errors';
import { parseNumber } from '@/lib/training/workout';
import { progressApi } from '@/lib/progress/api';
import { invalidateBodyData } from '@/lib/progress/cache';
import { space } from '@/theme';
import { Button, Card, IconButton, Screen, Text, TextField } from '@/ui';
import { StackHeader } from '@/features/training/components/StackHeader';
import { GoalCard, MilestoneTrack } from '../components/BodyCards';
import { QueryBlock } from '../components/QueryBlock';
import { formatMass, massFromKg, massToKg, useBodyUnits } from '../format';
import { useBodyProgress } from '../hooks';

export function GoalScreen({
  onBack,
  onLogWeight,
}: {
  onBack: () => void;
  onLogWeight: () => void;
}) {
  const units = useBodyUnits();
  const body = useBodyProgress();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (weightKg: number | null) => {
    setSaving(true);
    setError(null);
    try {
      await progressApi.setWeightGoal(weightKg);
      invalidateBodyData();
      await body.reload();
      setText('');
      if (weightKg !== null) onBack();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    const value = parseNumber(text);
    if (value === null) {
      setError(`Enter your target weight in ${units.mass}.`);
      return;
    }
    void save(massToKg(value, units));
  };

  const clear = () =>
    Alert.alert(
      'Remove this goal?',
      'Your weight history stays; only the target and milestones go.',
      [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => void save(null) },
      ],
    );

  return (
    <Screen testID="goal-screen">
      <StackHeader eyebrow="Progress" title="Weight goal" onBack={onBack} />
      <QueryBlock
        state={body.state}
        reload={body.reload}
        loadingLabel="Loading your goal…"
        testID="goal"
      >
        {(data) => {
          const latest = data.weight.at(-1);
          return (
            <>
              {data.goal ? (
                <>
                  <GoalCard goal={data.goal} hasWeight units={units} onOpenGoal={() => undefined} />
                  <Card>
                    <View style={styles.row}>
                      <Text variant="body.md" color="textSecondary" style={styles.flex}>
                        Started at {formatMass(data.goal.startKg, units)}. Milestones count only
                        weigh-ins from then on.
                      </Text>
                      <IconButton
                        icon={Trash2}
                        label="Remove goal"
                        onPress={clear}
                        testID="goal-clear"
                      />
                    </View>
                    <MilestoneTrack goal={data.goal} units={units} />
                  </Card>
                </>
              ) : null}
              {latest ? (
                <Card>
                  <Text variant="heading.sm">
                    {data.goal ? 'Change your target' : 'Choose your target'}
                  </Text>
                  <Text variant="body.sm" color="textSecondary" style={styles.top}>
                    Your latest weight is {formatMass(latest.value, units)}. Your goal starts from
                    there.
                  </Text>
                  <View style={styles.top}>
                    <TextField
                      label={`Target weight (${units.mass})`}
                      value={text}
                      onChangeText={setText}
                      keyboardType="decimal-pad"
                      placeholder={String(massFromKg(latest.value, units))}
                      error={error ?? undefined}
                      testID="goal-input"
                    />
                  </View>
                  <View style={styles.top}>
                    <Button
                      label="Save goal"
                      leftIcon={Target}
                      loading={saving}
                      onPress={submit}
                      testID="goal-save"
                    />
                  </View>
                </Card>
              ) : (
                <Card testID="goal-needs-weight">
                  <Text variant="body.md" color="textSecondary">
                    Log your current weight first, so your goal has a starting point.
                  </Text>
                  <View style={styles.top}>
                    <Button label="Log weight" onPress={onLogWeight} />
                  </View>
                </Card>
              )}
            </>
          );
        }}
      </QueryBlock>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  top: { marginTop: space[3] },
});
