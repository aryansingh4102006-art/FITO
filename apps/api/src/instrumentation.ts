/**
 * Runs once when a Next.js server instance starts, before it handles requests.
 * Node-only start-up checks live in instrumentation-node.ts (environment validation, which
 * stops a misconfigured server). They are imported conditionally, as the Next.js docs advise,
 * so no Node.js API ends up in an Edge bundle.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node');
  }
}
