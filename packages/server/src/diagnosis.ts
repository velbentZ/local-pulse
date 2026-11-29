import type { DiagnosisResult } from '@localpulse/shared';

export type DiagnosisConfig = { endpoint: string; model: string; apiKey?: string };

const standardMethods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'TRACE']);
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const maxProviderBytes = 64 * 1024;
const maxAdviceChars = 8000;

export function diagnosisFromEnvironment(env: Readonly<Record<string, string | undefined>>): DiagnosisConfig | undefined {
  const model = env.LOCALPULSE_AI_MODEL?.trim();
  const base = env.LOCALPULSE_AI_BASE_URL?.trim();
  if (!model || !base) return undefined;
  try {
    const url = new URL(base);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && localHosts.has(url.hostname))) return undefined;
    if (url.username || url.password || url.href.includes('?') || url.href.includes('#')) return undefined;
    url.pathname = url.pathname.replace(/\/+$/, '') + '/chat/completions';
    const apiKey = env.LOCALPULSE_AI_API_KEY?.trim();
    return { endpoint: url.href, model, ...(apiKey ? { apiKey } : {}) };
  } catch { return undefined; }
}

export function diagnosisContext(method: string, status: number) {
  if (!Number.isInteger(status) || status < 400 || status > 599) return undefined;
  return { method: standardMethods.has(method) ? method : 'OTHER', status };
}

async function providerText(response: Response): Promise<string> {
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Provider rejected request');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing provider response');
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxProviderBytes) throw new Error('Provider response too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const result: unknown = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
  const text = (result as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new Error('Missing provider advice');
  return text.trim();
}

export async function diagnoseFailure(
  config: DiagnosisConfig | undefined, method: string, status: number, signal: AbortSignal,
): Promise<DiagnosisResult | undefined> {
  const context = diagnosisContext(method, status);
  if (!context) return undefined;
  if (!config) return { kind: 'not_configured' };
  try {
    const response = await fetch(config.endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: 'Bearer ' + config.apiKey } : {}),
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: 'Give concise, general troubleshooting steps for the supplied HTTP method and error status. State that request details are unavailable and avoid assuming a specific cause. Return plain text.' },
          { role: 'user', content: JSON.stringify(context) },
        ],
      }),
    });
    const text = await providerText(response);
    if (config.apiKey && text.includes(config.apiKey)) return { kind: 'unavailable' };
    return { kind: 'advice', text: text.slice(0, maxAdviceChars) };
  } catch {
    return { kind: 'unavailable' };
  }
}
