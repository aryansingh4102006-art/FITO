/**
 * Launch screen copy. The messages rotate only while the app is genuinely starting up (the
 * launch screen is shown only while the saved session is being restored), and the slow-network
 * message tells the truth when that takes longer than usual.
 */
export const LAUNCH_TAGLINE = ['TRAIN SMART.', 'TRANSFORM BETTER.'] as const;

export const LAUNCH_MESSAGES = [
  'Preparing your experience',
  'Setting up your fitness dashboard',
  'Getting you ready to train',
] as const;

export const SLOW_LAUNCH_MESSAGE = 'Still connecting to FITO…';

/** How long each message stays up. */
export const MESSAGE_INTERVAL_MS = 2200;

/**
 * After this long the copy switches to the slow-network message. Restoring a session gives up
 * after the API client's 10 s timeout and moves to the "cannot reach FITO" screen, so this only
 * ever covers the last few seconds of a slow start.
 */
export const SLOW_AFTER_MS = 6000;

/** The message to show `elapsedMs` after the launch screen appeared. */
export function launchMessageAt(elapsedMs: number): string {
  if (elapsedMs >= SLOW_AFTER_MS) return SLOW_LAUNCH_MESSAGE;
  const index = Math.floor(Math.max(0, elapsedMs) / MESSAGE_INTERVAL_MS) % LAUNCH_MESSAGES.length;
  return LAUNCH_MESSAGES[index] ?? LAUNCH_MESSAGES[0];
}
