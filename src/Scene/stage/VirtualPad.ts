import { loadBattleLayout } from '../../display/BattleButtonEditor';
import { registerButton } from '../../utils/ui/layout';
import Phaser from 'phaser';
import { loadDisplaySettings } from '../../display/DisplaySettings';
export interface VirtualPadInput { setMoveDirection(direction: number): void; }
interface VirtualPadOptions {
  y?: number;
  depth?: number;
  canUse?: () => boolean;
}

/** 固定式の移動スティック。つかんだ指だけを追い、指を離す・画面を休止すると解除する。 */
export class VirtualPad {
  readonly container: Phaser.GameObjects.Container;
  readonly zone: Phaser.GameObjects.Zone;
  private readonly knob: Phaser.GameObjects.Arc;
  private readonly scene: Phaser.Scene;
  private readonly player: VirtualPadInput;
  private readonly canUse: () => boolean;
  private enabled = true;
  private gesture?: { pointer: Phaser.Input.Pointer; downTime: number };
  private readonly radius: number;
  private held: Phaser.Input.Pointer | null = null;
  private readonly keyboardKeys?: { left: Phaser.Input.Keyboard.Key; right: Phaser.Input.Keyboard.Key; a: Phaser.Input.Keyboard.Key; d: Phaser.Input.Keyboard.Key };

  constructor(scene: Phaser.Scene, player: VirtualPadInput, options: VirtualPadOptions = {}) {
    this.scene = scene;
    this.player = player;
    this.canUse = options.canUse ?? (() => true);
    this.keyboardKeys = scene.input.keyboard?.addKeys({ left: 'LEFT', right: 'RIGHT', a: 'A', d: 'D' }) as typeof this.keyboardKeys;
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.updateKeyboardVisual, this);
    const missingPointers = 4 - scene.input.manager.pointersTotal;
    if (missingPointers > 0) scene.input.addPointer(missingPointers);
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
    this.zone = scene.add.zone(0, 0, r * 2, r * 2).setName('stage-virtual-pad')
      .setScrollFactor(0).setInteractive(new Phaser.Geom.Circle(r, r, r), Phaser.Geom.Circle.Contains);
    if (this.zone.input) this.zone.input.cursor = 'grab';
    this.container = scene.add.container(Math.max(120, scene.scale.width * .105),
      (options.y ?? scene.scale.height - Math.min(166, scene.scale.height * .22)), [art, this.knob, this.zone])
      .setScrollFactor(0).setDepth(options.depth ?? 2000);
    this.zone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.enabled || !this.canUse() || this.held || (!pointer.wasTouch && pointer.button !== 0)) return;
      this.held = pointer;
      this.gesture = { pointer, downTime: pointer.downTime };
      this.knob.setFillStyle(0x9fbb86);
      this.move(pointer);
    });
    scene.input.on('pointermove', this.move, this);
    scene.input.on('pointerup', this.releasePointer, this);
    scene.input.on('pointerupoutside', this.releasePointer, this);
    scene.input.on('gameout', this.release, this);
    scene.game.events.on(Phaser.Core.Events.BLUR, this.release, this);
    scene.events.on(Phaser.Scenes.Events.PAUSE, this.release, this);
    scene.events.on(Phaser.Scenes.Events.SLEEP, this.release, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
    window.addEventListener('hanahaku-display-settings-changed', this.refreshSize);
    scene.events.on(Phaser.Scenes.Events.RESUME, this.refreshSize);
    scene.events.on(Phaser.Scenes.Events.WAKE, this.refreshSize);
    if (scene.sys.settings.key === 'StageScene') registerButton(scene, 'StageScene.stage-virtual-pad', [this.container]);
    this.refreshSize();
  }

  // キーボードは見た目だけ反映し、移動入力そのものは既存の処理に任せる。
  private updateKeyboardVisual(): void {
    if (this.held) return;
    const keys = this.keyboardKeys;
    const active = this.enabled && this.canUse() && this.scene.input.enabled && !document.hidden;
    const town = this.scene.sys.settings.key === 'HomeScene';
    const left = active && !!(keys?.left.isDown || (town && keys?.a.isDown));
    const right = active && !!(keys?.right.isDown || (town && keys?.d.isDown));
    const direction = Number(right) - Number(left);
    this.knob.setPosition(direction * this.radius * .52, 0).setFillStyle(direction ? 0x9fbb86 : 0x668e7a);
  }

  private readonly refreshSize = (): void => {
    this.release();
    const size = loadDisplaySettings().virtualPadSize;
    const custom = this.scene.sys.settings.key === 'StageScene' ? loadBattleLayout()['stage-virtual-pad'] : undefined;
    const scale = custom ? custom.size / (this.radius * 2) : size === 'small' ? .8 : size === 'large' ? 1.25 : 1;
    this.container.setScale(scale);
    if (custom) {
      const half = custom.size / 2;
      this.container.setPosition(Phaser.Math.Clamp(custom.x * this.scene.scale.width, half, this.scene.scale.width - half), Phaser.Math.Clamp(custom.y * this.scene.scale.height, half, this.scene.scale.height - half));
    }
  };

  get isHeld(): boolean { return this.held !== null; }

  isPadGesture(pointer: Phaser.Input.Pointer): boolean {
    return this.gesture?.pointer === pointer && this.gesture.downTime === pointer.downTime;
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.container.setVisible(enabled);
    if (this.zone.input) this.zone.input.enabled = enabled;
    if (!enabled) this.release();
  }

  getBounds(): Phaser.Geom.Rectangle { return this.zone.getBounds(); }

  private move(pointer: Phaser.Input.Pointer): void {
    if (pointer !== this.held) return;
    if (!this.enabled || !this.canUse()) { this.release(); return; }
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
    this.scene.events.off(Phaser.Scenes.Events.RESUME, this.refreshSize);
    this.scene.events.off(Phaser.Scenes.Events.WAKE, this.refreshSize);
    window.removeEventListener('hanahaku-display-settings-changed', this.refreshSize);
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.updateKeyboardVisual, this);
    this.scene.input.off('pointermove', this.move, this);
    this.scene.input.off('pointerup', this.releasePointer, this);
    this.scene.input.off('pointerupoutside', this.releasePointer, this);
    this.scene.input.off('gameout', this.release, this);
    this.scene.game.events.off(Phaser.Core.Events.BLUR, this.release, this);
    this.scene.events.off(Phaser.Scenes.Events.PAUSE, this.release, this);
    this.scene.events.off(Phaser.Scenes.Events.SLEEP, this.release, this);
  }
}
