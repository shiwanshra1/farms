import { groupIndian, type Suggestion } from '@anvaddya/shared';
import type { IconName } from '@/components';
import { dayMonth, monthOf } from '@/features/mandi/price';

type T = (key: string, opts?: Record<string, string | number>) => string;

export interface SuggestNames {
  crop: (id: string) => string;
  scheme: (id: string) => string;
}

/**
 * UX 1.1 §11: a suggestion's words in the farmer's language. The Worker stores ids (crop id,
 * `YYYY-MM`, threat, task kind, 'today' | 'tomorrow'); here they become words, then fill the
 * `suggest.<kind>.*` templates (mirrors apps/api/src/i18n/suggest.ts).
 */
export function suggestionText(t: T, s: Pick<Suggestion, 'kind' | 'params' | 'titleKey' | 'bodyKey' | 'action'>, names: SuggestNames) {
  const p = s.params;
  const words: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(p)) {
    const str = String(v);
    if (k === 'crop') words[k] = names.crop(str);
    else if (k === 'scheme') words[k] = names.scheme(str);
    else if (k === 'month') words[k] = monthOf(t, str);
    else if (k === 'threat') words[k] = t(`weather.threat.${str}`);
    else if (k === 'task') words[k] = t(`suggest.task.${str}`);
    else if (k === 'when') words[k] = t(`suggest.when.${str}`);
    else if (k === 'from' || k === 'to' || k === 'date') words[k] = /^\d{4}-\d{2}-\d{2}$/.test(str) ? dayMonth(t, str) : str;
    else if (k === 'gain' || k === 'price') words[k] = typeof v === 'number' ? groupIndian(v) : str;
    else words[k] = v;
  }
  return {
    title: t(s.titleKey, words),
    body: t(s.bodyKey, words),
    action: s.action ? t(s.action.label, words) : undefined,
  };
}

/** Icon for each kind (the card never relies on colour alone: icon + words). */
export const SUGGEST_ICON: Record<Suggestion['kind'], IconName> = {
  price_rising: 'trending-up',
  hold: 'warehouse',
  sell_now: 'cash-fast',
  task_due: 'clipboard-check-outline',
  weather_prep: 'weather-lightning-rainy',
  irrigate: 'water-outline',
  next_crop: 'sprout-outline',
  scheme: 'file-document-outline',
  insurance_deadline: 'shield-check-outline',
  complete_profile: 'map-marker-plus-outline',
  add_crop: 'plus-circle-outline',
};
