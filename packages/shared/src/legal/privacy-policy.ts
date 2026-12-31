/**
 * Privacy Policy. DRAFT: requires review by a qualified Indian legal professional before launch.
 * Written from FITO's actual implementation (ARCHITECTURE.md §5–§8, DATABASE_SCHEMA.md).
 */
import { BUSINESS, HTTPS_TO_CONFIRM } from './business';
import { placeholder, type LegalDocument } from './types';

export const PRIVACY_POLICY_VERSION = '2026-12';

export const PRIVACY_POLICY: LegalDocument = {
  id: 'privacy-policy',
  title: 'Privacy Policy',
  summary:
    'What personal data FITO collects, why, how it is protected, who processes it for us, how long it is kept, and how you can see, correct or delete it.',
  version: PRIVACY_POLICY_VERSION,
  effectiveDate: BUSINESS.effectiveDate,
  sections: [
    {
      heading: 'Who we are',
      blocks: [
        {
          kind: 'paragraph',
          text: `FITO is a fitness, nutrition and progress-tracking app operated by ${BUSINESS.legalName} (${BUSINESS.entityDetails}), ${BUSINESS.registeredAddress} ("FITO", "we", "us"). For the purposes of the Digital Personal Data Protection Act, 2023 (the "DPDP Act"), we are the Data Fiduciary for the personal data described here.`,
        },
        {
          kind: 'paragraph',
          text: `Questions about your personal data, requests to exercise your rights and complaints go to our privacy contact: ${BUSINESS.privacyContactName}, ${BUSINESS.privacyContactEmail}, ${BUSINESS.privacyContactPhone}.`,
        },
        {
          kind: 'callout',
          text: 'FITO is not a medical device and does not give medical advice. Talk to a doctor before changing your diet or training if you have a health condition.',
        },
      ],
    },
    {
      heading: 'What we collect',
      blocks: [
        { kind: 'paragraph', text: 'Account and sign-in:' },
        {
          kind: 'list',
          items: [
            'Your email address, and whether you have verified it.',
            'Your password, stored only as an Argon2id hash. We never store or see the password itself.',
            'When you accepted these documents, and which version.',
            'Sign-in sessions: a hashed session token, its expiry, and the platform and app version of your phone (for example "android" and "0.1.0"). We do not record your phone model, advertising ID or IP address with your account.',
            'One-time 6-digit codes for verifying your email or resetting your password, stored only as a keyed hash and deleted after use or after 15 minutes.',
          ],
        },
        {
          kind: 'paragraph',
          text: 'Health and fitness information you give us (only after you agree to its use in onboarding):',
        },
        {
          kind: 'list',
          items: [
            'Profile: display name, age, sex (optional: "prefer not to say" is available), height, weight and time zone.',
            'Fitness: goal, experience, activity level, training days and session length, available equipment, injury areas and an optional note about limitations.',
            'Diet: dietary preference, allergies and meals per day.',
            'Preferences: units and week start.',
            'What you log: food diary entries, custom foods and favourites, nutrition targets, workouts, sets and personal records, body measurements and goals.',
          ],
        },
        { kind: 'paragraph', text: 'Optional features, each with its own consent:' },
        {
          kind: 'list',
          items: [
            'AI food scan: the meal photo you take or choose (analysed, not stored) and the estimated foods and nutrients (stored as a draft, then in your diary if you confirm).',
            'AI body scan: one to three body photos (analysed, not stored) and the written observations (stored if you save them).',
            'Progress photos: photos you choose to keep in your private timeline, stored encrypted, with their pose and date.',
          ],
        },
        { kind: 'paragraph', text: 'Technical records:' },
        {
          kind: 'list',
          items: [
            'AI request records: which feature was used, the model, timing, token counts and the outcome. They contain no photos, food names, nutrient values or other health values, and are deleted after 180 days.',
            'Abuse-prevention counters for sign-in and AI features. They hold only a one-way hash of the account or network address, never the email or IP address itself, and expire within 24 hours.',
            `Server logs with request identifiers, your account ID and outcomes. Passwords, tokens, contact details and health values are excluded and redacted. Log retention: ${BUSINESS.serverLogRetention}.`,
          ],
        },
        {
          kind: 'paragraph',
          text: 'We do not collect your location, contacts, call logs, microphone audio or advertising identifiers. FITO contains no advertising, no third-party analytics SDK and no crash-reporting service. GPS and other metadata are removed from photos before they leave your phone (and again on our server for progress photos).',
        },
      ],
    },
    {
      heading: 'Why we use it',
      blocks: [
        {
          kind: 'list',
          items: [
            'To create and secure your account, sign you in and keep you signed in.',
            'To calculate your calorie and macro targets and personalise training and nutrition with your profile, fitness and diet answers.',
            'To store what you log and show your history, trends and achievements.',
            'To run the AI features you switch on (food scan, body scan).',
            'To send account emails: verification and password-reset codes. We do not send marketing email.',
            'To prevent abuse (rate limits) and to diagnose errors without seeing your health data.',
            'To meet our legal obligations.',
          ],
        },
        {
          kind: 'paragraph',
          text: 'We rely on your consent for every use above except where the DPDP Act allows processing for a legitimate use or a legal obligation. We never sell your personal data, and we never use your health data for advertising.',
        },
      ],
    },
    {
      heading: 'Your consents',
      blocks: [
        {
          kind: 'paragraph',
          text: 'FITO asks for each consent separately, with a plain explanation, at the moment it is first needed. Each one is recorded with the date and the version of the text you agreed to.',
        },
        {
          kind: 'list',
          items: [
            'Health data (asked in onboarding): needed to personalise FITO. Without it the app cannot build your plan. To withdraw it, delete your account.',
            'AI food photo analysis (asked in the food scanner).',
            'AI body photo analysis (asked in the body scanner).',
            'Progress photo storage (asked in Progress → Photos).',
          ],
        },
        {
          kind: 'paragraph',
          text: 'The three optional consents are independent: changing one never changes the others. You can withdraw any of them at any time in Profile → Privacy, as easily as you gave it. Withdrawing stops the feature immediately. Withdrawing progress photo storage permanently deletes every stored photo; withdrawing AI body photo analysis deletes unsaved body scan results. Withdrawal does not affect processing that happened before it.',
        },
      ],
    },
    {
      heading: 'Food and body scan photos',
      blocks: [
        {
          kind: 'list',
          items: [
            'Before sending, the app shrinks each photo and re-encodes it as JPEG, which removes GPS location and other metadata.',
            `The photo goes over an encrypted connection to FITO's server, which checks it and sends it to Google Gemini for that one request. ${HTTPS_TO_CONFIRM}.`,
            'FITO does not store food scan or body scan photos: not on our server, not in our database and not in our logs. Only the written result is kept.',
            'Body scan photos are kept only if you choose, for that scan, to add them to your progress photos, which requires the separate progress photo storage consent.',
            "Photos taken in the app can briefly sit in the app's private cache on your phone. FITO deletes these cached photos whenever you sign out, your session ends or your account is deleted.",
          ],
        },
      ],
    },
    {
      heading: 'AI processing with Google Gemini',
      blocks: [
        {
          kind: 'paragraph',
          text: "The AI food and body scans use the Gemini API, provided by Google, as our processor. Only FITO's server talks to Gemini; the app has no AI key. Each request carries the photo and FITO's instructions, never your name or email.",
        },
        {
          kind: 'list',
          items: [
            'FITO asks Google not to store each request (the API\'s "store: false" setting).',
            `Under Google's Gemini API terms for paid services, Google does not use the content to improve its products, but may keep prompts and responses for a limited period to detect abuse and for legal reasons. ${BUSINESS.geminiTier}.`,
            'Google may process requests outside India.',
            'AI results are estimates. Portions, nutrients and body observations can be wrong; you review and can change every food estimate before it is saved.',
          ],
        },
      ],
    },
    {
      heading: 'Who else processes your data',
      blocks: [
        {
          kind: 'paragraph',
          text: 'We use the following service providers. They process data only on our instructions, to run FITO:',
        },
        {
          kind: 'list',
          items: [
            'Google (Gemini API): AI analysis of food and body photos, only when you have turned the feature on.',
            `MongoDB Atlas: database hosting (${BUSINESS.databaseRegion}).`,
            `API hosting: ${BUSINESS.apiHosting}.`,
            `Email delivery: ${BUSINESS.emailProvider}, for verification and password-reset emails only.`,
            "Google Play: app distribution. Google's own privacy policy applies to your Play account.",
          ],
        },
        {
          kind: 'paragraph',
          text: 'We do not share your personal data with anyone else, except where Indian law requires it (for example, a lawful order from a court or government authority).',
        },
      ],
    },
    {
      heading: 'Data stored outside India',
      blocks: [
        {
          kind: 'paragraph',
          text: `Some providers may process data outside India (see above; database: ${BUSINESS.databaseRegion}). We transfer personal data outside India only as permitted under the DPDP Act and any restrictions notified by the Government of India.`,
        },
      ],
    },
    {
      heading: 'How we protect your data',
      blocks: [
        {
          kind: 'list',
          items: [
            `Connections between the app and our server use HTTPS. ${HTTPS_TO_CONFIRM}.`,
            'Passwords are hashed with Argon2id. Session tokens and one-time codes are stored only as hashes.',
            'Sign-in uses short-lived access tokens (15 minutes). Sessions end at once on sign-out, password reset or account deletion.',
            "Progress photos are encrypted with AES-256-GCM using a key held only on our server, and each photo is bound to its owner's account so it cannot be opened from another account.",
            "Every request is checked against the signed-in account, so one user cannot read or change another user's data.",
            'Sign-in and AI features are rate limited. Logs exclude passwords, tokens, contact details and health values.',
            "On your phone, the session token is kept in the operating system's secure storage.",
            `The database provider encrypts stored data at rest. ${placeholder('confirm encryption at rest is enabled for the production database cluster and its backups')}.`,
          ],
        },
        {
          kind: 'paragraph',
          text: 'No system is completely secure. FITO does not currently hold any security certification (such as ISO/IEC 27001). If a personal data breach affects you, we will tell you and the Data Protection Board of India as the DPDP Act and its Rules require, including what happened, its likely impact, what we are doing about it and how to contact us.',
        },
      ],
    },
    {
      heading: 'How long we keep it',
      blocks: [
        {
          kind: 'list',
          items: [
            'Account, profile and everything you log: until you delete it or delete your account.',
            'Progress photos: until you delete them, withdraw the storage consent or delete your account.',
            'Unconfirmed food scan drafts: 24 hours. Unsaved body scan results: 24 hours.',
            'Sign-in sessions: 30 days from last use, or until you sign out.',
            'One-time codes: 15 minutes, or until used.',
            'AI request records: 180 days.',
            'Abuse-prevention counters: at most 24 hours.',
            'Deletion receipt (your account ID and a one-way hash of a random code the app sends when you delete your account, so it can check that the deletion finished): 30 days from the deletion request.',
            `Server logs: ${BUSINESS.serverLogRetention}.`,
            `Database backups: ${BUSINESS.backupRetention}. Deleted data can remain in backups until they expire; backups are not used to restore deleted accounts.`,
          ],
        },
        {
          kind: 'paragraph',
          text: 'The Account Deletion and Data Retention Policy explains deletion in detail.',
        },
      ],
    },
    {
      heading: 'Your rights',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Under the DPDP Act you can:',
        },
        {
          kind: 'list',
          items: [
            'See a summary of your personal data and how it is used. Most of it is visible in the app; contact us for a full summary.',
            'Correct or update it: change your onboarding answers in Profile → Update my answers, and edit your goals, measurements, food entries and workouts in the app.',
            'Erase it: delete food entries, workouts, measurements, custom foods, favourites, plans, progress photos and body scan results in the app, withdraw consents in Profile → Privacy, or delete your account.',
            'Withdraw consent at any time.',
            'Nominate another person to exercise your rights if you die or become unable to: contact us.',
            'Raise a grievance with our privacy contact. We respond within the period the DPDP Rules require (at most 90 days).',
            'Complain to the Data Protection Board of India if you are not satisfied with our response.',
          ],
        },
        {
          kind: 'paragraph',
          text: `Contact for all requests: ${BUSINESS.privacyContactEmail}. We may ask you to confirm the request from your signed-in account or registered email so that no one else can act on your data.`,
        },
      ],
    },
    {
      heading: 'Children',
      blocks: [
        {
          kind: 'paragraph',
          text: `FITO is not intended for children. ${BUSINESS.minimumAge}. We do not knowingly process the personal data of children, and we do not track, monitor the behaviour of, or target advertising at anyone.`,
        },
      ],
    },
    {
      heading: 'Changes to this policy',
      blocks: [
        {
          kind: 'paragraph',
          text: 'We will show the updated policy in the app before it takes effect. If a change affects something you consented to, we will ask for your consent again.',
        },
      ],
    },
  ],
};
