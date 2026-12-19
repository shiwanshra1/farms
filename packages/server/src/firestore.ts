import { bearer, firestoreBase, type FirebaseConfig } from './config';

/**
 * A small Firestore REST client for Workers. It talks to
 * https://firestore.googleapis.com/v1 with the service account (or the emulator with the
 * `owner` token), so it bypasses security rules: only Workers hold this key, never the app.
 */

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { referenceValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

/** A document reference, for `__name__` filters and cursors. `path` is relative, e.g. `farmers/f1`. */
export class DocRef {
  constructor(readonly path: string) {}
}
export const docRef = (p: string) => new DocRef(p);

/** Marker so a Date becomes a Firestore timestamp, not a string. */
export function encode(v: unknown, root = ''): FsValue {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof DocRef) return { referenceValue: `${root}/${v.path}` };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map((x) => encode(x, root)) } };
  if (typeof v === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (val !== undefined) fields[k] = encode(val, root);
    }
    return { mapValue: { fields } };
  }
  throw new Error(`Cannot encode ${typeof v}`);
}

export function decode(v: FsValue): unknown {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('referenceValue' in v) return v.referenceValue;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decode);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields ?? {});
  return null;
}

export function decodeFields(fields: Record<string, FsValue>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, val]) => [k, decode(val)]));
}

export function encodeFields(data: Record<string, unknown>): Record<string, FsValue> {
  const m = encode(data) as { mapValue: { fields?: Record<string, FsValue> } };
  return m.mapValue.fields ?? {};
}

type RawDoc = { name: string; fields?: Record<string, FsValue>; updateTime?: string };

export interface FsDoc<T = Record<string, unknown>> {
  id: string;
  path: string;
  data: T;
  /** When the document last changed (for an `updateTime` precondition on commit). */
  updateTime?: string;
}

export type Where = [field: string, op: 'EQUAL' | 'LESS_THAN' | 'LESS_THAN_OR_EQUAL' | 'GREATER_THAN' | 'GREATER_THAN_OR_EQUAL' | 'ARRAY_CONTAINS' | 'IN', value: unknown];

/** A commit's `updateTime` precondition failed: someone else changed the document first. */
export class PreconditionFailed extends Error {
  override name = 'PreconditionFailed';
}

export class Firestore {
  private readonly base: string;
  private readonly root: string;

  constructor(
    private readonly cfg: FirebaseConfig,
    databaseId = '(default)',
  ) {
    this.root = `projects/${cfg.projectId}/databases/${databaseId}/documents`;
    this.base = `${firestoreBase(cfg)}/${this.root}`;
  }

