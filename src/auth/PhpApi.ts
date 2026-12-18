import { readPhpResponse } from './PhpResponse';
import { currentPlayAccount, currentFormationForSave, ensurePlaySession } from './PlaySession';
import { getPhpBaseUrl } from './PhpBaseUrl';

export type PhpApiOptions = {
  body?: Record<string, unknown>;
  signal?: AbortSignal;
  timeoutMs?: number;
  cache?: RequestCache;
  defaultError?: string;
};

export type PhpApiEnvelope = {
  ok?: boolean;
  error?: string;
};

export async function requestPhpJson<T extends PhpApiEnvelope>(
  endpoint: string,
  options: PhpApiOptions = {}
): Promise<T> {
  const protectedRequest = /^(stage|shop|flower|skill|town)\//.test(endpoint.replace(/^\/+/, ''));
  const account = currentPlayAccount();
  const playSessionId = protectedRequest ? await ensurePlaySession() : '';
  if (protectedRequest && currentPlayAccount() !== account) throw new Error('アカウントが切り替わりました。');
  const body: Record<string, unknown> = { ...options.body };
  if (playSessionId) {
    body.playSessionId = playSessionId;
    body.expectedAccountId ??= account;
    if (endpoint.replace(/^\/+/, '') === 'stage/savepoint.php') body.formation ??= currentFormationForSave();
  }
  const controller = new AbortController();
  const abortFromParent = (): void => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', abortFromParent, { once: true });
  }
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const response = await fetch(`${getPhpBaseUrl()}/${endpoint.replace(/^\/+/, '')}`, {
      method: 'POST',
      credentials: 'include',
      cache: options.cache ?? 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const result = await readPhpResponse<T>(response);
    if (!response.ok || !result || typeof result !== 'object' || result.ok !== true) {
      throw new Error(
        result && typeof result.error === 'string'
          ? result.error
          : options.defaultError ?? 'サーバーに接続できません。'
      );
    }
    return result as T;
  } finally {
    window.clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abortFromParent);
  }
}
