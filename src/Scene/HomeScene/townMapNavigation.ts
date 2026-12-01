/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250116
 * 氏名：武田優人、中村伊安
 * ================================== */
import Phaser from 'phaser'
import { transitionWithLoading } from '../../utils/ui/scene-loading'
import type { TownAreaId } from './townAreas'

/* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
 * 処理内容 : ホームへ戻って町マップを開く
 * ================================== */
export function navigateToTownMap(scene: Phaser.Scene): void {
  scene.registry.set('home-open-town-map', true)
  transitionWithLoading(scene, 'HomeScene')
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 指定した町エリアの施設入口付近へ戻る
 * ================================== */
export function navigateToTownOutdoor(
  scene: Phaser.Scene,
  area: TownAreaId,
  position: number,
): void {
  scene.registry.set('home-town-area', area)
  scene.registry.set('home-town-x-' + area, position)
  scene.registry.set('home-open-town-map', false)
  transitionWithLoading(scene, 'HomeScene')
}
