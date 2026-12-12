import AsyncStorage from '@react-native-async-storage/async-storage';
import { latLng, localUnit } from '@anvaddya/shared';
import { z } from 'zod';

/**
 * Plots marked in F05 wait on the phone until F06 (soil) and F07 (water) are answered: the shared
 * `plot` schema needs both, so A6 writes the whole plot in one go.
 */
export const plotDraft = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  boundary: z.array(latLng).min(3),
  centroid: latLng,
  h3Cell: z.string().min(1),
  geohash: z.string().length(7),
  areaAcres: z.number().positive(),
  areaLocal: z.number().positive(),
  localUnit,
  mode: z.enum(['tap', 'walk']),
});
export type PlotDraft = z.infer<typeof plotDraft>;

const KEY = (uid: string) => `anvaddya.plotDrafts.${uid}`;

export async function loadDrafts(uid: string): Promise<PlotDraft[]> {
  const raw = await AsyncStorage.getItem(KEY(uid));
  if (!raw) return [];
  const parsed = z.array(plotDraft).safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : [];
}

export async function addDraft(uid: string, draft: PlotDraft): Promise<PlotDraft[]> {
  const all = [...(await loadDrafts(uid)), plotDraft.parse(draft)];
  await AsyncStorage.setItem(KEY(uid), JSON.stringify(all));
  return all;
}

/** After the plots are written (A6): the drafts are no longer needed. */
export async function clearDrafts(uid: string): Promise<void> {
  await AsyncStorage.removeItem(KEY(uid));
}
