/**
 * Account Deletion and Data Retention Policy. DRAFT: requires review by a qualified Indian legal
 * professional before launch. Describes the deletion built in POST /api/v1/me/delete
 * (modules/account), the deletion receipt (modules/account/receipts.ts) and the retention periods
 * set in db/indexes.ts.
 */
import { BUSINESS } from './business';
import { placeholder, type LegalDocument } from './types';

export const ACCOUNT_DELETION_POLICY_VERSION = '2026-12';

export const ACCOUNT_DELETION_POLICY: LegalDocument = {
  id: 'account-deletion',
  title: 'Account Deletion and Data Retention',
  summary:
    'How to delete your FITO account, exactly what is deleted and when, and the little that is kept for a limited time.',
  version: ACCOUNT_DELETION_POLICY_VERSION,
  effectiveDate: BUSINESS.effectiveDate,
  sections: [
    {
      heading: 'How to delete your account',
      blocks: [
        {
          kind: 'list',
          items: [
            `In the app: Profile → Delete account. ${placeholder('in-app Delete account screen: being built in Phase 2.1 stage 2d; confirm before publishing')}.`,
            `Without the app: ${BUSINESS.deletionWebUrl}, or email ${BUSINESS.privacyContactEmail} from the address registered with your account.`,
          ],
        },
        {
          kind: 'paragraph',
          text: 'To protect you, deleting from the app asks for your password again and for you to type DELETE. A request made without the app is acted on only after we confirm it comes from the account holder.',
        },
      ],
    },
    {
      heading: 'What happens when you delete',
      blocks: [
        {
          kind: 'list',
          items: [
            'Deletion is immediate and permanent. There is no grace period, and a deleted account cannot be restored.',
            'All your sessions end at once on every device.',
            'Everything linked to your account is deleted from our database: your profile and consents, food diary, custom foods and favourites, food scans, nutrition targets, workouts, plans and personal records, body measurements and goals, progress photos, body scan results, AI request records, sign-in sessions and one-time codes. Then the account itself is deleted. The only exception is the deletion receipt described below.',
            'FITO checks that nothing remains before confirming. The app shows success only after that check.',
            'If deletion cannot finish (for example a temporary database problem), the account is locked so it can no longer be used, and deletion finishes automatically the next time someone signs in to it with the correct password or registers with its email address, or when we run our clean-up.',
            'Your email address can then be used to create a new, empty account.',
          ],
        },
      ],
    },
    {
      heading: 'On your phone',
      blocks: [
        {
          kind: 'paragraph',
          text: `After a confirmed deletion, the app signs out. As on every sign-out, this removes the session token from the phone's secure storage, clears your account's data held in the app's memory, and deletes photos left in the app's private cache by the camera, photo picker and image editor. ${placeholder("removing this account's saved and queued workouts from the phone once the deletion is confirmed (also when the confirmation arrives later, checked with the deletion receipt the app keeps in the phone's secure storage until then), and warning first that workouts not yet uploaded will be lost: logic built in Phase 2.1 stage 2d-2, Delete account screen in stage 2d-3; confirm before publishing")}.`,
        },
      ],
    },
    {
      heading: 'What is kept, and for how long',
      blocks: [
        {
          kind: 'list',
          items: [
            'Abuse-prevention counters: up to 24 hours. They contain only one-way hashes, not your email or IP address.',
            'Deletion receipt: 30 days from the deletion request, then removed automatically. When you delete from the app, the app sends a random code with the request, so it can later check that the deletion finished (even if the connection dropped) and then remove its own copy of your workouts. We keep only your account ID and a one-way hash of that code: no email, profile or health data. The code cannot be used to sign in or to see any data, and checking it tells only whether that deletion is finished, still in progress, or unknown.',
            `Server logs: ${BUSINESS.serverLogRetention}. They contain your account ID and request outcomes, never passwords, tokens, contact details or health values.`,
            `Database backups: ${BUSINESS.backupRetention}. Backups expire on their own and are not used to restore deleted accounts.`,
            'Google (Gemini API) may keep AI requests for a limited period under its own terms to detect abuse and for legal reasons. FITO asks Google not to store requests.',
            `Emails we sent (verification and password-reset codes) stay in your mailbox, and may be logged by our email provider (${BUSINESS.emailProvider}).`,
            'Information we are required by law to keep, for as long as the law requires. FITO currently keeps none beyond the above.',
          ],
        },
      ],
    },
    {
      heading: 'Retention while your account is active',
      blocks: [
        {
          kind: 'list',
          items: [
            'What you log and your progress photos: until you delete them or your account.',
            'Unconfirmed food scan drafts and unsaved body scan results: 24 hours.',
            'Food scan and body scan photos: never stored by FITO.',
            'Sign-in sessions: 30 days from last use, or until you sign out.',
            'One-time codes: 15 minutes, or until used.',
            'AI request records: 180 days.',
            'Withdrawing progress photo storage deletes every stored photo immediately. Withdrawing AI body photo analysis deletes unsaved body scan results immediately.',
          ],
        },
      ],
    },
    {
      heading: 'Questions',
      blocks: [
        {
          kind: 'paragraph',
          text: `Contact ${BUSINESS.privacyContactName} at ${BUSINESS.privacyContactEmail}. We respond within the period the DPDP Rules require (at most 90 days). You can also complain to the Data Protection Board of India.`,
        },
      ],
    },
  ],
};
