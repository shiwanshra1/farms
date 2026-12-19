/** C24 translations: which keys each language pack is missing or has extra, compared with English. Pure. */
export type Pack = { [k: string]: string | Pack };

export function flatKeys(p: Pack, prefix = ''): string[] {
  return Object.entries(p).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : flatKeys(v, `${prefix}${k}.`)));
}

export interface PackReport { lang: string; total: number; missing: string[]; extra: string[]; same: string[] }

/** Missing (in English, not here), extra (here, not in English), and same text as English (maybe untranslated). */
export function compare(lang: string, base: Pack, pack: Pack): PackReport {
  const b = new Set(flatKeys(base));
  const keys = flatKeys(pack);
  const k = new Set(keys);
  const get = (p: Pack, key: string): string | undefined => {
    let cur: string | Pack | undefined = p;
    for (const part of key.split('.')) cur = typeof cur === 'object' && cur ? cur[part] : undefined;
    return typeof cur === 'string' ? cur : undefined;
  };
  return {
    lang,
    total: b.size,
    missing: [...b].filter((x) => !k.has(x)),
    extra: keys.filter((x) => !b.has(x)),
    same: keys.filter((x) => b.has(x) && /[A-Za-z]{3}/.test(get(pack, x) ?? '') && get(pack, x) === get(base, x)),
  };
}
