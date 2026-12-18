import { readPhpResponse } from './PhpResponse';
import { getPhpBaseUrl } from './PhpBaseUrl';
let generation = 0;
let account: number | null = null;
let playId = '';
let ready = false;
let pending: Promise<string> | undefined;
export function resetPlaySession(): void { generation++; account = null; playId = ''; ready = false; pending = undefined; }
export function currentPlayAccount(): number | null {
  try { const id = JSON.parse(localStorage.getItem('hanahakuCurrentUser') ?? 'null')?.id; return Number.isSafeInteger(id) && id > 0 ? id : null; } catch { return null; }
}
export function currentFormationForSave(): Array<number | null> | undefined {
  try { const value = JSON.parse(localStorage.getItem('hanahaku.formation.v3:' + currentPlayAccount()) ?? 'null'); return Array.isArray(value) && value.length === 4 ? value : undefined; } catch { return undefined; }
}
/** ページを開くたびに確定セーブを復元。同じページのAPIは同じ識別子を使う。 */
export function ensurePlaySession(): Promise<string> {
  const id = currentPlayAccount();
  if (id === null) return Promise.resolve('');
  if (account !== id) { resetPlaySession(); account = id; }
  if (ready) return Promise.resolve(playId);
  if (pending) return pending;
  if (!playId) playId = Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
  const token = playId, version = generation;
  pending = (async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(getPhpBaseUrl() + '/stage/play-session.php', {
        method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedAccountId: id, playSessionId: token, formation: currentFormationForSave() }), signal: controller.signal,
      });
      const result = await readPhpResponse<{ ok?: boolean; error?: string; accountId?: number; playSessionId?: string; formation?: unknown }>(response);
      if (!response.ok || !result.ok) throw new Error(result.error ?? '保存済みの状態を読み込めませんでした。');
      if (version !== generation || currentPlayAccount() !== id || result.accountId !== id || result.playSessionId !== token) throw new Error('アカウントが切り替わりました。');
      if (Array.isArray(result.formation) && result.formation.length === 4) {
        try { localStorage.setItem('hanahaku.formation.v3:' + id, JSON.stringify(result.formation)); } catch { /* DB側の編成は出撃時にも検証する。 */ }
      }
      ready = true;
      return token;
    } finally { window.clearTimeout(timeout); if (version === generation) pending = undefined; }
  })();
  return pending;
}
