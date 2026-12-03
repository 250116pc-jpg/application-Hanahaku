export type TownAreaId = 'atelier' | 'plaza' | 'market' | 'avenue' | 'gate'
export interface TownExit { label: string; area?: TownAreaId; scene?: string }
export interface VillageStop {
  x: number; door: number; key: string; label: string; width: number
  notice?: string; scene?: string; area?: TownAreaId; prop?: 'workbench' | 'bookshelf'
}
export interface TownArea {
  id: TownAreaId; name: string; description: string; width: number; spawn: number
  walkBounds?: { min: number; max: number }
  background: 'bg1' | 'bg2' | 'bg3' | 'bg4'
  mapX: number; mapY: number
  exits: { left?: TownExit; right?: TownExit; branch?: TownExit }
  stops: VillageStop[]; mapDestinations: TownMapDestination[]
}
export interface TownMapDestination {
  label: string; kind: 'facility' | 'outdoor'; scene?: string; area?: TownAreaId; notice?: string; x?: number
}
export const townAreas: Record<TownAreaId, TownArea> = {
  atelier: {
    id: 'atelier', name: '家', description: '花の編成と旅の記録。右の出口から広場へ。',
    width: 1280, spawn: 640, walkBounds: { min: 220, max: 1060 }, background: 'bg1', mapX: 190, mapY: 430,
    exits: { right: { label: '広場へ', area: 'plaza' } },
    mapDestinations: [
      { label: '編成', kind: 'facility', scene: 'FormScene', x: 440 },
      { label: '図鑑', kind: 'facility', scene: 'EncyclopediaScene', x: 790 },
      { label: '家に戻る', kind: 'outdoor', area: 'atelier', x: 650 },
    ],
    stops: [
      { x: 440, door: 440, key: '', label: '編成', width: 110, scene: 'FormScene', prop: 'workbench' },
      { x: 790, door: 790, key: '', label: '図鑑', width: 110, scene: 'EncyclopediaScene', prop: 'bookshelf' },
    ],
  },
  plaza: {
    id: 'plaza', name: '花時計の広場', description: '家・商店街・大通りへつながる、街の中心。',
    width: 1280, spawn: 640, background: 'bg1', mapX: 450, mapY: 370,
    exits: { left: { label: '家へ', area: 'atelier' }, right: { label: '商店街へ', area: 'market' }, branch: { label: '大通りへの小道', area: 'avenue' } },
    mapDestinations: [{ label: '広場へ', kind: 'outdoor', area: 'plaza', x: 640 }],
    stops: [{ x: 360, door: 360, key: '', label: 'クエスト掲示板', width: 180, notice: '広場の司祭少女と商店街のマリエッタから依頼を受けられます。' }],
  },
  market: {
    id: 'market', name: '木漏れ日の商店街', description: 'ショップと育成の店が並ぶ、冒険支度の通り。',
    width: 1600, spawn: 800, background: 'bg2', mapX: 690, mapY: 205,
    exits: { left: { label: '広場へ', area: 'plaza' }, right: { label: '大通りへ', area: 'avenue' } },
    mapDestinations: [
      { label: 'ショップ', kind: 'facility', scene: 'ShopScene', x: 530 },
      { label: '育成', kind: 'facility', scene: 'TrainingScene', x: 1195 },
      { label: '商店街へ', kind: 'outdoor', area: 'market', x: 800 },
    ],
    stops: [
      { x: 430, door: 530, key: 'home-house2', label: 'ショップ', width: 480, scene: 'ShopScene' },
      { x: 1080, door: 1195, key: 'home-house1', label: '育成', width: 530, scene: 'TrainingScene' },
    ],
  },
  avenue: {
    id: 'avenue', name: '風の大通り', description: '商店街・広場・城門へ。広場への小道は通りの中央。',
    width: 1280, spawn: 640, background: 'bg3', mapX: 870, mapY: 370,
    exits: { left: { label: '商店街へ', area: 'market' }, right: { label: '城門へ', area: 'gate' }, branch: { label: '広場への小道', area: 'plaza' } },
    mapDestinations: [{ label: '大通りへ', kind: 'outdoor', area: 'avenue', x: 640 }],
    stops: [],
  },
  gate: {
    id: 'gate', name: '旅立ちの城門', description: '左は大通り。右の門を抜けて冒険へ。',
    width: 1280, spawn: 640, background: 'bg4', mapX: 1100, mapY: 320,
    exits: { left: { label: '大通りへ', area: 'avenue' }, right: { label: '冒険へ', scene: 'AreaSelectScene' } },
    mapDestinations: [{ label: '冒険へ', kind: 'facility', scene: 'AreaSelectScene', x: 1120 }],
    stops: [],
  },
}
export function getTownArea(value: unknown): TownArea {
  return typeof value === 'string' && Object.hasOwn(townAreas, value) ? townAreas[value as TownAreaId] : townAreas.atelier
}
/** Enter from the edge shared with the area we just left, outside the exit prompt zone. */
export function townArrivalX(target: TownAreaId, from?: TownAreaId): number {
  const area = townAreas[target]
  if (from && area.exits.left?.area === from) return 180
  if (from && area.exits.right?.area === from) return (area.walkBounds?.max ?? area.width) - 180
  if (from && area.exits.branch?.area === from) return area.width / 2 + 180
  return area.spawn
}
