import { readPhpResponse } from '../../auth/PhpResponse';
import defaults from '../../../php/town/defaults.json'
import { getPhpBaseUrl } from '../../auth/PhpBaseUrl'
import type { TownAreaId } from './townAreas'
export type TownNpcId = 'priest' | 'marietta' | 'mio'
export interface TownContent {
  version: number
  npcs: Record<TownNpcId, { name: string; area: TownAreaId; x: number; height: number; asset: TownNpcId; portraitHeight: number; journalRole?: string; journalDescription?: string }>
  quests: Record<'petals' | 'delivery', { title: string; reward: string }>
  pickups: Record<'plaza' | 'market' | 'avenue', number>
  messages: Record<string, { speaker: string; text: string; choice?: string }>
}
let content = defaults as TownContent
export function getTownContent(): TownContent { return content }
export async function loadTownContent(): Promise<void> {
  try {
    const response = await fetch(`${getPhpBaseUrl()}/town-content.php`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
    if (!response.ok) return
    const result = await readPhpResponse<{ ok?: boolean; content?: TownContent }>(response)
    if (result.ok && result.content?.version === 1) content = result.content
  } catch { /* Offline play uses bundled defaults. */ }
}
