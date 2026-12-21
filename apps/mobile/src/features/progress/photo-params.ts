import { photoPoseSchema } from '@fito/shared';
import { z } from 'zod';
import type { PhotoRef } from './screens/PhotoViewerScreens';

const localDateSchema = z.iso.date();
const ID = /^[a-f0-9]{24}$/;

/** Route params back into a photo reference; null when anything is missing or malformed. */
export function photoRefFromParams(id?: string, pose?: string, date?: string): PhotoRef | null {
  const p = photoPoseSchema.safeParse(pose);
  const d = localDateSchema.safeParse(date);
  if (!id || !ID.test(id) || !p.success || !d.success) return null;
  return { id, pose: p.data, localDate: d.data };
}
