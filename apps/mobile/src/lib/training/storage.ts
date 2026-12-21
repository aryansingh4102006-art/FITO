/**
 * Small JSON documents kept on the phone (the workout in progress and workouts waiting to
 * upload). Files live in the app's private document directory, which the system does not clear,
 * and hold workout data only: no tokens, no profile details.
 */
export interface JsonStorage {
  read(name: string): Promise<unknown>;
  write(name: string, value: unknown): Promise<void>;
  remove(name: string): Promise<void>;
}

const safeName = (name: string) => `${name.replace(/[^A-Za-z0-9_-]/g, '_')}.json`;

/** expo-file-system storage, loaded lazily so tests and web never touch the native module. */
export function createFileStorage(): JsonStorage {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy native module
  const load = () => require('expo-file-system') as typeof import('expo-file-system');
  let queue: Promise<unknown> = Promise.resolve();
  // Writes and deletes run one at a time, in order, so a slow write never lands after a newer one.
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  };
  const file = (name: string) => {
    const { Directory, File, Paths } = load();
    const dir = new Directory(Paths.document, 'fito');
    if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
    return new File(dir, safeName(name));
  };

  return {
    read: (name) =>
      serial(async () => {
        const f = file(name);
        if (!f.exists) return null;
        try {
          return JSON.parse(await f.text()) as unknown;
        } catch {
          return null; // unreadable or partial: treat as absent
        }
      }),
    write: (name, value) =>
      serial(async () => {
        await file(name).write(JSON.stringify(value));
      }),
    remove: (name) =>
      serial(async () => {
        const f = file(name);
        if (f.exists) f.delete();
      }),
  };
}

/** In-memory storage for tests. */
export function createMemoryStorage(initial: Record<string, unknown> = {}): JsonStorage & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    data,
    read: async (name) => {
      const raw = data.get(name);
      return raw === undefined ? null : (JSON.parse(raw) as unknown);
    },
    write: async (name, value) => {
      data.set(name, JSON.stringify(value));
    },
    remove: async (name) => {
      data.delete(name);
    },
  };
}
