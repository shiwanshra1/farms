import { z } from 'zod';
import { localDate } from '../primitives';
import { historyEntry, plot as plotSchema } from '../models/farmer';
import { cellFeatures, seasonOutlook } from '../ml/types';

/** Model id → the version that answered and its raw outputs per variant id. */
export const modelOutputs = z.record(
  z.string(),
  z.object({
    modelVersion: z.string().min(1),
    byVariant: z.record(z.string(), z.record(z.string(), z.number())),
  }),
);
export type ModelOutputs = z.infer<typeof modelOutputs>;

/**
 * Everything besides the content bundle and model files that a plan was made from, stored in the
 * recommendation (§6.8 stage 7) so the phone re-runs `recommend` offline and gets the same answer.
 * No coordinates, names or phone numbers: the plot's region, soil and water, its history of crops,
 * public cell and district data, the outlook and the models' raw outputs.
 */
export const engineSnapshot = z.object({
  plot: plotSchema
    .pick({ agroRegionId: true, districtId: true, soilType: true, waterSources: true })
    .extend({ floodProne: z.boolean().optional(), areaAcres: z.number().positive().optional() }),
  targetSowDate: localDate,
  history: z
    .array(historyEntry.pick({ cropId: true, season: true, year: true, problems: true }))
    .max(200),
  cell: cellFeatures.optional(),
  districtYields: z
    .array(
      z.object({
        cropId: z.string(),
        season: z.string(),
        year: z.number().int(),
        yieldTHa: z.number(),
      }),
    )
    .max(3000)
    .optional(),
  outlook: seasonOutlook.optional(),
  named: z.string().max(40).optional(),
  outputs: modelOutputs.optional(),
});
export type EngineSnapshot = z.infer<typeof engineSnapshot>;
