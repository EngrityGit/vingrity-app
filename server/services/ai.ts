import { getSetting, setSetting } from '../lib/settings';
import { decrypt, encrypt } from '../lib/secret';

export type ProviderId = 'anthropic' | 'openai' | 'gemini';

export const PROVIDERS: Record<ProviderId, { label: string; envKey: string; defaultModel: string }> = {
  anthropic: { label: 'Claude (Anthropic)', envKey: 'ANTHROPIC_API_KEY', defaultModel: 'claude-sonnet-4-5' },
  openai:    { label: 'OpenAI',             envKey: 'OPENAI_API_KEY',    defaultModel: 'gpt-4.1' },
  gemini:    { label: 'Gemini (Google)',    envKey: 'GEMINI_API_KEY',    defaultModel: 'gemini-2.5-pro' },
};

interface StoredProvider { enabled?: boolean; model?: string; apiKeyEnc?: string }
interface StoredAi { default?: ProviderId; providers?: Partial<Record<ProviderId, StoredProvider>> }

const load = (): Promise<StoredAi> => getSetting<StoredAi>('ai', {});

function resolve(id: ProviderId, cfg: StoredAi) {
  const s = cfg.providers?.[id] || {};
  let key = '';
  try { if (s.apiKeyEnc) key = decrypt(s.apiKeyEnc); } catch { key = ''; }
  if (!key) key = process.env[PROVIDERS[id].envKey] || '';
  return { key, model: s.model || PROVIDERS[id].defaultModel, enabled: s.enabled !== false && !!key };
}

export async function adminView() {
  const cfg = await load();
  return {
    default: cfg.default || 'anthropic',
    providers: (Object.keys(PROVIDERS) as ProviderId[]).map(id => {
      const r = resolve(id, cfg);
      const stored = !!cfg.providers?.[id]?.apiKeyEnc;
      return { id, label: PROVIDERS[id].label, model: r.model, enabled: cfg.providers?.[id]?.enabled !== false, hasKey: !!r.key,
        keySource: stored ? 'saved' : r.key ? 'environment' : 'none', defaultModel: PROVIDERS[id].defaultModel };
    }),
  };
}

export async function available() {
  const cfg = await load();
  const list = (Object.keys(PROVIDERS) as ProviderId[]).map(id => ({ id, label: PROVIDERS[id].label, model: resolve(id, cfg).model, ready: resolve(id, cfg).enabled }))
    .filter(p => p.ready);
  const def = list.find(p => p.id === cfg.default)?.id || list[0]?.id || null;
  return { providers: list, default: def };
}

export async function saveAdmin(body: { default?: ProviderId; providers?: Record<string, { enabled?: boolean; model?: string; apiKey?: string; clearKey?: boolean }> }) {
  const cfg = await load();
  cfg.providers = cfg.providers || {};
  for (const id of Object.keys(PROVIDERS) as ProviderId[]) {
    const incoming = body.providers?.[id];
    if (!incoming) continue;
    const cur = cfg.providers[id] || {};
    if (typeof incoming.enabled === 'boolean') cur.enabled = incoming.enabled;
    if (typeof incoming.model === 'string') cur.model = incoming.model.trim() || undefined;
    if (incoming.clearKey) cur.apiKeyEnc = undefined;
    else if (incoming.apiKey && incoming.apiKey.trim()) cur.apiKeyEnc = encrypt(incoming.apiKey.trim());
    cfg.providers[id] = cur;
  }
  if (body.default && PROVIDERS[body.default]) cfg.default = body.default;
  await setSetting('ai', cfg);
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 90_000);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    const text = await r.text();
    let json: any; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    if (!r.ok) {
      const msg = json?.error?.message || json?.error || json?.raw || `HTTP ${r.status}`;
      throw new Error(`${typeof msg === 'string' ? msg : JSON.stringify(msg)}`.slice(0, 300));
    }
    return json;
  } catch (e: any) {
    if (e.name === 'AbortError') throw new Error('The AI provider took too long to respond');
    throw e;
  } finally { clearTimeout(timer); }
}

export async function complete(provider: ProviderId | undefined, system: string, user: string, opts: { json?: boolean; maxTokens?: number } = {}) {
  const cfg = await load();
  const av = await available();
  const id = (provider && resolve(provider, cfg).enabled ? provider : av.default) as ProviderId | null;
  if (!id) throw new Error('No AI provider is set up yet. An administrator can add an API key under Settings → AI.');
  const { key, model } = resolve(id, cfg);
  const max = opts.maxTokens ?? 1800;
  let text = '';

  if (id === 'anthropic') {
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      { model, max_tokens: max, system, messages: [{ role: 'user', content: user }] });
    text = (j.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
  } else if (id === 'openai') {
    const j = await post('https://api.openai.com/v1/chat/completions', { Authorization: `Bearer ${key}` },
      { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(opts.json ? { response_format: { type: 'json_object' } } : {}) });
    text = j.choices?.[0]?.message?.content || '';
  } else {
    const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': key },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: max, ...(opts.json ? { responseMimeType: 'application/json' } : {}) } });
    text = (j.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
  }
  if (!text.trim()) throw new Error('The AI provider returned an empty answer. Please try again.');
  return { text: text.trim(), provider: id, model };
}

export function parseJson<T = any>(text: string): T {
  const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(cleaned); } catch {
    const s = cleaned.indexOf('{'), e = cleaned.lastIndexOf('}');
    if (s >= 0 && e > s) return JSON.parse(cleaned.slice(s, e + 1));
    throw new Error('Could not read the AI response');
  }
}
