/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250056、250116
 * 氏名：斎藤永聖、中村伊安
 * ================================== */
import Phaser from 'phaser';
import { loadDisplaySettings } from '../../display/DisplaySettings';
import { keyboardAction } from '../../utils/ui/keyboard-action';
import { getShopItemImageKey } from './assets';
import { shopButton, shopText } from './ui';
import type { ItemDetailView, ShopItem } from './types';

/* 商品の選択状態だけを受け取り、詳細と購入ボタンを更新する。
 * 購入通信や所持コインの管理はShopSceneが担当する。
 */
export function createItemDetail(scene: Phaser.Scene, root: Phaser.GameObjects.Container,
  canPurchase: () => boolean, onPurchase: (item: ShopItem) => void): ItemDetailView {
  let currentItem: ShopItem | null = null;
  let currentDescription = '';
  const image = scene.add.image(750, 260, 'shop-flower', 'product');
  root.add(image);
  const name = shopText(scene, root, 750, 344, '', 28).setAlign('center');
  root.add(scene.add.rectangle(750, 383, 244, 2, 0xb8823f, 0.8));
  const description = shopText(scene, root, 628, 406, '', 19).setOrigin(0).setLineSpacing(6);
  description.setFontFamily('"Yu Gothic", "Meiryo", sans-serif');
  const pageButton = shopText(scene, root, 750, 504, '', 15, '#567043').setInteractive({ useHandCursor: true });
  if (loadDisplaySettings().menuButtonSize === 'large') pageButton.setFontSize(17).setPadding(6, 6, 6, 6);
  let pages: string[] = [];
  let page = 0;
  const showPage = () => {
    description.setText(pages[page] ?? '');
    pageButton.setText(pages.length > 1 ? `説明 ${page + 1}/${pages.length}　次へ ›` : '');
    pageButton.setVisible(pages.length > 1);
  };
  const nextPage = () => { if (pages.length > 1) { page = (page + 1) % pages.length; showPage(); } };
  pageButton.on('pointerup', nextPage);
  keyboardAction(scene, pageButton, '商品の説明を次へ', nextPage, () => pages.length > 1);
  const price = shopText(scene, root, 628, 546, '', 25, '#75401c').setOrigin(0, 0.5);
  const count = shopText(scene, root, 628, 583, '', 19, '#3e5443').setOrigin(0, 0.5);
  const buy = shopButton(scene, root, 750, 640, 248, 58, '購入する', '購入する',
    () => { if (currentItem) onPurchase(currentItem); }, true, () => currentItem !== null && canPurchase());

  return {
    show(item: ShopItem | null) {
      const nextDescription = item ? item.description ?? '説明はありません。' : '';
      const descriptionChanged = currentItem?.id !== item?.id || currentDescription !== nextDescription;
      currentItem = item;
      currentDescription = nextDescription;
      image.setVisible(Boolean(item));
      name.setText(item?.name ?? '商品を選択してください').setFontSize(item ? 28 : 20);
      price.setText(item ? `価格  ${item.price.toLocaleString()} G` : '');
      count.setText(item ? `所持数  ${item.count ?? 0}` : '');
      if (item) {
        image.setTexture(getShopItemImageKey(item.id), 'product');
        image.setScale(Math.min(100 / image.width, 100 / image.height));
      }
      // 同じ商品の所持数だけが変わった場合は、読んでいた説明ページを残す。
      if (descriptionChanged) {
        // 日本語を文字の実幅で折り返し、長い説明も3行ずつ最後まで読めるようにする。
        const lines: string[] = [];
        let line = '';
        for (const char of Array.from(nextDescription)) {
          if (char === '\n') { lines.push(line); line = ''; continue; }
          if (line && description.context.measureText(line + char).width > 244) { lines.push(line); line = char; }
          else line += char;
        }
        if (line) lines.push(line);
        pages = [];
        for (let i = 0; i < lines.length; i += 3) pages.push(lines.slice(i, i + 3).join('\n'));
        page = 0;
        showPage();
      }
      buy.image.setAlpha(item && canPurchase() ? 1 : 0.45);
      buy.label.setAlpha(item && canPurchase() ? 1 : 0.6);
    },
  };
}