  private async req(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await bearer(this.cfg, this.cfg.firestoreEmulatorHost);
    return fetch(url, {
      ...init,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  }

  private toDoc<T>(raw: RawDoc): FsDoc<T> {
    const path = raw.name.slice(this.root.length + 1);
    return { id: path.split('/').pop()!, path, data: decodeFields(raw.fields ?? {}) as T, ...(raw.updateTime ? { updateTime: raw.updateTime } : {}) };
  }

  async get<T = Record<string, unknown>>(path: string): Promise<FsDoc<T> | null> {
    const res = await this.req(`${this.base}/${path}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Firestore get ${path}: ${res.status} ${await res.text()}`);
    return this.toDoc<T>((await res.json()) as RawDoc);
  }

  /** Create or replace. Pass `merge: true` to update only the given fields. */
  async set(path: string, data: Record<string, unknown>, opts: { merge?: boolean } = {}): Promise<void> {
    const params = new URLSearchParams();
    if (opts.merge) for (const k of Object.keys(data)) params.append('updateMask.fieldPaths', k);
    const qs = params.toString();
    const res = await this.req(`${this.base}/${path}${qs ? `?${qs}` : ''}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields: encodeFields(data) }),
    });
    if (!res.ok) throw new Error(`Firestore set ${path}: ${res.status} ${await res.text()}`);
  }

  /** Creates a document with an auto id in a collection. Returns the id. */
  async add(collectionPath: string, data: Record<string, unknown>): Promise<string> {
    const res = await this.req(`${this.base}/${collectionPath}`, {
      method: 'POST',
      body: JSON.stringify({ fields: encodeFields(data) }),
    });
    if (!res.ok) throw new Error(`Firestore add ${collectionPath}: ${res.status} ${await res.text()}`);
    return this.toDoc((await res.json()) as RawDoc).id;
  }

  /** Creates only if absent; returns false when the document already exists. */
  async create(path: string, data: Record<string, unknown>): Promise<boolean> {
    const i = path.lastIndexOf('/');
    const res = await this.req(`${this.base}/${path.slice(0, i)}?documentId=${encodeURIComponent(path.slice(i + 1))}`, {
      method: 'POST',
      body: JSON.stringify({ fields: encodeFields(data) }),
    });
    if (res.status === 409) return false;
    if (!res.ok) throw new Error(`Firestore create ${path}: ${res.status} ${await res.text()}`);
    return true;
  }

  async delete(path: string): Promise<void> {
    const res = await this.req(`${this.base}/${path}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(`Firestore delete ${path}: ${res.status} ${await res.text()}`);
  }

  /** Simple structured query on one collection (or subcollection under `parent`). */
  async query<T = Record<string, unknown>>(
    collectionId: string,
    opts: {
      parent?: string;
      where?: Where[];
      orderBy?: [string, 'ASCENDING' | 'DESCENDING'][];
      limit?: number;
      allDescendants?: boolean;
      /** Only these fields come back (fewer bytes to parse). */
      select?: string[];
      /** Resume after this document (relative path); orderBy must end with `__name__`. */
      startAfter?: string;
    } = {},
  ): Promise<FsDoc<T>[]> {
    const filters = (opts.where ?? []).map(([field, op, value]) => ({
      fieldFilter: { field: { fieldPath: field }, op, value: encode(value, this.root) },
    }));
    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId, allDescendants: opts.allDescendants ?? false }],
    };
    if (filters.length === 1) structuredQuery.where = filters[0];
    if (filters.length > 1) structuredQuery.where = { compositeFilter: { op: 'AND', filters } };
    if (opts.orderBy) structuredQuery.orderBy = opts.orderBy.map(([f, d]) => ({ field: { fieldPath: f }, direction: d }));
    if (opts.limit) structuredQuery.limit = opts.limit;
    if (opts.select) structuredQuery.select = { fields: opts.select.map((f) => ({ fieldPath: f })) };
    if (opts.startAfter) structuredQuery.startAt = { values: [encode(docRef(opts.startAfter), this.root)], before: false };

    const url = opts.parent ? `${this.base}/${opts.parent}:runQuery` : `${this.base}:runQuery`;
    const res = await this.req(url, { method: 'POST', body: JSON.stringify({ structuredQuery }) });
    if (!res.ok) throw new Error(`Firestore query ${collectionId}: ${res.status} ${await res.text()}`);
    const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, FsValue> } }[];
    return rows.filter((r) => r.document).map((r) => this.toDoc<T>(r.document!));
  }

  /** Reads many documents in one request (documents:batchGet). Missing ones are left out. */
  async getMany<T = Record<string, unknown>>(paths: string[]): Promise<FsDoc<T>[]> {
    if (!paths.length) return [];
    const res = await this.req(`${this.base}:batchGet`, {
      method: 'POST',
      body: JSON.stringify({ documents: paths.map((p) => `${this.root}/${p}`) }),
    });
    if (!res.ok) throw new Error(`Firestore batchGet: ${res.status} ${await res.text()}`);
    const rows = (await res.json()) as { found?: RawDoc }[];
    return rows.filter((r) => r.found).map((r) => this.toDoc<T>(r.found!));
  }

  /**
   * Writes many documents atomically in one request (documents:commit, at most 500 writes).
   * Without `mask` a write replaces the document; with `mask` only those field paths change
   * (e.g. `weather.risk`), and `mustExist` makes the write fail if the document is missing.
   * `updateTime` makes it fail unless the document is unchanged since that read (optimistic
   * locking: the loser gets `PreconditionFailed`).
   */
  async commit(writes: { path: string; data: Record<string, unknown>; mask?: string[]; mustExist?: boolean; updateTime?: string }[]): Promise<void> {
    if (!writes.length) return;
    if (writes.length > 500) throw new Error('Firestore commit: at most 500 writes');
    const res = await this.req(`${this.base}:commit`, {
      method: 'POST',
      body: JSON.stringify({
        writes: writes.map((w) => ({
          update: { name: `${this.root}/${w.path}`, fields: encodeFields(w.data) },
          ...(w.mask ? { updateMask: { fieldPaths: w.mask } } : {}),
          ...(w.updateTime ? { currentDocument: { updateTime: w.updateTime } } : w.mustExist ? { currentDocument: { exists: true } } : {}),
        })),
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      if (res.status === 400 || res.status === 409) {
        if (/FAILED_PRECONDITION|ABORTED|does not match|stale|precondition/i.test(text)) throw new PreconditionFailed(text.slice(0, 200));
      }
      throw new Error(`Firestore commit: ${res.status} ${text}`);
    }
  }

  /** Lists document ids in a collection (for the deletion job). */
  async listIds(collectionPath: string, pageSize = 300): Promise<string[]> {
    const ids: string[] = [];
    let pageToken = '';
    do {
      const qs = new URLSearchParams({ pageSize: String(pageSize), 'mask.fieldPaths': '__name__' });
      if (pageToken) qs.set('pageToken', pageToken);
      const res = await this.req(`${this.base}/${collectionPath}?${qs}`);
      if (!res.ok) throw new Error(`Firestore list ${collectionPath}: ${res.status}`);
      const body = (await res.json()) as { documents?: { name: string }[]; nextPageToken?: string };
      for (const d of body.documents ?? []) ids.push(d.name.split('/').pop()!);
      pageToken = body.nextPageToken ?? '';
    } while (pageToken);
    return ids;
  }
}

export type { Json };
