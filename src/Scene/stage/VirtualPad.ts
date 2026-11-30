import Phaser from 'phaser';
import { loadDisplaySettings } from '../../display/DisplaySettings';
import type { Player } from './Player';

/** 固定式の移動スティック。つかんだ指だけを追い、指を離す・画面を休止すると解除する。 */
export class VirtualPad {
  readonly container: Phaser.GameObjects.Container;
  readonly zone: Phaser.GameObjects.Zone;
  private readonly knob: Phaser.GameObjects.Arc;
  private readonly scene: Phaser.Scene;
  private readonly player: Player;
  private readonly radius: number;
  private held: Phaser.Input.Pointer | null = null;

  constructor(scene: Phaser.Scene, player: Player) {
    this.scene = scene;
    this.player = player;
    this.radius = Math.min(78, scene.scale.height * .105);
    const r = this.radius;
    const art = scene.add.graphics().setScrollFactor(0);
    art.fillStyle(0x132a2d, .82).fillCircle(0, 0, r);
    art.lineStyle(2, 0xe6d0a0, .85).strokeCircle(0, 0, r);
    art.lineStyle(1, 0xa3c5b5, .3).strokeCircle(0, 0, r * .74);
    art.fillStyle(0xe6d0a0, .8).fillTriangle(-r + 10, 0, -r + 22, -7, -r + 22, 7)
      .fillTriangle(r - 10, 0, r - 22, -7, r - 22, 7);
    this.knob = scene.add.circle(0, 0, r * .39, 0x668e7a, .95)
      .setStrokeStyle(2, 0xf8e3b8).setScrollFactor(0);
    const label = scene.add.text(0, r + 10, '移 動', {
      fontFamily: '"Yu Gothic", sans-serif', fontSize: '14px', color: '#efdfbf',
    }).setOrigin(.5, 0).setScrollFactor(0);
    this.zone = scene.add.zone(0, 0, r * 2, r * 2).setName('stage-virtual-pad')
      .setScrollFactor(0).setInteractive(new Phaser.Geom.Circle(r, r, r), Phaser.Geom.Circle.Contains);
    if (this.zone.input) this.zone.input.cursor = 'grab';
    this.container = scene.add.container(Math.max(120, scene.scale.width * .105),
      scene.scale.height - Math.min(166, scene.scale.height * .22), [art, this.knob, label, this.zone])
      .setScrollFactor(0).setDepth(2000);
    this.zone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.held || (!pointer.wasTouch && pointer.button !== 0)) return;
      this.held = pointer;
      this.knob.setFillStyle(0x9fbb86);
      this.move(pointer);
    });
    scene.input.on('pointermove', this.move, this);
    scene.input.on('pointerup', this.releasePointer, this);
    scene.input.on('pointerupoutside', this.releasePointer, this);
    scene.input.on('gameout', this.release, this);
    scene.game.events.on(Phaser.Core.Events.BLUR, this.release, this);
    scene.events.on(Phaser.Scenes.Events.PAUSE, this.release, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
    window.addEventListener('hanahaku-display-settings-changed', this.refreshSize);
    this.refreshSize();
  }

  private readonly refreshSize = (): void => {
    this.release();
    const size = loadDisplaySettings().virtualPadSize;
    this.container.setScale(size === 'small' ? .8 : size === 'large' ? 1.25 : 1);
  };

  getBounds(): Phaser.Geom.Rectangle { return this.zone.getBounds(); }

  private move(pointer: Phaser.Input.Pointer): void {
    if (pointer !== this.held) return;
    const bounds = this.zone.getBounds();
    // GUIの拡大・位置調整後の実際の座標から、スティックのローカル座標へ戻す。
    const dx = (pointer.x - bounds.centerX) * this.radius * 2 / bounds.width;
    const dy = (pointer.y - bounds.centerY) * this.radius * 2 / bounds.height;
    const distance = Math.hypot(dx, dy);
    const travel = this.radius * .52;
    const scale = distance > travel ? travel / distance : 1;
    this.knob.setPosition(dx * scale, dy * scale);
    const axis = Phaser.Math.Clamp(dx / travel, -1, 1);
    const amount = Math.abs(axis);
    this.player.setMoveDirection(amount <= .18 ? 0 : Math.sign(axis) * (amount - .18) / .82);
  }

  private releasePointer(pointer: Phaser.Input.Pointer): void {
    if (pointer === this.held) this.release();
  }

  private release(): void {
    this.held = null;
    this.player.setMoveDirection(0);
    this.knob.setPosition(0, 0).setFillStyle(0x668e7a);
  }

  private destroy(): void {
    this.release();
    window.removeEventListener('hanahaku-display-settings-changed', this.refreshSize);
    this.scene.input.off('pointermove', this.move, this);
    this.scene.input.off('pointerup', this.releasePointer, this);
    this.scene.input.off('pointerupoutside', this.releasePointer, this);
    this.scene.input.off('gameout', this.release, this);
    this.scene.game.events.off(Phaser.Core.Events.BLUR, this.release, this);
    this.scene.events.off(Phaser.Scenes.Events.PAUSE, this.release, this);
  }
}
