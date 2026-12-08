/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082
 * 氏名：武田優人
 * ================================== */
import Phaser from 'phaser';
import { getShopItemImageKey } from './assets';
import { createImageButton } from '../../utils/ui/image-button';
import { smoothText } from '../../utils/ui/display-quality';
import { getMenuButtonDimensions } from '../../display/MenuButtonLayout';
import type { ShopItem } from './types';

export const SHOP_INK = '#102940';
const FONT = '"Yu Mincho", "Hiragino Mincho ProN", serif';

/* ショップ内の文字とカードを共通化する。
 * 座標と大きさは1280×720を基準に指定する。
 */
export function shopText(scene: Phaser.Scene, parent: Phaser.GameObjects.Container,
  x: number, y: number, value: string, size = 20, color = SHOP_INK) {
  const text = smoothText(scene.add.text(x, y, value, {
    fontFamily: FONT, fontSize: size, color, fontStyle: 'bold', padding: { top: 3, bottom: 3 },
  }).setOrigin(0.5));
  parent.add(text);
  return text;
}

/* 桁数が増えた文字だけ、枠の幅に合わせて文字サイズを調整する。
 * 通常の所持金や所持数は、指定した文字サイズのまま表示する。
 */
export function fitShopText(text: Phaser.GameObjects.Text, width: number, fontSize: number) {
  text.setFontSize(fontSize);
  if (text.width > width) text.setFontSize(Math.floor(fontSize * width / text.width));
  return text;
}

export function shopPanel(scene: Phaser.Scene, parent: Phaser.GameObjects.Container,
  x: number, y: number, width: number, height: number, card = false) {
  const image = scene.add.nineslice(x + width / 2, y + height / 2,
    card ? 'shop-card-ui' : 'shop-panel-ui', undefined, width, height,
    card ? 18 : 30, card ? 18 : 30, card ? 18 : 30, card ? 18 : 30);
  parent.add(image);
  return image;
}

export function shopButton(scene: Phaser.Scene, parent: Phaser.GameObjects.Container,
  x: number, y: number, width: number, height: number, label: string,
  id: string, action: () => void, primary = false, allowed: () => boolean = () => true) {
  // 拡大設定でも、隣の選択肢との間隔を残せる高さに収める。
  const dimensions = getMenuButtonDimensions(width, height, Math.min(60, height + 4));
  const fontSize = (height > 50 ? 27 : 19) * dimensions.fontScale;
  const button = createImageButton(scene, {
    parent, x, y, width: dimensions.width, height: dimensions.height, texture: primary ? 'shop-primary' : 'shop-button', frame: 'wood',
    label, layoutId: `ShopScene.${id}`, hoverTint: 0xffdda5, canActivate: allowed, onClick: action,
    textStyle: { fontFamily: FONT, fontSize,
      color: '#fff6df', fontStyle: 'bold', padding: { top: 4, bottom: 4 } },
  });
  fitShopText(button.label, dimensions.width - 24, fontSize);
  return button;
}

/* 元画像の透明な余白を除き、伸縮するカード用の小さなテクスチャを用意する。
 * 元の画像ファイルは加工せず、他の画面と別のテクスチャを使う。
 */
export function prepareShopTextures(scene: Phaser.Scene, items: readonly ShopItem[]): void {
  for (const [source, key, width, height] of [
    ['shop-panel-source', 'shop-panel-ui', 384, 256],
    ['shop-panel-source', 'shop-card-ui', 192, 192],
  ] as const) {
    if (scene.textures.exists(key)) continue;
    const texture = scene.textures.createCanvas(key, width, height);
    if (texture) {
      texture.context.drawImage(scene.textures.get(source).getSourceImage() as HTMLImageElement, 0, 0, width, height);
      texture.refresh();
    }
  }
  // アイテム画像は透明部分が広いので、表示用フレームだけを切り出す。
  // 元のテクスチャと画像URLは変えず、育成・バッグの表示には影響させない。
  for (const key of new Set(items.map(item => getShopItemImageKey(item.id)))) {
    const texture = scene.textures.get(key);
    if (texture.has('product')) continue;
    const source = texture.getSourceImage() as HTMLImageElement;
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(source, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      if (pixels[(y * canvas.width + x) * 4 + 3] < 20) continue;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    if (right >= left && bottom >= top) texture.add('product', 0, left, top, right - left + 1, bottom - top + 1);
  }
  const frames = [
    ['shop-button', 297, 155, 1428, 451],
    ['shop-primary', 9, 102, 2154, 492],
    ['shop-ornament', 0, 260, 2172, 200],
  ] as const;
  for (const [key, x, y, width, height] of frames) {
    const texture = scene.textures.get(key);
    if (!texture.has('wood')) texture.add('wood', 0, x, y, width, height);
  }
}
