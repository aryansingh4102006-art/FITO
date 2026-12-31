/**
 * Legal documents shown in the app (and, later, on public web pages). Plain structured text, so
 * the same source renders on the phone and the web and can be reviewed line by line.
 *
 * DRAFT STATUS: every document here is an initial draft written from FITO's actual
 * implementation. It must be reviewed by a qualified Indian legal professional before public
 * launch. Missing business information is written as a placeholder (see `placeholder`) so it is
 * visible in the app and easy to find; nothing is invented.
 */

export const LEGAL_DOCUMENT_IDS = [
  'privacy-policy',
  'terms',
  'ai-food-scan-consent',
  'ai-body-scan-consent',
  'progress-photo-consent',
  'account-deletion',
] as const;
export type LegalDocumentId = (typeof LEGAL_DOCUMENT_IDS)[number];

export type LegalBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: readonly string[] }
  /** A short highlighted statement (e.g. "not medical advice"). */
  | { kind: 'callout'; text: string };

export interface LegalSection {
  heading: string;
  blocks: readonly LegalBlock[];
}

export interface LegalDocument {
  id: LegalDocumentId;
  title: string;
  /** One or two sentences shown at the top. */
  summary: string;
  /**
   * Version of this text. For the consent documents and the terms it is the same value the
   * server records with the user's consent (e.g. AI_FOOD_PHOTOS_POLICY_VERSION).
   */
  version: string;
  /** When this version takes effect. A placeholder until launch. */
  effectiveDate: string;
  sections: readonly LegalSection[];
}

const PLACEHOLDER_OPEN = '[[TO BE PROVIDED: ';
const PLACEHOLDER_CLOSE = ']]';

/** Marks missing business or legal information. Shown as-is in the app so it cannot be missed. */
export const placeholder = (what: string): string =>
  `${PLACEHOLDER_OPEN}${what}${PLACEHOLDER_CLOSE}`;

/** Matches one placeholder; the captured group is what is missing. */
export const PLACEHOLDER_PATTERN = /\[\[TO BE PROVIDED: ([^\]]+)\]\]/g;

/** Splits text into plain parts and placeholder parts, for highlighting. */
export function splitPlaceholders(text: string): { text: string; placeholder: boolean }[] {
  const parts: { text: string; placeholder: boolean }[] = [];
  let last = 0;
  for (const match of text.matchAll(PLACEHOLDER_PATTERN)) {
    const start = match.index ?? 0;
    if (start > last) parts.push({ text: text.slice(last, start), placeholder: false });
    parts.push({ text: match[0], placeholder: true });
    last = start + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), placeholder: false });
  return parts;
}

/** Every piece of text in a document, in reading order. */
export function documentText(doc: LegalDocument): string[] {
  const out = [doc.title, doc.summary, doc.effectiveDate];
  for (const section of doc.sections) {
    out.push(section.heading);
    for (const block of section.blocks)
      if (block.kind === 'list') out.push(...block.items);
      else out.push(block.text);
  }
  return out;
}

/** The distinct missing items a document still has, in order of first appearance. */
export function findPlaceholders(doc: LegalDocument): string[] {
  const found = new Set<string>();
  for (const text of documentText(doc))
    for (const match of text.matchAll(PLACEHOLDER_PATTERN)) found.add(match[1] ?? '');
  return [...found];
}
