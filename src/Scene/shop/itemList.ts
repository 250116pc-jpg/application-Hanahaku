/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
import Phaser from 'phaser';
import { keyboardAction } from '../../utils/ui/keyboard-action';
import { getShopItemImageKey } from './assets';
import { shopPanel, shopText, fitShopText } from './ui';
import type { ShopItem } from './types';

export const SHOP_LIST_BOUNDS = { x: 52, y: 248, width: 512, height: 416 };
export const SHOP_FILTERS = [
  { id: 'all', label: 'すべての商品' }, { id: 'nutrient', label: '栄養剤' },
  { id: 'seed', label: '属性の種' }, { id: 'other', label: 'その他' },
  { id: 'owned', label: '所持している商品' }, { id: 'unowned', label: '未所持の商品' },
] as const;
export const SHOP_SORTS = [
  { id: 'standard', label: '標準順' }, { id: 'priceAsc', label: '価格の安い順' },
  { id: 'priceDesc', label: '価格の高い順' }, { id: 'name', label: '名前順' },
  { id: 'owned', label: '所持数の多い順' },
] as const;
export type ShopFilter = typeof SHOP_FILTERS[number]['id'];
export type ShopSort = typeof SHOP_SORTS[number]['id'];

/* 表示する商品だけを取り出して並べる。
 * カタログや価格を変更せず、新しい配列で表示順を管理する。
 */
export function getVisibleShopItems(items: ShopItem[], filter: ShopFilter, sort: ShopSort): ShopItem[] {
  const result = items.filter(item => {
    const nutrient = item.name.startsWith('栄養剤');
    const seed = item.name.endsWith('の種');
    switch (filter) {
      case 'nutrient': return nutrient;
      case 'seed': return seed;
      case 'other': return !nutrient && !seed;
      case 'owned': return (item.count ?? 0) > 0;
      case 'unowned': return (item.count ?? 0) === 0;
      default: return true;
    }
  });
  if (sort !== 'standard') result.sort((a, b) => {
    switch (sort) {
      case 'priceAsc': return a.price - b.price || a.id - b.id;
      case 'priceDesc': return b.price - a.price || a.id - b.id;
      case 'name': return a.name.localeCompare(b.name, 'ja') || a.id - b.id;
      case 'owned': return (b.count ?? 0) - (a.count ?? 0) || a.id - b.id;
      default: return 0;
    }
  });
  return result;
}

export function getMaxShopScroll(count: number): number {
  return Math.max(0, Math.ceil(count / 3) * 180 - 14 - SHOP_LIST_BOUNDS.height);
}

/* 3列の商品カードを作る。クリックは指を離したときに確定する。
 * スワイプ中や一覧の表示範囲外では、商品を選択しない。
 */
export function createShopItemList(scene: Phaser.Scene, container: Phaser.GameObjects.Container,
  items: ShopItem[], selectedId: number | undefined,
  canSelect: (pointer?: Phaser.Input.Pointer) => boolean, onSelect: (item: ShopItem) => void): void {
  container.removeAll(true);
  if (!items.length) {
    shopText(scene, container, 308, 440, '該当する商品はありません', 22);
    return;
  }
  items.forEach((item, index) => {
    const x = 136 + (index % 3) * 168;
    const y = 331 + Math.floor(index / 3) * 180;
    const card = scene.add.container(x, y);
    card.setData('shopItemId', item.id);
    container.add(card);
    shopPanel(scene, card, -77, -83, 154, 166, true);
    const outline = scene.add.rectangle(0, 0, 150, 162).setStrokeStyle(2, 0xf5b82e).setVisible(item.id === selectedId);
    card.add(outline);
    card.setData('selection', outline);
    const image = scene.add.image(0, -42, getShopItemImageKey(item.id), 'product');
    image.setScale(Math.min(61 / image.width, 61 / image.height));
    card.add(image);
    shopText(scene, card, 0, 11, item.name, 18);
    shopText(scene, card, 0, 37, `${item.price.toLocaleString()} G`, 19, '#75401c');
    card.add(scene.add.rectangle(0, 53, 116, 1, 0xcba567, 0.7));
    fitShopText(shopText(scene, card, 0, 66, `所持数  ${item.count ?? 0}`, 16, '#3e5443'), 128, 16);
    const hit = scene.add.zone(0, 0, 154, 166);
    card.add(hit);
    // 描画マスクの外にあるカードは、入力判定の段階でも除外する。
    hit.setInteractive(new Phaser.Geom.Rectangle(0, 0, 154, 166),
      (area: Phaser.Geom.Rectangle, localX: number, localY: number) => {
        const screenY = y + container.y + localY - 83;
        return area.contains(localX, localY) && screenY >= SHOP_LIST_BOUNDS.y && screenY <= SHOP_LIST_BOUNDS.y + SHOP_LIST_BOUNDS.height;
      });
    hit.input!.cursor = 'pointer';
    hit.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.getDistance() <= 10 && canSelect(pointer)) onSelect(item);
    });
    keyboardAction(scene, hit, `${item.name}を選択`, () => onSelect(item), () => canSelect() && y + container.y >= SHOP_LIST_BOUNDS.y && y + container.y <= SHOP_LIST_BOUNDS.y + SHOP_LIST_BOUNDS.height);
  });
}
