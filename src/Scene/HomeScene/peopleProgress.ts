import { requestPhpJson } from '../../auth/PhpApi'
import type { TownNpcId } from './townContent'
const ids: TownNpcId[] = ['priest', 'marietta', 'mio']
function userKey(): string {
  try { return 'hanahakuMetPeople:' + (JSON.parse(localStorage.getItem('hanahakuCurrentUser') ?? 'null')?.id ?? 'guest') }
  catch { return 'hanahakuMetPeople:guest' }
}
export function readMetPeople(): TownNpcId[] {
  try { const value = JSON.parse(localStorage.getItem(userKey()) ?? '[]'); return ids.filter(id => Array.isArray(value) && value.includes(id)) }
  catch { return [] }
}
export async function syncMetPeople(extra: TownNpcId[] = []): Promise<void> {
  const key = userKey()
  if (key.endsWith(':guest')) return
  const result = await requestPhpJson<{ok: true; met: TownNpcId[]}>('town/people.php', {body: {met: [...new Set([...readMetPeople(), ...extra])]}})
  if (key !== userKey()) return
  localStorage.setItem(key, JSON.stringify([...new Set([...result.met, ...readMetPeople()])]))
}
export function recordTownConversation(id: TownNpcId): void {
  try { localStorage.setItem(userKey(), JSON.stringify([...new Set([...readMetPeople(), id])])) } catch { /* DB保存は次回の会話でも再試行できる。 */ }
  void syncMetPeople([id]).catch(() => { /* 端末記録は図鑑を開いたときに再同期する。 */ })
}
