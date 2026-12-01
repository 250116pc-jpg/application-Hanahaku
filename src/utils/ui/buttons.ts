import { keyboardAction } from './keyboard-action';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250056
 * 氏名：斎藤永聖
 * ================================== */
import Phaser from 'phaser';
import { getMenuButtonDimensions } from '../../display/MenuButtonLayout';
import { registerButton } from './layout';
import { createImageButton } from './image-button';
import { getTextStyle } from './styles';

// 共通テキストボタン（戻るボタン、タブ、ヘッダーボタンなどに使用）
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : ボタン共通を定義する
 * ================================== */
export const createTextButton = (
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
  options: { layoutId?: string; fontSize?: number; bgColor?: string; hoverColor?: string; downColor?: string; padding?: any } = {}
): Phaser.GameObjects.Text => {
  const bgColor = options.bgColor ?? '#ffffff';
  const hoverColor = options.hoverColor ?? '#eaf4fb';
  const downColor = options.downColor ?? '#d5e8f5';

  const button = scene.add.text(x, y, label, getTextStyle(options.fontSize ?? 24, {
    backgroundColor: bgColor,
    padding: options.padding ?? { top: 12, bottom: 12, left: 18, right: 18 }
  }))
  .setOrigin(0.5)
  .setScrollFactor(0)
  .setInteractive({ useHandCursor: true });

  // 担当：250056 斎藤永聖。共通の戻る操作にもメニューの高さ設定を反映する。
  const dimensions = getMenuButtonDimensions(button.width, button.height);
  const extra = Math.max(0, dimensions.height - button.height) / 2;
  if (extra > 0) button.setPadding({ ...button.padding, top: (button.padding.top ?? 0) + extra, bottom: (button.padding.bottom ?? 0) + extra });

  button.on('pointerover', () => button.setBackgroundColor(hoverColor));
  button.on('pointerout', () => button.setBackgroundColor(bgColor));
  button.on('pointerdown', () => button.setBackgroundColor(downColor));
  button.on('pointerup', () => {
    button.setBackgroundColor(hoverColor);
    onClick();
  });

  registerButton(scene, options.layoutId ?? `${scene.sys.settings.key}.${label}`, [button]);
  keyboardAction(scene, button, label, onClick);
  return button;
};

// 画像または矩形背景付きの共通ボタン
export const createTextImageButton = (
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  label: string,
  onClick: () => void,
  image?: string | {
    key: string;
    width?: number;
    height?: number;
  },
  layoutId?: string
): Phaser.GameObjects.Container => {
  const height = 65;

  const imageConfig = typeof image === 'string'
    ? { key: image, width, height }
    : image ?? null;

  if (imageConfig) {
    const container = scene.add.container(x, y);
    createImageButton(scene, {
      parent: container, x: 0, y: 0, width, height, texture: imageConfig.key,
      imageWidth: imageConfig.width ?? width, imageHeight: imageConfig.height ?? height,
      label, layoutId: layoutId ?? `${scene.sys.settings.key}.${label}`, hitTarget: 'parent',
      textStyle: getTextStyle(24, { color: '#ffffff', fontStyle: 'bold', align: 'center' }),
      hoverAlpha: .8, trigger: 'pointerdown', onClick,
    });
    return container;
  }

  const background = scene.add.rectangle(0, 0, width, height, 0x7fa2c4);

  const text = scene.add.text(0, 0, label, getTextStyle(24, {
    color: '#ffffff',
    fontStyle: 'bold',
    align: 'center'
  })).setOrigin(0.5);

  const container = scene.add.container(x, y, [background, text])
    .setSize(width, height)
    .setInteractive({ useHandCursor: true });

  container.on('pointerover', () => background.setAlpha(0.8));
  container.on('pointerout', () => background.setAlpha(1));
  container.on('pointerdown', onClick);

  registerButton(scene, layoutId ?? `${scene.sys.settings.key}.${label}`, [container]);
  keyboardAction(scene, container, label, onClick);
  return container;
};
