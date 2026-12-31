/**
 * Accounts on this phone whose deletion was requested, kept in one small file so the request
 * survives the app closing. Written before POST /api/v1/me/delete is sent.
 *
 * An entry holds the account id, when deletion was requested, and whether the server confirmed
 * it. Nothing else: no password, no token, no email, no workout data.
 *
 * `confirmed` is set only from the server's confirmation. A confirmed entry means the account is
 * gone, so its workout files may be deleted; it stays until they are. An unconfirmed entry means
 * the outcome is not known (no answer, or the server could not finish): its files are kept.
 */
import type { JsonStorage } from '../training/storage';

export const DELETION_MARKERS_FILE = 'deletions-pending';

export interface DeletionMarker {
  userId: string;
  /** ISO time the deletion was last requested from this phone. */
  requestedAt: string;
  /** True only once the server confirmed that nothing of the account is left. */
  confirmed: boolean;
}

/** Account ids are MongoDB ObjectIds; anything else in the file is ignored. */
const isMarker = (v: unknown): v is DeletionMarker =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as DeletionMarker).userId === 'string' &&
  /^[a-f0-9]{24}$/.test((v as DeletionMarker).userId) &&
  typeof (v as DeletionMarker).requestedAt === 'string' &&
  typeof (v as DeletionMarker).confirmed === 'boolean';

export function createDeletionMarkers(storage: JsonStorage, now: () => number = Date.now) {
  // Every change reads, edits and writes the whole file, one change at a time.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  };

  async function read(): Promise<DeletionMarker[]> {
    const raw = await storage.read(DELETION_MARKERS_FILE);
    return Array.isArray(raw) ? raw.filter(isMarker) : [];
  }
  async function write(markers: DeletionMarker[]): Promise<void> {
    if (markers.length) await storage.write(DELETION_MARKERS_FILE, markers);
    else await storage.remove(DELETION_MARKERS_FILE);
  }
  const edit = (change: (markers: DeletionMarker[]) => DeletionMarker[]) =>
    serial(async () => write(change(await read())));
  const without = (markers: DeletionMarker[], userId: string) =>
    markers.filter((m) => m.userId !== userId);

  return {
    list: (): Promise<DeletionMarker[]> => serial(read),

    /** Records a deletion request for this account (replacing an earlier one). Throws if it cannot be saved. */
    add: (userId: string): Promise<void> =>
      edit((markers) => [
        ...without(markers, userId),
        { userId, requestedAt: new Date(now()).toISOString(), confirmed: false },
      ]),

    /** The server confirmed this account's deletion. */
    confirm: (userId: string): Promise<void> =>
      edit((markers) => markers.map((m) => (m.userId === userId ? { ...m, confirmed: true } : m))),

    /** Forgets this account's entry (its files are gone, or the deletion never started). */
    remove: (userId: string): Promise<void> => edit((markers) => without(markers, userId)),
  };
}

export type DeletionMarkers = ReturnType<typeof createDeletionMarkers>;
