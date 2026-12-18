const lastRefreshKey = 'flowerlink.lastBrowserCheck';
const checkMessage = 'サーバーのブラウザ確認が必要です。別のタブでゲームのトップを開き、この画面に戻って再度お試しください。';

// タイトルまでの読み取り処理だけで使用する。失敗時に繰り返しページを開かない。
function refreshAtStartup(): void {
  if (window.location.hostname !== 'flowerlink.42web.io') return;
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage.getItem(lastRefreshKey));
    if (now - last < 120_000) return;
    window.sessionStorage.setItem(lastRefreshKey, String(now));
    window.location.reload();
  } catch { /* ストレージが使えない場合は手動での再確認を案内する。 */ }
}

/** PHP の JSON と、ホスト側が HTTP 200 で返す確認ページを区別する。 */
export async function readPhpResponse<T extends object>(
  response: Response,
  phase: 'startup' | 'normal' = 'normal',
): Promise<T> {
  const text = (await response.text()).trimStart();
  if (text.startsWith('<') && /<script\b[^>]*\bsrc=["']\/aes\.js["']/i.test(text)) {
    if (phase === 'startup') refreshAtStartup();
    throw new Error(checkMessage);
  }
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { value = null; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('サーバーから正しい応答が届きませんでした。時間をおいてもう一度お試しください。');
  }
  return value as T;
}
