/**
 * Terms & Conditions. DRAFT: requires review by a qualified Indian legal professional before
 * launch. The version is the one recorded when a user accepts at sign-up (TERMS_VERSION).
 */
import { TERMS_VERSION } from '../schemas/auth';
import { BUSINESS } from './business';
import { placeholder, type LegalDocument } from './types';

export const TERMS: LegalDocument = {
  id: 'terms',
  title: 'Terms & Conditions',
  summary:
    'The agreement between you and FITO for using the app: what FITO does and does not do, your responsibilities, and how either of us can end it.',
  version: TERMS_VERSION,
  effectiveDate: BUSINESS.effectiveDate,
  sections: [
    {
      heading: 'About these terms',
      blocks: [
        {
          kind: 'paragraph',
          text: `These terms are an agreement between you and ${BUSINESS.legalName} (${BUSINESS.entityDetails}), ${BUSINESS.registeredAddress} ("FITO", "we", "us"). By creating an account you accept these terms and confirm you have read the Privacy Policy.`,
        },
      ],
    },
    {
      heading: 'Who can use FITO',
      blocks: [
        {
          kind: 'list',
          items: [
            `${BUSINESS.minimumAge}.`,
            'You must be able to enter a binding contract under Indian law.',
            'You may have one account, for your own personal use. Give accurate information and keep your password to yourself; you are responsible for activity on your account.',
          ],
        },
      ],
    },
    {
      heading: 'What FITO provides',
      blocks: [
        {
          kind: 'paragraph',
          text: 'FITO helps you plan and log training and nutrition and track your progress. It calculates calorie and macro targets from your answers using standard formulas, and offers optional AI features that estimate food from a photo and describe visible changes in body photos.',
        },
        {
          kind: 'list',
          items: [
            `Price: ${placeholder('whether FITO is free, and the price of any paid plan, including taxes')}.`,
            `Payment and billing: ${placeholder('how and when payment is taken, renewal terms, and the payment provider')}.`,
            `Cancellation: ${placeholder('how to cancel a paid plan and when the cancellation takes effect')}.`,
            `Refunds: ${placeholder('refund policy, consistent with the Consumer Protection Act, 2019 and the Consumer Protection (E-Commerce) Rules, 2020')}.`,
          ],
        },
        {
          kind: 'paragraph',
          text: 'We may change, add or remove features. We will tell you in the app before a change that significantly reduces what FITO does for you.',
        },
      ],
    },
    {
      heading: 'Health and safety',
      blocks: [
        {
          kind: 'callout',
          text: 'FITO is not a medical device and does not provide medical advice, diagnosis or treatment.',
        },
        {
          kind: 'list',
          items: [
            'Targets, plans and AI results are general information and estimates. They can be wrong.',
            'Talk to a doctor or qualified professional before starting a new diet or exercise programme, especially if you are pregnant, have a medical condition or injury, take medication, or have a history of disordered eating.',
            'Stop exercising and seek help if you feel pain, dizziness or shortness of breath.',
            'AI body scan observations are not measurements. Photos cannot measure body fat, muscle mass or health.',
          ],
        },
      ],
    },
    {
      heading: 'AI features',
      blocks: [
        {
          kind: 'list',
          items: [
            'AI food and body scans are optional and need your separate consent, which you can withdraw at any time in Profile → Privacy.',
            'Photos are processed by Google Gemini on our behalf, as described in the Privacy Policy and the consent documents.',
            'Check every estimate. You can change food names and quantities before anything is saved.',
            'Only scan your own body, and only scan photos you have the right to use.',
            'AI features have daily limits and may be unavailable at times.',
          ],
        },
      ],
    },
    {
      heading: 'Your content',
      blocks: [
        {
          kind: 'paragraph',
          text: 'What you log and upload remains yours. You allow us to store and process it only to provide FITO to you, as the Privacy Policy describes. We do not sell it or use it for advertising.',
        },
      ],
    },
    {
      heading: 'Acceptable use',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Do not:',
        },
        {
          kind: 'list',
          items: [
            'upload photos of other people without their consent, or any unlawful, sexual or abusive content;',
            "try to access another person's account or data, or bypass FITO's security, rate limits or consents;",
            'copy, reverse engineer or resell the app, except as Indian law allows;',
            'use automated tools to send requests to FITO, or overload it.',
          ],
        },
      ],
    },
    {
      heading: 'Ending the agreement',
      blocks: [
        {
          kind: 'list',
          items: [
            'You can stop using FITO and delete your account at any time. Deletion is permanent; see the Account Deletion and Data Retention Policy.',
            'We may suspend or close an account that seriously or repeatedly breaks these terms, or where the law requires it. Unless the law or a security risk prevents it, we will tell you why and give you a chance to respond.',
          ],
        },
      ],
    },
    {
      heading: 'Our responsibility to you',
      blocks: [
        {
          kind: 'paragraph',
          text: `${placeholder('warranty and limitation of liability wording, to be settled by legal counsel. Points raised in the draft: FITO provided with reasonable care and skill; no promise that it is uninterrupted, error-free or achieves any result; exclusion of indirect or consequential loss, and of injury from following general fitness or nutrition information without professional advice, only as far as Indian law allows; any cap on liability')}.`,
        },
        {
          kind: 'paragraph',
          text: 'Nothing in these terms limits rights you have as a consumer under the Consumer Protection Act, 2019, or liability that cannot be limited by law.',
        },
      ],
    },
    {
      heading: 'Complaints',
      blocks: [
        {
          kind: 'paragraph',
          text: `Contact ${BUSINESS.supportEmail} for help. Complaints, including about personal data, go to our Grievance Officer: ${BUSINESS.privacyContactName}, ${BUSINESS.privacyContactEmail}, ${BUSINESS.privacyContactPhone}. We acknowledge complaints promptly and aim to resolve them within one month. You may also approach the consumer commissions under the Consumer Protection Act, 2019, or the Data Protection Board of India for personal data matters.`,
        },
      ],
    },
    {
      heading: 'Law and changes',
      blocks: [
        {
          kind: 'list',
          items: [
            `These terms are governed by the laws of India. Subject to your rights as a consumer, the courts at ${BUSINESS.jurisdictionCity} have jurisdiction.`,
            'We may update these terms. We will show the new version in the app before it takes effect; if you do not agree, you can delete your account.',
          ],
        },
      ],
    },
  ],
};
