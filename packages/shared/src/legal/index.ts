/**
 * FITO's legal documents (drafts pending legal review). See types.ts for the draft status and
 * business.ts for the information still to be provided.
 */
import { ACCOUNT_DELETION_POLICY } from './account-deletion';
import { AI_BODY_SCAN_CONSENT, AI_FOOD_SCAN_CONSENT, PROGRESS_PHOTO_CONSENT } from './consents';
import { PRIVACY_POLICY } from './privacy-policy';
import { TERMS } from './terms';
import {
  LEGAL_DOCUMENT_IDS,
  findPlaceholders,
  type LegalDocument,
  type LegalDocumentId,
} from './types';

export * from './types';
export { BUSINESS } from './business';
export { PRIVACY_POLICY, PRIVACY_POLICY_VERSION } from './privacy-policy';
export { TERMS } from './terms';
export { AI_BODY_SCAN_CONSENT, AI_FOOD_SCAN_CONSENT, PROGRESS_PHOTO_CONSENT } from './consents';
export { ACCOUNT_DELETION_POLICY, ACCOUNT_DELETION_POLICY_VERSION } from './account-deletion';

export const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  'privacy-policy': PRIVACY_POLICY,
  terms: TERMS,
  'ai-food-scan-consent': AI_FOOD_SCAN_CONSENT,
  'ai-body-scan-consent': AI_BODY_SCAN_CONSENT,
  'progress-photo-consent': PROGRESS_PHOTO_CONSENT,
  'account-deletion': ACCOUNT_DELETION_POLICY,
};

export function isLegalDocumentId(value: unknown): value is LegalDocumentId {
  return typeof value === 'string' && (LEGAL_DOCUMENT_IDS as readonly string[]).includes(value);
}

/** A document still missing business or legal information is a draft and must not ship. */
export function isDraft(doc: LegalDocument): boolean {
  return findPlaceholders(doc).length > 0;
}
