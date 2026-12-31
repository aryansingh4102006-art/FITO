/**
 * The full text behind the three optional consents. DRAFT: requires review by a qualified Indian
 * legal professional before launch.
 *
 * Each version equals the policy version the server records when the consent is granted, so a
 * record always points at the text the user could read. Changing the meaning of a text needs a
 * new version (and a new consent), never a silent edit.
 */
import { AI_BODY_PHOTOS_POLICY_VERSION } from '../schemas/body-scan';
import { AI_FOOD_PHOTOS_POLICY_VERSION } from '../schemas/food';
import { STORE_BODY_PHOTOS_POLICY_VERSION } from '../schemas/progress';
import { BUSINESS, HTTPS_TO_CONFIRM } from './business';
import type { LegalDocument, LegalSection } from './types';

const withdrawal = (effect: string): LegalSection => ({
  heading: 'Withdrawing consent',
  blocks: [
    {
      kind: 'paragraph',
      text: `This consent is optional and separate from FITO's other consents. You can withdraw it at any time in Profile → Privacy, as easily as you gave it. ${effect} Withdrawing does not affect processing that happened before. Saying no or withdrawing never affects the rest of FITO.`,
    },
  ],
});

const contact: LegalSection = {
  heading: 'Questions and complaints',
  blocks: [
    {
      kind: 'paragraph',
      text: `Contact our privacy contact at ${BUSINESS.privacyContactEmail}. You can also complain to the Data Protection Board of India. The Privacy Policy describes all your rights.`,
    },
  ],
};

export const AI_FOOD_SCAN_CONSENT: LegalDocument = {
  id: 'ai-food-scan-consent',
  title: 'AI Food Scan Consent',
  summary:
    'What happens to a meal photo when you use the AI food scanner, and what you are agreeing to.',
  version: AI_FOOD_PHOTOS_POLICY_VERSION,
  effectiveDate: BUSINESS.effectiveDate,
  sections: [
    {
      heading: 'What you agree to',
      blocks: [
        {
          kind: 'paragraph',
          text: 'By allowing AI food photo analysis, you agree that FITO may send meal photos you take or choose in the food scanner to its AI provider, Google Gemini, to identify the foods and estimate portions and nutrients.',
        },
      ],
    },
    {
      heading: 'How a photo is processed',
      blocks: [
        {
          kind: 'list',
          items: [
            'You take a photo or choose one from your gallery. Nothing is sent until you choose to analyse it.',
            'The app shrinks the photo and re-encodes it as JPEG, which removes GPS location and other metadata.',
            `It is sent over an encrypted connection to FITO's server, checked, and passed to Google Gemini for that one request, without your name or email. ${HTTPS_TO_CONFIRM}.`,
            'Gemini returns the foods it sees with estimated grams and nutrients per 100 g. FITO checks the numbers are consistent before showing them.',
          ],
        },
      ],
    },
    {
      heading: 'What is stored and what is not',
      blocks: [
        {
          kind: 'list',
          items: [
            'The photo is not stored by FITO: not on our server, not in our database and not in our logs.',
            'FITO asks Google not to store the request. Under its paid-service terms Google may keep requests for a limited period to detect abuse and for legal reasons, and does not use them to improve its products.',
            'The estimate is stored as a draft for 24 hours. It is added to your food diary only if you review and confirm it, and you can change names and quantities first.',
            'A record that a scan happened (time, model, outcome; no photo or food details) is kept for 180 days.',
            "A copy of the photo can briefly remain in the app's private cache on your phone. FITO deletes it when you sign out.",
          ],
        },
      ],
    },
    {
      heading: 'Accuracy',
      blocks: [
        {
          kind: 'callout',
          text: 'AI estimates are not exact and are not medical or dietary advice. Portions, oil and hidden ingredients are hard to see in a photo. Check and correct every estimate.',
        },
      ],
    },
    withdrawal('The scanner stops sending photos at once and asks again before your next scan.'),
    contact,
  ],
};

