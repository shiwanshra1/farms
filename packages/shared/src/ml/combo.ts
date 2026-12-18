/**
 * M-COMBO (Phase 2 spec §7.4): pick 2–7 crops from the ranked list that grow well together, split
 * the area, and return 3–6 combos labelled by size. Pure and deterministic; runs on the Worker and
 * on the phone (re-scoring when the farmer changes a split).
 *
 * Rules:
 * - every pair is companion or neutral (a pair content does not list counts as neutral; `avoid`
 *   never goes together);
 * - water: Σ share × need ≤ what the water source gives;
 * - labour: at most `maxSamePeak` crops reach harvest within `peakWindowDays` of each other;
 * - every crop gets at least `minShare` of the plot; the rest goes where it earns most after risk.
 */
import type { CompatibilityPair, Crop, LivestockUnit } from '../content';

/** PLACEHOLDER — founder to verify: search settings and water units. */
export const COMBO = {
  /** How many of the best crops the search looks at (C(10, k) subsets, k ≤ 7: ~1,000). */
  pool: 10,
  minCrops: 2,
  maxCrops: 7,
  minShare: 0.1,
  maxCombos: 6,
  minCombos: 3,
  /** Water use per unit of plot by crop need. */
  waterUnits: { low: 1, medium: 2, high: 3 } as Record<'low' | 'medium' | 'high', number>,
  /** Water a source gives, in the same units per unit of plot. */
  waterCapacity: { rainfed: 1.5, pond: 2, canal: 2.5, tubewell: 3, borewell: 3 } as Record<
    string,
    number
  >,
  peakWindowDays: 15,
  maxSamePeak: 2,
  /** Score bonus at all pairs companion. */
  companionBonus: 0.1,
  /** Score bonus at every crop from a different family. */
  diversityBonus: 0.1,
  /** Combined risk lowered by this much at every crop from a different family (different threats). */
  diversityRisk: 0.2,
} as const;

export interface ComboCandidate {
  cropId: string;
  variantId: string;
  /** Risk-adjusted profit per acre (₹). */
  profitPerAcre: number;
  /** 0..100. */
  riskPct: number;
  waterNeed: 'low' | 'medium' | 'high';
  family?: string;
  /** Days from sowing to harvest (the labour peak). */
  durationDays: number;
}

export interface ComboPart {
  cropId: string;
  variantId: string;
  share: number;
}

export interface ComboResult {
  parts: ComboPart[];
  /** "2 pulse + 1 cereal": family → count, most first; the UI words it. */
  label: { family: string; n: number }[];
  profitPerAcre: number;
  totalProfit: number;
  /** 0..100, after the diversity discount. */
  riskPct: number;
  waterUse: number;
  waterAvailable: number;
  score: number;
  /** Livestock units (ids) that fit the plot and can eat this combo's residue (mixed farming). */
  livestock: string[];
}

export interface ComboInput {
  candidates: ComboCandidate[];
  compatibility: CompatibilityPair[];
  plotAcres: number;
  waterSource: string;
  livestock?: LivestockUnit[];
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Candidates from the engine's ranked list: the best kept variant per crop. */
export function comboCandidates(
  ranked: {
    cropId: string;
    variantId: string;
    riskPct: number;
    investmentPerAcre: number;
    returnPerAcre: number;
    verdict: string;
  }[],
  crops: Crop[],
  durationDays: Record<string, number>,
): ComboCandidate[] {
  const byId = new Map(crops.map((c) => [c.id, c]));
  const out: ComboCandidate[] = [];
  for (const r of ranked) {
    const c = byId.get(r.cropId);
    if (!c || r.verdict === 'avoid' || out.some((x) => x.cropId === r.cropId)) continue;
    out.push({
      cropId: r.cropId,
      variantId: r.variantId,
      profitPerAcre: Math.round((r.returnPerAcre - r.investmentPerAcre) * (1 - r.riskPct / 100)),
      riskPct: r.riskPct,
      waterNeed: c.waterNeed,
      family: c.family,
      durationDays: durationDays[r.variantId] ?? 120,
    });
  }
  return out;
}

/**
 * Best area split: maximise Σ s·profit with Σ s = 1, s ≥ minShare, Σ s·water ≤ capacity. A linear
 * programme with two constraints, so the best answer puts everything above the minimum into one
 * crop, or two when water binds: try them all. Null when even the minimum split needs too much water.
 */
export function splitArea(
  crops: { profit: number; water: number }[],
  capacity: number,
  minShare = COMBO.minShare,
): number[] | null {
  const k = crops.length;
  const rest = 1 - k * minShare;
  if (rest < -1e-9) return null;
  const base = minShare * crops.reduce((a, c) => a + c.water, 0);
  if (base > capacity + 1e-9) return null;
  let best: number[] | null = null;
  let bestProfit = -Infinity;
  const consider = (extra: number[]) => {
    const s = extra.map((e) => minShare + e);
    const water = s.reduce((a, x, i) => a + x * crops[i]!.water, 0);
    if (water > capacity + 1e-9) return;
    const profit = s.reduce((a, x, i) => a + x * crops[i]!.profit, 0);
    if (profit > bestProfit + 1e-9) {
      bestProfit = profit;
      best = s;
    }
  };
  for (let i = 0; i < k; i++) {
    const e = new Array<number>(k).fill(0);
    e[i] = rest;
    consider(e);
    for (let j = 0; j < k; j++) {
      const wi = crops[i]!.water;
      const wj = crops[j]!.water;
      if (j === i || wi <= wj) continue;
      // a + b = rest; base + a·wi + b·wj = capacity  →  a = (capacity − base − rest·wj) / (wi − wj)
      const a = (capacity - base - rest * wj) / (wi - wj);
      if (a < 0 || a > rest) continue;
      const e2 = new Array<number>(k).fill(0);
      e2[i] = a;
      e2[j] = rest - a;
      consider(e2);
    }
  }
  return best;
}

function* subsets<T>(items: T[], size: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === size) {
    yield acc;
    return;
  }
  for (let i = start; i <= items.length - (size - acc.length); i++)
    yield* subsets(items, size, i + 1, [...acc, items[i]!]);
}

