/**
 * Business details the legal documents need. None of these are known yet, so each one is a
 * placeholder: fill them in here once and every document updates. Do not guess values.
 */
import { placeholder } from './types';

export const BUSINESS = {
  /** The legal entity that operates FITO (the Data Fiduciary under the DPDP Act, 2023). */
  legalName: placeholder('legal name of the company or person operating FITO'),
  entityDetails: placeholder(
    'type of entity and registration details (e.g. CIN for a company, LLPIN for an LLP)',
  ),
  registeredAddress: placeholder('registered postal address in India'),
  supportEmail: placeholder('support email address'),
  /** DPDP Act s.8(9) and Rules: contact of a person who can answer questions about personal data. */
  privacyContactName: placeholder('name or designation of the privacy contact / Grievance Officer'),
  privacyContactEmail: placeholder('privacy and grievance email address'),
  privacyContactPhone: placeholder('grievance contact phone number (optional)'),
  /** Public web page for deletion requests without the app (Google Play requirement). */
  deletionWebUrl: placeholder('public web address of the account deletion page'),
  websiteUrl: placeholder('public website address where these documents are published'),
  /** Where the API runs and where the database is hosted. */
  apiHosting: placeholder('API hosting provider and region'),
  databaseRegion: placeholder('MongoDB Atlas cloud provider and region'),
  emailProvider: placeholder('email delivery (SMTP) provider'),
  serverLogRetention: placeholder('how long the hosting provider keeps server logs'),
  backupRetention: placeholder('database backup retention period configured in MongoDB Atlas'),
  /** Courts named in the terms. */
  jurisdictionCity: placeholder('city whose courts have jurisdiction'),
  effectiveDate: placeholder('effective date of this version'),
  /**
   * FITO currently accepts users aged 16 and over (MIN_USER_AGE). The DPDP Act treats anyone
   * under 18 as a child, and the Gemini API terms do not allow apps directed at or likely to be
   * accessed by people under 18. A decision is needed before launch.
   */
  minimumAge: placeholder(
    'minimum age decision: the app currently accepts 16+, but Indian law and the Gemini API terms point to 18+',
  ),
  /** Whether the Gemini API project is on the paid tier (required: ARCHITECTURE.md §5). */
  geminiTier: placeholder(
    'confirmation that the Gemini API is used on the paid tier, where Google does not use content to improve its products',
  ),
  /**
   * next.config.ts sends an HSTS header, but TLS and the HTTP-to-HTTPS redirect depend on the
   * hosting, which is not chosen yet, and the app accepts any EXPO_PUBLIC_API_URL.
   */
  productionHttps: placeholder(
    'confirm the production API is served only over HTTPS (TLS at the host, HTTP redirected or refused, HSTS header received) and that release builds use an https:// API address',
  ),
} as const;

/** Appended to every statement that relies on HTTPS in production. */
export const HTTPS_TO_CONFIRM = BUSINESS.productionHttps;
