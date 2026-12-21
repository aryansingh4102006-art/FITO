import { X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout, space } from '@/theme';
import { Button, IconButton, Text } from '@/ui';
import { ExerciseBrowser } from './ExerciseBrowser';

export interface ExercisePickerProps {
  visible: boolean;
  onClose: () => void;
  /** Ids in the order they were picked. */
  onAdd: (exerciseIds: string[]) => void;
  title?: string;
}

/** A full-screen sheet to pick one or more exercises from the library. */
export function ExercisePicker({
  visible,
  onClose,
  onAdd,
  title = 'Add exercises',
}: ExercisePickerProps) {
  const insets = useSafeAreaInsets();
  const [picked, setPicked] = useState<string[]>([]);
  const close = () => {
    setPicked([]);
    onClose();
  };
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={[styles.root, { paddingTop: insets.top + space[3] }]} testID="exercise-picker">
        <View style={styles.header}>
          <Text variant="heading.md" style={styles.flex} accessibilityRole="header">
            {title}
          </Text>
          <IconButton icon={X} label="Close" onPress={close} testID="picker-close" />
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ExerciseBrowser
            selectedIds={new Set(picked)}
            onSelect={(e) => toggle(e.id)}
            testID="picker-browser"
          />
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: insets.bottom + space[3] }]}>
          <Button
            label={
              picked.length === 0
                ? 'Select exercises'
                : picked.length === 1
                  ? 'Add 1 exercise'
                  : `Add ${picked.length} exercises`
            }
            disabled={picked.length === 0}
            onPress={() => {
              const ids = picked;
              setPicked([]);
              onAdd(ids);
            }}
            size="lg"
            testID="picker-add"
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space[3],
    gap: space[3],
  },
  flex: { flex: 1 },
  content: { paddingHorizontal: layout.screenPaddingX, paddingBottom: space[6] },
  footer: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
});