/** True when more than `maxSamePeak` crops reach harvest inside one `peakWindowDays` window. */
export function labourClash(days: number[]): boolean {
  const d = [...days].sort((a, b) => a - b);
  for (let i = 0; i < d.length; i++) {
    let n = 0;
    for (let j = i; j < d.length && d[j]! - d[i]! <= COMBO.peakWindowDays; j++) n++;
    if (n > COMBO.maxSamePeak) return true;
  }
  return false;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function searchCombos(input: ComboInput): ComboResult[] {
  const relation = new Map(input.compatibility.map((p) => [pairKey(p.a, p.b), p.relation]));
  const capacity = COMBO.waterCapacity[input.waterSource] ?? COMBO.waterCapacity.rainfed!;
  const pool = [...input.candidates]
    .filter((c, i, all) => all.findIndex((x) => x.cropId === c.cropId) === i)
    .sort((a, b) => b.profitPerAcre - a.profitPerAcre)
    .slice(0, COMBO.pool);
  const maxK = Math.min(COMBO.maxCrops, pool.length, Math.floor(1 / COMBO.minShare + 1e-9));
  const found: ComboResult[] = [];
  for (let k = COMBO.minCrops; k <= maxK; k++) {
    for (const set of subsets(pool, k)) {
      let companions = 0;
      let blocked = false;
      for (let i = 0; i < k && !blocked; i++)
        for (let j = i + 1; j < k; j++) {
          const r = relation.get(pairKey(set[i]!.cropId, set[j]!.cropId));
          if (r === 'avoid') {
            blocked = true;
            break;
          }
          if (r === 'companion') companions++;
        }
      if (blocked || labourClash(set.map((c) => c.durationDays))) continue;
      const water = set.map((c) => COMBO.waterUnits[c.waterNeed]);
      const shares = splitArea(
        set.map((c, i) => ({ profit: c.profitPerAcre, water: water[i]! })),
        capacity,
      );
      if (!shares) continue;
      const families = new Map<string, number>();
      for (const c of set)
        families.set(c.family ?? c.cropId, (families.get(c.family ?? c.cropId) ?? 0) + 1);
      const spread = (families.size - 1) / (k - 1);
      const profitPerAcre = shares.reduce((a, s, i) => a + s * set[i]!.profitPerAcre, 0);
      const risk =
        shares.reduce((a, s, i) => a + s * set[i]!.riskPct, 0) * (1 - COMBO.diversityRisk * spread);
      const pairs = (k * (k - 1)) / 2;
      const score =
        profitPerAcre *
        (1 + COMBO.companionBonus * (companions / pairs) + COMBO.diversityBonus * spread);
      const ids = new Set(set.map((c) => c.cropId));
      // Rounded shares still add up to exactly 1: the largest takes the rounding.
      const rounded = shares.map(round3);
      const top = rounded.indexOf(Math.max(...rounded));
      rounded[top] = round3(1 - rounded.reduce((x, y, i) => (i === top ? x : x + y), 0));
      found.push({
        parts: set.map((c, i) => ({
          cropId: c.cropId,
          variantId: c.variantId,
          share: rounded[i]!,
        })),
        label: [...families.entries()]
          .map(([family, n]) => ({ family, n }))
          .sort((a, b) => b.n - a.n || a.family.localeCompare(b.family)),
        profitPerAcre: Math.round(profitPerAcre),
        totalProfit: Math.round(profitPerAcre * input.plotAcres),
        riskPct: Math.round(risk),
        waterUse: round3(shares.reduce((a, s, i) => a + s * water[i]!, 0)),
        waterAvailable: capacity,
        score: Math.round(score),
        livestock: (input.livestock ?? [])
          .filter(
            (l) =>
              l.minPlotAcres <= input.plotAcres &&
              (l.kind !== 'fish_pond' || input.waterSource !== 'rainfed') &&
              (l.feedFromResidue.length === 0 || l.feedFromResidue.some((id) => ids.has(id))),
          )
          .map((l) => l.id),
      });
    }
  }
  // Best of each size first (so farmers see "2 + 1" and "3 + 2" side by side), then the next best.
  found.sort((a, b) => b.score - a.score);
  const out: ComboResult[] = [];
  for (let k = COMBO.minCrops; k <= maxK; k++) {
    const best = found.find((c) => c.parts.length === k);
    if (best) out.push(best);
  }
  for (const c of found) {
    if (out.length >= COMBO.minCombos) break;
    if (!out.includes(c)) out.push(c);
  }
  return out.sort((a, b) => b.score - a.score).slice(0, COMBO.maxCombos);
}
