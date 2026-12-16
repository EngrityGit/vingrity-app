/** Converts snake_case DB rows to camelCase for the client. Free-form JSON blobs are left untouched. */
const OPAQUE = new Set(['data', 'ai_review', 'aiReview', 'details', 'config']);

export function camelize(value: any): any {
  if (Array.isArray(value)) return value.map(camelize);
  if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      const nk = k.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
      if (OPAQUE.has(k)) out[nk] = v;
      else if ((/^is_/.test(k) || k === 'must_change_password') && (v === 0 || v === 1)) out[nk] = v === 1;
      else out[nk] = camelize(v);
    }
    return out;
  }
  return value;
}
