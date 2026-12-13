import { groupIndian, type MandiPrice, type PriceForecast } from '@anvaddya/shared';

/** i18next `t`, narrowed to what these helpers need. */
type T = (key: string, opts?: Record<string, string | number>) => string;

export const PLAY_LINK = 'https://play.google.com/store/apps/details?id=in.anvaddya.app';

/** "13 December" / "13 दिसंबर" from YYYY-MM-DD. */
export const dayMonth = (t: T, iso: string) => `${Number(iso.slice(8, 10))} ${t(`months.m${iso.slice(5, 7)}`)}`;
/** "March" from YYYY-MM or YYYY-MM-DD. */
export const monthOf = (t: T, period: string) => t(`months.m${period.slice(5, 7)}`);

/** 14-day change as icon + word (never colour alone). Below ±1% counts as steady. */
export function change(t: T, pct: number | undefined): { icon: 'arrow-up' | 'arrow-down' | 'arrow-right'; tone: 'success' | 'danger' | 'muted'; text: string } | null {
  if (pct === undefined) return null;
  if (pct >= 1) return { icon: 'arrow-up', tone: 'success', text: t('mandi.changeUp', { pct: pct.toFixed(1) }) };
  if (pct <= -1) return { icon: 'arrow-down', tone: 'danger', text: t('mandi.changeDown', { pct: Math.abs(pct).toFixed(1) }) };
  return { icon: 'arrow-right', tone: 'muted', text: t('mandi.changeFlat') };
}

/**
 * UX 1.1 §5.5 "When will prices rise?": the best month and its band against today's price, plus how
 * many past years were higher then. Null when there is no best month (flat or no forecast).
 */
export function riseSentence(t: T, f: PriceForecast | null, today: number): { main: string; chance?: string } | null {
  if (!f?.bestPeriod) return null;
  const p = f.points.find((x) => x.period === f.bestPeriod);
  if (!p) return null;
  const main = t('price.rise', { month: monthOf(t, p.period), low: groupIndian(p.p10), high: groupIndian(p.p90), today: groupIndian(today) });
  const share = f.upChance?.[p.period];
  if (share === undefined) return { main };
  return { main, chance: t('price.chance', { n: Math.round(share * 10), month: monthOf(t, p.period), now: monthOf(t, f.asOf) }) };
}

/**
 * The WhatsApp share text (UX 1.1 §5.5): prices, the mandi, the date and the estimate only. Never
 * the farmer's name, phone or place, so nothing personal leaves through it.
 */
export function shareText(t: T, name: string, p: Pick<MandiPrice, 'market' | 'date' | 'modal' | 'min' | 'max'>, f?: PriceForecast | null): string {
  const lines = [t('price.shareLine', { crop: name, market: p.market, date: dayMonth(t, p.date), modal: groupIndian(p.modal), min: groupIndian(p.min), max: groupIndian(p.max) })];
  const best = f?.bestPeriod ? f.points.find((x) => x.period === f.bestPeriod) : undefined;
  if (best && f?.granularity === 'month') lines.push(t('price.shareEstimate', { month: monthOf(t, best.period), low: groupIndian(best.p10), high: groupIndian(best.p90) }));
  lines.push(t('price.shareSign', { link: PLAY_LINK }));
  return lines.join('\n');
}
