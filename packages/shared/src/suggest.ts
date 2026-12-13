import { z } from 'zod';
import { id, localDate } from './primitives';

/** UX 1.1 §11: suggestions built by homeBuilder (D6) and stored in `home.suggestions`. */

export const SUGGESTION_KINDS = [
  'sell_now',
  'hold',
  'price_rising',
  'task_due',
  'weather_prep',
  'irrigate',
  'next_crop',
  'scheme',
  'insurance_deadline',
  'complete_profile',
  'add_crop',
] as const;
export const suggestionKind = z.enum(SUGGESTION_KINDS);
export type SuggestionKind = z.infer<typeof suggestionKind>;

export const suggestion = z.object({
  /** Stable: `${kind}:${planId ?? ''}:${key}`. */
  id: z.string().min(1).max(160),
  kind: suggestionKind,
  priority: z.number().int().min(1).max(100),
  planId: id.optional(),
  /** i18n keys in apps/api/src/i18n/suggest.ts (en + hi). */
  titleKey: z.string().min(1),
  bodyKey: z.string().min(1),
  params: z.record(z.string(), z.union([z.string(), z.number()])),
  action: z.object({ route: z.string().startsWith('/'), label: z.string().min(1) }).optional(),
  expiresOn: localDate,
});
export type Suggestion = z.infer<typeof suggestion>;

export const suggestionId = (kind: SuggestionKind, planId: string | undefined, key: string) => `${kind}:${planId ?? ''}:${key}`;
