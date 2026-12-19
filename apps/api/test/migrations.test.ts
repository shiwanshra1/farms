import { describe, expect, it } from 'vitest';

// D1 is SQLite. Apply every migration to Node's built-in SQLite so a broken migration fails CI
// even where `wrangler d1 migrations apply --local` cannot run. This package is typed for
// Workers, so the Node modules are loaded dynamically with the few members we use.
interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): { all(): { name: string }[] };
}
type NodeSqlite = { DatabaseSync: new (path: string) => SqliteDb };
type NodeFs = { readdirSync(p: URL): string[]; readFileSync(p: URL, enc: 'utf8'): string };

const TABLES = [
  'audit_log',
  'cell_features',
  'd1_writes',
  'district_crop_stats',
  'job_runs',
  'land_listings',
  'listings',
  'mandi_map',
  'mandi_markets',
  'mandi_prices',
  'mandi_series',
  'message_log',
  'ml_outcomes',
  'ml_runs',
  'outlook_history',
  'weather_history',
];

describe('D1 migrations', () => {
  it('apply cleanly (files without ALTER also twice) and create the TRD §7.5 + 1.1 tables', async () => {
    const { DatabaseSync } = (await import('node:sqlite' as string)) as NodeSqlite;
    const fs = (await import('node:fs' as string)) as NodeFs;
    const dir = new URL('../migrations/', import.meta.url);
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    expect(files[0]).toBe('0001_init.sql');

    const db = new DatabaseSync(':memory:');
    // Wrangler applies each file once; ALTER TABLE ADD COLUMN cannot be repeated.
    for (const f of files) db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
    for (const f of files) {
      const sql = fs.readFileSync(new URL(f, dir), 'utf8');
      if (!/ALTER TABLE/i.test(sql)) db.exec(sql);
    }
    const cols = db
      .prepare("SELECT name FROM pragma_table_info('mandi_prices')")
      .all()
      .map((r) => r.name);
    expect(cols).toEqual(expect.arrayContaining(['state_lgd', 'district_lgd']));
    const names = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((r) => r.name);
    expect(names).toEqual(TABLES);
  });

  it('keeps phone numbers out of D1 (hash column only)', async () => {
    const fs = (await import('node:fs' as string)) as NodeFs;
    const sql = fs.readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
    expect(sql).toMatch(/wa_id_hash/);
    expect(sql).not.toMatch(/\b(phone|email|name)\s+TEXT/i);
  });

  it('B18: the listings mirror holds no seller identity or exact place', async () => {
    const fs = (await import('node:fs' as string)) as NodeFs;
    const sql = fs.readFileSync(new URL('../migrations/0007_listings.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
    const cols = [...sql.matchAll(/^\s+([a-z_0-9]+)\s+(TEXT|REAL|INTEGER)/gm)].map((m) => m[1]);
    expect(cols).toEqual(expect.arrayContaining(['cell', 'village', 'item_key', 'price_rs']));
    for (const c of cols) expect(c).not.toMatch(/phone|email|name|uid|user|farmer|seller|plot|lat|lng|lon|address/);
  });

  it('B19: the land table holds public fields only (no owner, record number or boundary)', async () => {
    const fs = (await import('node:fs' as string)) as NodeFs;
    const sql = fs.readFileSync(new URL('../migrations/0008_land.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
    const cols = [...sql.matchAll(/^\s+([a-z_0-9]+)\s+(TEXT|REAL|INTEGER)/gm)].map((m) => m[1]);
    expect(cols).toEqual(expect.arrayContaining(['village', 'pin_lat', 'pin_lng', 'price_rs']));
    for (const c of cols) expect(c).not.toMatch(/phone|email|name|uid|user|farmer|owner|record|boundary|centroid|cell|plot|address/);
  });

  it('M1: the ML feature tables hold no personal data (areas and districts only)', async () => {
    const fs = (await import('node:fs' as string)) as NodeFs;
    const sql = fs
      .readFileSync(new URL('../migrations/0004_ml.sql', import.meta.url), 'utf8')
      .replace(/--.*$/gm, '');
    const cols = [...sql.matchAll(/^\s+([a-z_0-9]+)\s+(TEXT|REAL|INTEGER)/gm)].map((m) => m[1]);
    expect(cols).toContain('cell');
    for (const c of cols)
      expect(c).not.toMatch(/phone|email|name|uid|user|farmer|plot|lat|lng|lon|address/);
  });

  it('M8: ml_outcomes and the ml_runs histogram hold no personal data', async () => {
    const fs = (await import('node:fs' as string)) as NodeFs;
    const sql = fs
      .readFileSync(new URL('../migrations/0006_ml_monitor.sql', import.meta.url), 'utf8')
      .replace(/--.*$/gm, '');
    const cols = [...sql.matchAll(/^\s+([a-z_0-9]+)\s+(TEXT|REAL|INTEGER)/gm)].map((m) => m[1]);
    expect(cols).toEqual([
      'period',
      'model',
      'model_version',
      'harvests',
      'inside',
      'abs_err',
      'feedback_yes',
      'feedback_partly',
      'feedback_no',
    ]);
    expect(sql).toMatch(/ALTER TABLE ml_runs ADD COLUMN hist TEXT/);
    for (const c of [...cols, 'hist'])
      expect(c).not.toMatch(
        /phone|email|name|uid|user|farmer|plot|lat|lng|lon|address|cell|district/,
      );
  });

  it('M6: ml_runs holds counters only, no personal data', async () => {
    const fs = (await import('node:fs' as string)) as NodeFs;
    const sql = fs
      .readFileSync(new URL('../migrations/0005_ml_runs.sql', import.meta.url), 'utf8')
      .replace(/--.*$/gm, '');
    const cols = [...sql.matchAll(/^\s+([a-z_0-9]+)\s+(TEXT|REAL|INTEGER)/gm)].map((m) => m[1]);
    expect(cols).toEqual([
      'date',
      'model',
      'model_version',
      'predictions',
      'baseline_used',
      'missing_inputs',
    ]);
    for (const c of cols)
      expect(c).not.toMatch(
        /phone|email|name|uid|user|farmer|plot|lat|lng|lon|address|cell|district/,
      );
  });
});
