// UX 1.1 §9.2: rolling-origin backtest of the monthly forecasters, MAPE by horizon.
//   pnpm --filter @anvaddya/api forecast:backtest                 built-in fixture
//   pnpm --filter @anvaddya/api forecast:backtest -- file.json    [[month, median, p10, p90, days], ...] (a mandi_series row)
// Compare a method against `last-price` (naive) before switching FORECASTER. Public prices only.
import { readFileSync } from 'node:fs';
import { seasonalNaiveTrend } from '@anvaddya/server';

const H = 6;
const MIN_TRAIN = 36;

/** Fixture: 8 years of a wheat-like series (pre-harvest peak, slow rise, deterministic noise). */
function fixture() {
  const shape = [1.12, 1.15, 1.1, 0.86, 0.84, 0.92, 0.97, 1.0, 1.0, 1.0, 1.02, 1.02];
  let x = 11;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 96 }, (_, k) => {
    const i = 2018 * 12 + k;
    const month = `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
    return { month, median: Math.round(1800 * (1 + 0.004 * k) * shape[i % 12] * (0.93 + 0.14 * rnd())), days: 20 };
  });
}

const file = process.argv.slice(2).find((a) => a !== '--');
const series = file
  ? JSON.parse(readFileSync(file, 'utf8')).map(([month, median, , , days]) => ({ month, median, days }))
  : fixture();

const methods = {
  [seasonalNaiveTrend.id]: (train, asOf) =>
    seasonalNaiveTrend.forecast(train, { commodity: 'x', districtLgd: '0', basis: 'district', asOf, horizon: H })?.points.map((p) => p.mid) ?? null,
  'last-price': (train) => Array(H).fill(train.at(-1).median),
};

process.stdout.write(`${series.length} months, ${file ?? 'built-in fixture'}; origins from month ${MIN_TRAIN}` + "\n");
process.stdout.write(['method'.padEnd(26), ...Array.from({ length: H }, (_, h) => `h${h + 1}`.padStart(7)), '   n'].join('') + "\n");
for (const [name, run] of Object.entries(methods)) {
  const err = Array.from({ length: H }, () => []);
  for (let o = MIN_TRAIN; o < series.length; o++) {
    const train = series.slice(0, o);
    const mids = run(train, train.at(-1).month);
    if (!mids) continue;
    for (let h = 0; h < H && o + h < series.length; h++) err[h].push(Math.abs(mids[h] - series[o + h].median) / series[o + h].median);
  }
  const mape = err.map((e) => (e.length ? ((100 * e.reduce((a, b) => a + b, 0)) / e.length).toFixed(1) + '%' : '-'));
  process.stdout.write([name.padEnd(26), ...mape.map((m) => m.padStart(7)), String(err[0].length).padStart(4)].join('') + "\n");
}
