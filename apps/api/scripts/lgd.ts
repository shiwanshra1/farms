/** Reads the LGD Parquet files cached by `places:build` (apps/api/.cache/lgd/). Scripts only. */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';

export const LGD_DIR = fileURLToPath(new URL('../.cache/lgd/', import.meta.url));

export async function readLgd<T>(dataset: string, columns: string[]): Promise<T[]> {
  const file = readdirSync(LGD_DIR).find((f) => f.startsWith(`${dataset}.`) && f.endsWith('.parquet'));
  if (!file) throw new Error(`No ${dataset} file in ${LGD_DIR}: run places:build first.`);
  const b = readFileSync(LGD_DIR + file);
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  return (await parquetReadObjects({ file: ab, columns, compressors })) as T[];
}

/** data.gov.in key from the environment or apps/api/.dev.vars; never printed. */
export function dataGovKey(): string {
  if (process.env.DATA_GOV_IN_API_KEY) return process.env.DATA_GOV_IN_API_KEY;
  const m = /^DATA_GOV_IN_API_KEY\s*=\s*"?([^"\r\n]+)"?/m.exec(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8'));
  if (!m?.[1]) throw new Error('DATA_GOV_IN_API_KEY is not set (apps/api/.dev.vars).');
  return m[1];
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
