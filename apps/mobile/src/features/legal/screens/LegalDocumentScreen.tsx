/**
 * One legal document (privacy policy, terms, a consent text, the deletion policy), rendered from
 * the shared source in @fito/shared/legal. Works signed out (from sign-up) and offline: the text
 * ships with the app.
 *
 * While a document still has information to be provided, a banner says it is a draft and each
 * missing item is highlighted, so it can never pass for final text.
 */
import { isDraft, splitPlaceholders, type LegalBlock, type LegalDocument } from '@fito/shared';
import { FileWarning, Info } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StackHeader } from '@/features/training/components/StackHeader';
import { colors, radius, space } from '@/theme';
import { Card, Icon, Text } from '@/ui';

export interface LegalDocumentScreenProps {
  document: LegalDocument;
  onBack: () => void;
}

export function LegalDocumentScreen({ document, onBack }: LegalDocumentScreenProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + space[3] }]} testID="legal-document">
      <View style={styles.header}>
        <StackHeader eyebrow="FITO" title={document.title} onBack={onBack} />
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[8] }]}
      >
        {isDraft(document) ? (
          <View style={styles.draft} testID="legal-draft-banner" accessibilityRole="alert">
            <Icon icon={FileWarning} size={18} color="warning" />
            <Text variant="body.sm" color="warning" style={styles.flex}>
              Draft for legal review. Highlighted details are still to be provided, and this text
              may change before FITO launches.
            </Text>
          </View>
        ) : null}
        <Text variant="body.lg" color="textSecondary">
          {document.summary}
        </Text>
        <Text variant="body.sm" color="textMuted" testID="legal-version">
          <Rich text={`Version ${document.version} · Effective ${document.effectiveDate}`} />
        </Text>
        {document.sections.map((section) => (
          <View key={section.heading} style={styles.section}>
            <Text variant="heading.md" accessibilityRole="header">
              {section.heading}
            </Text>
            {section.blocks.map((block, i) => (
              <Block key={i} block={block} />
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function Block({ block }: { block: LegalBlock }) {
  if (block.kind === 'list')
    return (
      <View style={styles.list} accessibilityRole="list">
        {block.items.map((item) => (
          <View key={item} style={styles.item}>
            <View style={styles.bullet} />
            <Text variant="body.md" color="textSecondary" style={styles.flex}>
              <Rich text={item} />
            </Text>
          </View>
        ))}
      </View>
    );
  if (block.kind === 'callout')
    return (
      <Card variant="accent">
        <View style={styles.callout}>
          <Icon icon={Info} size={18} color="primary" />
          <Text variant="body.md" style={styles.flex}>
            <Rich text={block.text} />
          </Text>
        </View>
      </Card>
    );
  return (
    <Text variant="body.md" color="textSecondary">
      <Rich text={block.text} />
    </Text>
  );
}

/** Text with missing information highlighted in the warning colour. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {splitPlaceholders(text).map((part, i) =>
        part.placeholder ? (
          <Text key={i} variant="body.md" color="warning" style={styles.placeholder}>
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: space[5] },
  content: { paddingHorizontal: space[5], gap: space[4], paddingTop: space[2] },
  draft: {
    flexDirection: 'row',
    gap: space[3],
    padding: space[4],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningTint,
  },
  section: { gap: space[3], marginTop: space[2] },
  list: { gap: space[2] },
  item: { flexDirection: 'row', gap: space[3] },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    marginTop: 9,
  },
  callout: { flexDirection: 'row', gap: space[3] },
  placeholder: { fontStyle: 'italic' },
  flex: { flex: 1 },
});
