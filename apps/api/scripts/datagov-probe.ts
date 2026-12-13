/**
 * D0: look at a data.gov.in dataset before using it.
 *
 *   pnpm --filter @anvaddya/api datagov:probe -- <resource-id> [field=value ...] [--limit 3] [--sort field] [--max-limit]
 *
 * Reads DATA_GOV_IN_API_KEY from apps/api/.dev.vars (or the environment). Prints the total, the field
 * names and 3 sample records. With --max-limit it also tries limit=1000/500 to find the largest page.
 * The key is never printed: every message goes through redactApiKey.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { redactApiKey } from '@anvaddya/server';

function keyFromDevVars(): string | undefined {
  try {
    const m = /^DATA_GOV_IN_API_KEY\s*=\s*"?([^"\r\n]+)"?/m.exec(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8'));
    return m?.[1]?.trim();
  } catch {
    return undefined;
  }
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { limit: { type: 'string' }, sort: { type: 'string' }, 'max-limit': { type: 'boolean' } },
});
const resource = positionals[0];
if (!resource) throw new Error('Pass a resource id, e.g. 9ef84268-d588-465a-a308-a864a43d0070');
const key = process.env.DATA_GOV_IN_API_KEY ?? keyFromDevVars();
if (!key) throw new Error('DATA_GOV_IN_API_KEY is not set (apps/api/.dev.vars).');
const filters = positionals.slice(1).map((f) => f.split('=') as [string, string]);
const safe = (s: string) => redactApiKey(s, key);

interface Page {
  status?: string;
  title?: string;
  total?: number | string;
  count?: number;
  limit?: number | string;
  field?: { id: string; name?: string; type?: string }[];
  records?: Record<string, unknown>[];
  message?: string;
}

async function page(limit: number): Promise<{ ms: number; status: number; body: Page }> {
  const u = new URL(`https://api.data.gov.in/resource/${resource}`);
  u.searchParams.set('api-key', key!);
  u.searchParams.set('format', 'json');
  u.searchParams.set('limit', String(limit));
  for (const [k, v] of filters) u.searchParams.set(`filters[${k}]`, v);
  if (values.sort) u.searchParams.set(`sort[${values.sort}]`, 'desc');
  const t = Date.now();
  try {
    const res = await fetch(u, { headers: { accept: 'application/json' } });
    const text = await res.text();
    let body: Page;
    try {
      body = JSON.parse(text) as Page;
    } catch {
      body = { message: text.slice(0, 200) };
    }
    return { ms: Date.now() - t, status: res.status, body };
  } catch (e) {
    // eslint-disable-next-line preserve-caught-error -- the original error may quote the URL, which holds the key
    throw new Error(safe(`request failed: ${e instanceof Error ? e.message : String(e)}`));
  }
}

const first = await page(Number(values.limit ?? 3));
const b = first.body;
console.log(safe(`resource ${resource}${filters.length ? ` filters ${JSON.stringify(Object.fromEntries(filters))}` : ''}`));
console.log(safe(`HTTP ${first.status} in ${first.ms} ms · status ${b.status ?? '-'} · title ${b.title ?? '-'}`));
console.log(`total ${b.total ?? '-'} · count ${b.count ?? b.records?.length ?? '-'}`);
console.log(`fields: ${(b.field ?? []).map((f) => `${f.id}${f.type ? `:${f.type}` : ''}`).join(', ') || Object.keys(b.records?.[0] ?? {}).join(', ')}`);
for (const r of b.records ?? []) console.log(safe(JSON.stringify(r)));
if (b.message) console.log(safe(`message: ${b.message}`));

if (values['max-limit']) {
  for (const n of [1000, 500]) {
    const p = await page(n);
    console.log(`limit ${n}: HTTP ${p.status}, ${p.body.records?.length ?? 0} records, ${p.ms} ms`);
    await new Promise((r) => setTimeout(r, 1100)); // data.gov.in: about 1 request per second
  }
}
