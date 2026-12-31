/**
 * Photos the camera, picker and resizer leave in the app's cache directory.
 *
 * expo-camera saves captures in `<cache>/Camera`, expo-image-picker copies picked images into
 * `<cache>/ImagePicker`, and expo-image-manipulator writes resized copies to
 * `<cache>/ImageManipulator`. FITO uploads (or discards) a photo straight away, so these copies
 * are never needed after the fact, but the system only removes them when storage runs low. They
 * can be food and body photos, so they are deleted on every sign-out (manual, session expired,
 * account deleted): the next person to use the phone never inherits them.
 *
 * Only these three folders inside the app's own cache directory are touched. Workout files
 * (`<documents>/fito`) and anything else are left alone. A folder that does not exist, is empty or
 * cannot be deleted is skipped: clean-up never stops a sign-out.
 */
export const PHOTO_CACHE_FOLDERS = ['Camera', 'ImagePicker', 'ImageManipulator'] as const;

/** The part of expo-file-system this needs, so tests can pass a fake. */
export interface CacheFileSystem {
  Paths: { cache: unknown };
  Directory: new (
    parent: never,
    name: string,
  ) => {
    exists: boolean;
    delete(): void;
  };
}

export interface PhotoCacheResult {
  /** Folders that existed and were deleted. */
  cleared: string[];
  /** Folders that existed but could not be deleted (e.g. a file in use). */
  failed: string[];
}

function loadFileSystem(): CacheFileSystem {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy native module
  return require('expo-file-system') as CacheFileSystem;
}

/** Deletes the three photo cache folders. Never throws. */
export async function clearPhotoCaches(
  fileSystem: () => CacheFileSystem = loadFileSystem,
): Promise<PhotoCacheResult> {
  const result: PhotoCacheResult = { cleared: [], failed: [] };
  let fs: CacheFileSystem;
  try {
    fs = fileSystem();
  } catch {
    return result; // no native file system (web, tests): nothing is cached on disk
  }
  for (const name of PHOTO_CACHE_FOLDERS) {
    try {
      const dir = new fs.Directory(fs.Paths.cache as never, name);
      if (!dir.exists) continue;
      dir.delete();
      result.cleared.push(name);
    } catch {
      result.failed.push(name);
    }
  }
  return result;
}
