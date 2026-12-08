/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
import Phaser from 'phaser';
import { SHOP_LIST_BOUNDS } from './itemList';

/* ホイール、指のスワイプ、スクロールバーを同じ位置に反映する。
 * マスクと入力範囲を分けて確認し、隠れた商品への誤操作も防ぐ。
 */
export function enableShopScroll(scene: Phaser.Scene, root: Phaser.GameObjects.Container,
  list: Phaser.GameObjects.Container, canScroll: () => boolean = () => true) {
  const bounds = SHOP_LIST_BOUNDS;
  let offset = 0;
  let max = 0;
  let drag: { id: number; startY: number; startOffset: number; bar: boolean; moved: boolean } | null = null;
  let lastWasDrag = false;
  const point = (pointer: Phaser.Input.Pointer) => {
    const cameraPoint = pointer.positionToCamera(scene.cameras.main) as Phaser.Math.Vector2;
    return root.getWorldTransformMatrix().applyInverse(cameraPoint.x, cameraPoint.y);
  };
  const contains = (pointer: Phaser.Input.Pointer) => {
    const p = point(pointer);
    return p.x >= bounds.x && p.x <= bounds.x + bounds.width && p.y >= bounds.y && p.y <= bounds.y + bounds.height;
  };
  const track = scene.add.rectangle(574, bounds.y + bounds.height / 2, 10, bounds.height, 0x74441f, 0.18)
    .setStrokeStyle(1, 0xb78b45, 0.65);
  const thumb = scene.add.rectangle(574, bounds.y, 9, 50, 0x815020).setOrigin(0.5, 0).setStrokeStyle(1, 0xe2b564);
  root.add([track, thumb]);
  const update = () => {
    offset = Phaser.Math.Clamp(offset, 0, max);
    list.y = -offset;
    const height = Math.max(34, bounds.height * bounds.height / (bounds.height + max));
    thumb.setSize(9, height).setPosition(574, bounds.y + (max ? offset / max * (bounds.height - height) : 0));
    track.setVisible(max > 0);
    thumb.setVisible(max > 0);
  };
  const graphics = scene.make.graphics({});
  const mask = graphics.createGeometryMask();
  list.setMask(mask);
  const updateMask = () => {
    const matrix = root.getWorldTransformMatrix();
    const a = matrix.transformPoint(bounds.x, bounds.y);
    const b = matrix.transformPoint(bounds.x + bounds.width, bounds.y + bounds.height);
    graphics.clear().fillStyle(0xffffff).fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
  };
  const down = (pointer: Phaser.Input.Pointer) => {
    const p = point(pointer);
    lastWasDrag = false;
    if (!scene.input.enabled || !canScroll() || drag) return;
    const bar = max > 0 && p.x >= 566 && p.x <= 585 && p.y >= bounds.y && p.y <= bounds.y + bounds.height;
    if (!contains(pointer) && !bar) return;
    // つまみを直接つかんだときは、押した場所からそのまま動かす。
    // つまみ以外の溝を押した場合だけ、その位置へ移動する。
    if (bar && (p.y < thumb.y || p.y > thumb.y + thumb.height)) {
      offset = Phaser.Math.Clamp((p.y - bounds.y - thumb.height / 2) / (bounds.height - thumb.height), 0, 1) * max;
    }
    drag = { id: pointer.id, startY: p.y, startOffset: offset, bar, moved: bar };
    update();
  };
  const move = (pointer: Phaser.Input.Pointer) => {
    if (!drag || drag.id !== pointer.id || !pointer.isDown || !canScroll()) return;
    const distance = point(pointer).y - drag.startY;
    if (Math.abs(distance) > 8) drag.moved = true;
    if (!drag.moved) return;
    offset = drag.startOffset + (drag.bar ? distance * max / (bounds.height - thumb.height) : -distance);
    update();
  };
  const up = (pointer: Phaser.Input.Pointer) => {
    if (drag?.id === pointer.id) { lastWasDrag = drag.moved; drag = null; }
  };
  const wheel = (pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
    if (!scene.input.enabled || !canScroll() || !contains(pointer)) return;
    offset += dy * 0.6;
    update();
  };
  const cancel = () => { lastWasDrag = Boolean(drag?.moved); drag = null; };
  scene.input.on('pointerdown', down);
  scene.input.on('pointermove', move);
  scene.input.on('pointerup', up);
  scene.input.on('pointerupoutside', up);
  scene.input.on('wheel', wheel);
  scene.input.on('gameout', cancel);
  scene.events.on(Phaser.Scenes.Events.PRE_RENDER, updateMask);
  update();
  return {
    setMaxScroll(value: number) { max = value; update(); },
    reset() { offset = 0; update(); },
    canSelect(pointer?: Phaser.Input.Pointer) {
      return scene.input.enabled && !drag?.moved && (!pointer || (!lastWasDrag && contains(pointer)));
    },
    dispose() {
      scene.input.off('pointerdown', down).off('pointermove', move).off('pointerup', up)
        .off('pointerupoutside', up).off('wheel', wheel).off('gameout', cancel);
      scene.events.off(Phaser.Scenes.Events.PRE_RENDER, updateMask);
      list.clearMask(false);
      mask.destroy();
      graphics.destroy();
    },
  };
}
