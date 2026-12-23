import type { MailProviderOptions } from '../types';

export function authHeaders(apiKey: string | undefined): Record<string, string> {
  if (!apiKey) return {};
  if (apiKey.includes(':')) return { Authorization: `Basic ${Buffer.from(apiKey).toString('base64')}` };
  return { Authorization: `Bearer ${apiKey}` };
}

/** GETs JSON from the catcher, naming the provider and path when it answers with an error. */
export async function getJson<T>(provider: string, options: MailProviderOptions, pathAndQuery: string): Promise<T> {
  const doFetch = options.fetch ?? fetch;
  const url = `${options.baseUrl.replace(/\/+$/, '')}${pathAndQuery}`;
  const response = await doFetch(url, { headers: { Accept: 'application/json', ...authHeaders(options.apiKey) } });
  if (!response.ok) throw new Error(`${provider} answered ${response.status} for GET ${pathAndQuery}`);
  return (await response.json()) as T;
}