export const AI_BODY_SCAN_CONSENT: LegalDocument = {
  id: 'ai-body-scan-consent',
  title: 'AI Body Scan Consent',
  summary:
    'What happens to body photos when you use the AI body scan, and what you are agreeing to.',
  version: AI_BODY_PHOTOS_POLICY_VERSION,
  effectiveDate: BUSINESS.effectiveDate,
  sections: [
    {
      heading: 'What you agree to',
      blocks: [
        {
          kind: 'paragraph',
          text: 'By allowing AI body photo analysis, you agree that FITO may send the front, side and back photos you take in the body scanner to its AI provider, Google Gemini, to describe visible features such as muscle development, posture where it can be seen, and areas to watch over time.',
        },
        {
          kind: 'paragraph',
          text: 'Body photos are sensitive. This consent covers AI analysis only. Keeping photos is a separate choice that needs the progress photo storage consent.',
        },
      ],
    },
    {
      heading: 'How photos are processed',
      blocks: [
        {
          kind: 'list',
          items: [
            'You take up to three photos. The capture guide frames from the neck down, so your face is not needed.',
            'The app re-encodes each photo as JPEG, which removes GPS location and other metadata.',
            `The photos go over an encrypted connection to FITO's server and to Google Gemini for that one analysis, without your name or email. ${HTTPS_TO_CONFIRM}.`,
            'Gemini returns written observations with confidence levels and limitations. Any body-fat figure is a wide visual range, never a measurement.',
          ],
        },
      ],
    },
    {
      heading: 'What is stored and what is not',
      blocks: [
        {
          kind: 'list',
          items: [
            'The photos are not stored by this analysis: not on our server, not in our database and not in our logs.',
            'FITO asks Google not to store the request. Under its paid-service terms Google may keep requests for a limited period to detect abuse and for legal reasons, and does not use them to improve its products.',
            'The written result is kept as an unsaved draft for 24 hours. If you save it, it stays in your body scan history until you delete it.',
            'You may choose, for a scan, to also keep its photos in your private progress-photo timeline. That needs the separate progress photo storage consent, and those photos are stored encrypted.',
            'A record that a scan happened (time, model, outcome; no photos or observations) is kept for 180 days.',
            "Photos can briefly remain in the app's private cache on your phone. FITO deletes them when you sign out.",
          ],
        },
      ],
    },
    {
      heading: 'Limits of the analysis',
      blocks: [
        {
          kind: 'callout',
          text: 'Observations from ordinary photos are not measurements and not medical advice. Lighting, pose, clothing and camera angle change how a body looks. Only methods such as DEXA can measure body composition. Talk to a doctor about health concerns.',
        },
        {
          kind: 'paragraph',
          text: 'Only scan your own body. The body scan is for adults only.',
        },
      ],
    },
    withdrawal(
      'New body scans stop at once and unsaved results are deleted. Saved results stay until you delete them.',
    ),
    contact,
  ],
};

export const PROGRESS_PHOTO_CONSENT: LegalDocument = {
  id: 'progress-photo-consent',
  title: 'Progress Photo Storage Consent',
  summary:
    'How FITO keeps the progress photos you choose to store, who can see them, and how to delete them.',
  version: STORE_BODY_PHOTOS_POLICY_VERSION,
  effectiveDate: BUSINESS.effectiveDate,
  sections: [
    {
      heading: 'What you agree to',
      blocks: [
        {
          kind: 'paragraph',
          text: "By allowing progress photo storage, you agree that FITO may store the progress photos you add, and the body scan photos you choose to keep, in your private timeline on FITO's server.",
        },
        {
          kind: 'paragraph',
          text: 'Storing photos does not send them to AI. AI analysis is a separate consent.',
        },
      ],
    },
    {
      heading: 'How photos are stored',
      blocks: [
        {
          kind: 'list',
          items: [
            'The app re-encodes each photo as JPEG (a full image and a small thumbnail), which removes GPS location and other metadata. The server checks it is a real image and removes metadata again.',
            "Each photo is encrypted with AES-256-GCM using a key held only on FITO's server. The encryption is bound to your account, so the photo cannot be opened from another account.",
            "There are no public links. Photos are sent only to your signed-in app, which keeps them in memory and never saves them to your phone's storage.",
            `Photos are stored in FITO's database (MongoDB Atlas, ${BUSINESS.databaseRegion}).`,
            'You can store up to 500 photos.',
          ],
        },
      ],
    },
    {
      heading: 'Who can see them',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Only you, in the app. FITO does not share, sell or analyse your stored photos, and does not use them for advertising or to train AI.',
        },
      ],
    },
    {
      heading: 'How long they are kept',
      blocks: [
        {
          kind: 'list',
          items: [
            'Until you delete a photo, withdraw this consent, or delete your account.',
            `Deleted photos can remain in database backups, still encrypted, until those backups expire (${BUSINESS.backupRetention}).`,
          ],
        },
      ],
    },
    withdrawal(
      'Withdrawing permanently deletes every stored progress photo at once, and FITO stops keeping new ones. This cannot be undone.',
    ),
    contact,
  ],
};
