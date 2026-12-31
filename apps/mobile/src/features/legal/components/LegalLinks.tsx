/**
 * Ways into the legal documents: one link (consent prompts, sign-up) or the list in
 * Profile → Privacy. Each opens /legal/<id>, which works signed out and offline.
 */
import { LEGAL_DOCUMENTS, type LegalDocumentId } from '@fito/shared';
import { router } from 'expo-router';
import { ChevronRight, FileText } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space, touchTarget } from '@/theme';
import { Card, Icon, Text } from '@/ui';

export function openLegalDocument(id: LegalDocumentId): void {
  router.push({ pathname: '/legal/[id]', params: { id } });
}

export interface LegalLinkProps {
  document: LegalDocumentId;
  /** Defaults to the document's title. */
  label?: string;
  testID?: string;
}

/** An inline link to one document, styled as FITO's lime text link. */
export function LegalLink({ document, label, testID }: LegalLinkProps) {
  const text = label ?? LEGAL_DOCUMENTS[document].title;
  return (
    <Pressable
      onPress={() => openLegalDocument(document)}
      accessibilityRole="link"
      accessibilityLabel={text}
      accessibilityHint="Opens the full text"
      hitSlop={8}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      testID={testID ?? `legal-link-${document}`}
    >
      <Icon icon={FileText} size={16} color="primary" />
      <Text variant="label.md" color="primary">
        {text}
      </Text>
    </Pressable>
  );
}

const PRIVACY_DOCUMENTS: readonly { id: LegalDocumentId; subtitle: string }[] = [
  { id: 'privacy-policy', subtitle: 'What FITO collects, why, and your rights' },
  { id: 'terms', subtitle: 'The agreement for using FITO' },
  { id: 'ai-food-scan-consent', subtitle: 'How meal photos are analysed' },
  { id: 'ai-body-scan-consent', subtitle: 'How body photos are analysed' },
  { id: 'progress-photo-consent', subtitle: 'How stored photos are protected' },
  { id: 'account-deletion', subtitle: 'What is deleted, and what is kept' },
];

/** Profile → Privacy: every document, one row each. */
export function LegalDocumentList() {
  return (
    <Card padding={space[2]} testID="legal-documents">
      {PRIVACY_DOCUMENTS.map(({ id, subtitle }, i) => (
        <View key={id}>
          {i > 0 ? <View style={styles.divider} /> : null}
          <Pressable
            onPress={() => openLegalDocument(id)}
            accessibilityRole="link"
            accessibilityLabel={`${LEGAL_DOCUMENTS[id].title}. ${subtitle}`}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            testID={`legal-row-${id}`}
          >
            <View style={styles.leading}>
              <Icon icon={FileText} size={18} color="primary" />
            </View>
            <View style={styles.flex}>
              <Text variant="label.md">{LEGAL_DOCUMENTS[id].title}</Text>
              <Text variant="body.sm" color="textSecondary">
                {subtitle}
              </Text>
            </View>
            <Icon icon={ChevronRight} size={18} color="textMuted" />
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: touchTarget,
    alignSelf: 'flex-start',
  },
  pressed: { opacity: 0.7 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: touchTarget + space[2],
    paddingHorizontal: space[2],
    borderRadius: radius.md,
  },
  rowPressed: { backgroundColor: colors.cardPressed },
  leading: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  flex: { flex: 1, gap: 2 },
});
