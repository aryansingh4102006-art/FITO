import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_DELETION_POLICY,
  AI_BODY_PHOTOS_POLICY_VERSION,
  AI_FOOD_PHOTOS_POLICY_VERSION,
  BUSINESS,
  LEGAL_DOCUMENTS,
  LEGAL_DOCUMENT_IDS,
  PLACEHOLDER_PATTERN,
  STORE_BODY_PHOTOS_POLICY_VERSION,
  TERMS_VERSION,
  documentText,
  findPlaceholders,
  isDraft,
  isLegalDocumentId,
  placeholder,
  splitPlaceholders,
} from '../src';

const docs = LEGAL_DOCUMENT_IDS.map((id) => LEGAL_DOCUMENTS[id]);
const textOf = (id: (typeof LEGAL_DOCUMENT_IDS)[number]) =>
  documentText(LEGAL_DOCUMENTS[id]).join('\n');
/** Text with every placeholder removed: what the document states as fact. */
const statedText = (id: (typeof LEGAL_DOCUMENT_IDS)[number]) =>
  textOf(id).replace(PLACEHOLDER_PATTERN, '');

describe('legal documents', () => {
  it('has one complete document per id', () => {
    expect(Object.keys(LEGAL_DOCUMENTS).sort()).toEqual([...LEGAL_DOCUMENT_IDS].sort());
    for (const doc of docs) {
      expect(LEGAL_DOCUMENTS[doc.id]).toBe(doc);
      expect(doc.title.length).toBeGreaterThan(3);
      expect(doc.summary.length).toBeGreaterThan(20);
      expect(doc.sections.length).toBeGreaterThan(2);
      for (const section of doc.sections) {
        expect(section.heading.trim()).not.toBe('');
        expect(section.blocks.length).toBeGreaterThan(0);
      }
    }
  });

  it('versions the consent texts and terms exactly as the server records them', () => {
    expect(LEGAL_DOCUMENTS['ai-food-scan-consent'].version).toBe(AI_FOOD_PHOTOS_POLICY_VERSION);
    expect(LEGAL_DOCUMENTS['ai-body-scan-consent'].version).toBe(AI_BODY_PHOTOS_POLICY_VERSION);
    expect(LEGAL_DOCUMENTS['progress-photo-consent'].version).toBe(
      STORE_BODY_PHOTOS_POLICY_VERSION,
    );
    expect(LEGAL_DOCUMENTS.terms.version).toBe(TERMS_VERSION);
  });

  it('invents no business details: every one is a visible placeholder', () => {
    for (const value of Object.values(BUSINESS))
      expect(value).toMatch(/^\[\[TO BE PROVIDED: .+\]\]$/);
    for (const id of LEGAL_DOCUMENT_IDS) {
      const stated = statedText(id);
      expect(stated, `${id} states an email address`).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
      expect(stated, `${id} states a web address`).not.toMatch(/https?:\/\/|www\./i);
      expect(stated, `${id} states a phone number`).not.toMatch(/\+?\d[\d -]{8,}\d/);
      // A malformed placeholder would hide missing information from findPlaceholders.
      expect(stated, `${id} has a malformed placeholder`).not.toContain('[[');
    }
  });

  it('marks every document as a draft until the missing information is provided', () => {
    for (const doc of docs) expect(isDraft(doc), doc.id).toBe(true);
    expect(findPlaceholders(LEGAL_DOCUMENTS.terms)).toContain(
      'minimum age decision: the app currently accepts 16+, but Indian law and the Gemini API terms point to 18+',
    );
  });

  it('claims no certification or protection FITO does not have', () => {
    for (const id of LEGAL_DOCUMENT_IDS) {
      const stated = statedText(id);
      expect(stated).not.toMatch(/end-to-end/i);
      expect(stated).not.toMatch(/HIPAA|SOC ?2|ISO\/IEC 27001 certified|certified by/i);
    }
    expect(statedText('privacy-policy')).toContain(
      'FITO does not currently hold any security certification',
    );
  });

  it('explains everything the privacy policy must cover', () => {
    const policy = statedText('privacy-policy');
    for (const required of [
      'Data Fiduciary',
      'What we collect',
      'Google Gemini',
      'FITO does not store food scan or body scan photos',
      'AES-256-GCM',
      'withdraw any of them at any time in Profile → Privacy',
      'delete your account',
      '180 days',
      'Who else processes your data',
      'Nominate another person',
      'Data Protection Board of India',
      '90 days',
      'not a medical device',
      'We never sell your personal data',
    ])
      expect(policy, required).toContain(required);
  });

  it('tells each consent what is stored, what is not, and how to withdraw', () => {
    expect(statedText('ai-food-scan-consent')).toContain('The photo is not stored by FITO');
    expect(statedText('ai-body-scan-consent')).toContain(
      'The photos are not stored by this analysis',
    );
    expect(statedText('progress-photo-consent')).toContain('AES-256-GCM');
    for (const id of [
      'ai-food-scan-consent',
      'ai-body-scan-consent',
      'progress-photo-consent',
    ] as const) {
      expect(statedText(id)).toContain('withdraw it at any time in Profile → Privacy');
    }
    expect(statedText('ai-food-scan-consent')).toContain('Google Gemini');
    expect(statedText('ai-body-scan-consent')).toContain('Google Gemini');
    expect(statedText('progress-photo-consent')).toContain(
      'Storing photos does not send them to AI',
    );
    expect(statedText('progress-photo-consent')).toContain(
      'Withdrawing permanently deletes every stored progress photo',
    );
  });

  it('describes deletion as built: immediate, verified, with what is kept', () => {
    const deletion = statedText('account-deletion');
    expect(deletion).toContain('Deletion is immediate and permanent');
    expect(deletion).toContain('type DELETE');
    expect(deletion).toContain('FITO checks that nothing remains before confirming');
    expect(deletion).toContain('Database backups');
  });

  it('states what the deletion receipt keeps, for how long, and what it can and cannot do', () => {
    const deletion = statedText('account-deletion');
    expect(deletion).toContain('The only exception is the deletion receipt described below');
    const receipt = deletion.split('\n').find((line) => line.startsWith('Deletion receipt:')) ?? '';
    expect(receipt).toContain('30 days from the deletion request');
    expect(receipt).toContain('only your account ID and a one-way hash');
    expect(receipt).toContain('cannot be used to sign in');
  });

  it('leaves pricing, payment, cancellation, refunds and liability to be confirmed', () => {
    const stated = statedText('terms');
    expect(stated).not.toMatch(/free of charge|₹|\bINR\b|per month|per year|subscription/i);
    expect(stated).not.toMatch(/not liable|reasonable care|liability is limited/i);
    const gaps = findPlaceholders(LEGAL_DOCUMENTS.terms).join('\n');
    for (const topic of ['price', 'payment', 'cancel', 'refund', 'limitation of liability']) {
      expect(gaps).toContain(topic);
    }
  });

  it('states as fact only the on-phone clean-up that is built', () => {
    const section = ACCOUNT_DELETION_POLICY.sections.find((s) => s.heading === 'On your phone');
    const full = section ? documentText({ ...ACCOUNT_DELETION_POLICY, sections: [section] }) : [];
    const text = full.join('\n');
    const stated = text.replace(PLACEHOLDER_PATTERN, '');
    // Built (stage 2d-1): token, in-memory data and the three photo caches on every sign-out.
    expect(stated).toContain('removes the session token');
    expect(stated).toContain('camera, photo picker and image editor');
    // Built (stages 2d-2 and 2d-3): workout removal after confirmation only, the warning, and
    // the local-only removal, which is said not to delete the account.
    expect(stated).toContain("deletes this account's workouts saved on the phone");
    expect(stated).toContain('not yet uploaded');
    expect(stated).toContain("only once FITO's server confirms the deletion");
    expect(stated).toContain('does not delete your account');
    // When the app asks: at launch and on return to the foreground, throttled (reconcileIfDue).
    expect(stated).toContain(
      'when the app opens and when the app returns to the foreground, at most once every five minutes',
    );
    expect(stated).not.toContain('keeps checking');
    expect(stated).toContain('Signing in to FITO again does not cancel the request');
    expect(stated).toContain('choose Keep my account');
    // Nothing in this section is left to confirm (the document header's effective date aside).
    const gaps = text.match(new RegExp(PLACEHOLDER_PATTERN.source, 'g')) ?? [];
    expect(gaps.filter((gap) => !gap.includes('effective date'))).toEqual([]);
  });

  it('marks every claim that depends on production HTTPS for confirmation', () => {
    let checked = 0;
    for (const doc of docs) {
      for (const line of documentText(doc)) {
        if (/encrypted connection|use HTTPS/.test(line)) {
          expect(line, `${doc.id}: ${line}`).toContain(BUSINESS.productionHttps);
          checked += 1;
        }
      }
    }
    // Privacy Policy (2), food scan and body scan consents.
    expect(checked).toBe(4);
  });
});

describe('placeholders', () => {
  it('splits text into plain and placeholder parts', () => {
    const text = `Write to ${placeholder('email')} today.`;
    expect(splitPlaceholders(text)).toEqual([
      { text: 'Write to ', placeholder: false },
      { text: '[[TO BE PROVIDED: email]]', placeholder: true },
      { text: ' today.', placeholder: false },
    ]);
    expect(splitPlaceholders('No gaps.')).toEqual([{ text: 'No gaps.', placeholder: false }]);
  });

  it('recognises document ids', () => {
    expect(isLegalDocumentId('terms')).toBe(true);
    expect(isLegalDocumentId('../secrets')).toBe(false);
    expect(isLegalDocumentId(undefined)).toBe(false);
  });
});
