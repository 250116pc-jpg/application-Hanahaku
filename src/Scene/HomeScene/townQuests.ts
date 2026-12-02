export type TownQuestState = { petals: boolean; found: string[]; restored: boolean; delivery: boolean; delivered: boolean; keepsakes: string[] }
const fresh = (): TownQuestState => ({ petals: false, found: [], restored: false, delivery: false, delivered: false, keepsakes: [] })
export const petalPlaces = ['plaza', 'market', 'avenue'] as const
export function townQuestKey(): string {
  try { return 'hanahakuTownQuests:' + (JSON.parse(localStorage.getItem('hanahakuCurrentUser') ?? 'null')?.id ?? 'guest') }
  catch { return 'hanahakuTownQuests:guest' }
}
export function readTownQuests(): TownQuestState {
  try {
    const raw = JSON.parse(localStorage.getItem(townQuestKey()) ?? 'null')
    if (!raw) return fresh()
    return { petals: raw.petals === true, restored: raw.restored === true, delivery: raw.delivery === true, delivered: raw.delivered === true,
      found: petalPlaces.filter(id => Array.isArray(raw.found) && raw.found.includes(id)),
      keepsakes: ['花時計のしおり', '旅人のお守り'].filter(id => Array.isArray(raw.keepsakes) && raw.keepsakes.includes(id)) }
  } catch { return fresh() }
}
/** Commit the complete transition at once, so rewards cannot be claimed twice. */
export function advanceTownQuest(state: TownQuestState, action: string): TownQuestState {
  const next: TownQuestState = { ...state, found: [...state.found], keepsakes: [...state.keepsakes] }
  if (action === 'accept-petals') next.petals = true
  if (action.startsWith('find:') && next.petals && !next.restored) {
    const id = action.slice(5)
    if (petalPlaces.some(place => place === id) && !next.found.includes(id)) next.found.push(id)
  }
  if (action === 'restore' && next.petals && next.found.length === 3 && !next.restored) {
    next.restored = true; next.keepsakes.push('花時計のしおり')
  }
  if (action === 'accept-delivery') next.delivery = true
  if (action === 'deliver' && next.delivery && !next.delivered) {
    next.delivered = true; next.keepsakes.push('旅人のお守り')
  }
  return next
}
export function townQuestObjective(state: TownQuestState): string {
  if (state.petals && !state.restored) return state.found.length === 3 ? '広場の司祭少女に花びらを届けよう' : `花時計の落とし物 ${state.found.length}/3｜広場・商店街・大通り`
  if (state.delivery && !state.delivered) return '城門のみおに香り袋を届けよう'
  return state.restored && state.delivered ? '街の依頼をすべて達成！' : '広場と商店街の「！」に話しかけよう'
}
