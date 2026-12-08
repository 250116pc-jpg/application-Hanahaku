/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
import Phaser from 'phaser';
import { SHOP_BACKGROUND_KEY } from './assets';
import { shopPanel, shopText } from './ui';

/* 背景と、一覧・詳細の二つのカードを配置する。
 * 商品や店主は別に重ね、一覧だけをスクロールさせる。
 */
export function createShopBackground(scene: Phaser.Scene, root: Phaser.GameObjects.Container): void {
  root.add(scene.add.image(640, 360, SHOP_BACKGROUND_KEY).setDisplaySize(1280, 720));
  shopPanel(scene, root, 24, 130, 566, 556);
  shopPanel(scene, root, 604, 130, 292, 556);
  shopText(scene, root, 143, 171, '商品一覧', 28);
  shopText(scene, root, 750, 171, '商品詳細', 28);
  shopText(scene, root, 640, 51, '花屋の道具店', 43, '#fff4da');
  root.add(scene.add.image(640, 96, 'shop-ornament', 'wood').setDisplaySize(400, 30));
}
