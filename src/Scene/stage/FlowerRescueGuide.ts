import Phaser from 'phaser';
import type { PrototypeFlower } from '../encyclopedia/contractPreview';
import zinniaIcon from '../../assets/images/pixel_flowers/zinia.png';
import './flower-rescue-guide.css';

/** 最奥の花に近づいたときだけ、ジニアが花のアイコンをタップするよう案内する。 */
export class FlowerRescueGuide {
  private readonly scene: Phaser.Scene;
  private readonly target: Phaser.GameObjects.Arc;
  private readonly root = document.createElement('section');
  private readonly bubble = document.createElement('div');
  private readonly button = document.createElement('button');
  private nearby = false;
  private pending = false;

  constructor(scene: Phaser.Scene, flower: PrototypeFlower, target: Phaser.GameObjects.Arc, onConfirm: () => void) {
    this.scene = scene;
    this.target = target;
    this.root.className = 'flower-rescue-guide';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', '花の救出');
    this.bubble.className = 'flower-rescue-bubble';
    this.bubble.setAttribute('role', 'status');
    this.bubble.setAttribute('aria-live', 'polite');
    const portrait = document.createElement('img');
    portrait.src = zinniaIcon;
    portrait.alt = '';
    const speech = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = 'ジニア';
    const description = document.createElement('p');
    description.id = 'flower-rescue-description';
    description.textContent = 'この花のアイコンをタップしてみて！';
    const keyboard = document.createElement('small');
    keyboard.className = 'flower-rescue-keyboard';
    keyboard.textContent = 'PC：クリック / Eキー';
    speech.append(name, description, keyboard);
    this.bubble.append(portrait, speech);

    // 見えている花アイコンそのものに重なる透明な入力領域。別の操作ボタンは表示しない。
    this.button.type = 'button';
    this.button.className = 'flower-rescue-icon-hit';
    this.button.setAttribute('aria-label', `${flower.name}のアイコン。タップして契約画面へ進む`);
    this.button.setAttribute('aria-describedby', description.id);
    this.button.disabled = true;
    this.button.addEventListener('click', event => {
      event.stopPropagation();
      if (!this.pending && this.nearby && this.canInteract()) onConfirm();
    });
    this.root.append(this.bubble, this.button);
    document.body.append(this.root);
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.sync, this);
    scene.events.on(Phaser.Scenes.Events.PAUSE, this.hide, this);
    scene.events.on(Phaser.Scenes.Events.SLEEP, this.hide, this);
    scene.events.on(Phaser.Scenes.Events.RESUME, this.sync, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
  }

  update(nearby: boolean): void {
    this.nearby = nearby;
    this.sync();
  }

  setPending(): void {
    this.pending = true;
    this.button.disabled = true;
    this.button.setAttribute('aria-busy', 'true');
  }

  private canInteract(): boolean {
    return this.scene.scene.isActive() && this.scene.input.enabled && !this.scene.physics.world.isPaused;
  }

  private sync(): void {
    if (!this.nearby || !this.canInteract()) { this.hide(); return; }
    const bounds = this.scene.game.canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) { this.hide(); return; }
    const camera = this.scene.cameras.main;
    const x = ((this.target.x - camera.worldView.x) * camera.zoom + camera.x) * bounds.width / this.scene.scale.width;
    const y = ((this.target.y - camera.worldView.y) * camera.zoom + camera.y) * bounds.height / this.scene.scale.height;
    const diameter = Math.max(44, this.target.displayWidth * camera.zoom * bounds.width / this.scene.scale.width);
    const width = Math.min(280, Math.max(200, bounds.width * .37));
    Object.assign(this.root.style, { left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px`, height: `${bounds.height}px` });
    Object.assign(this.button.style, { left: `${x}px`, top: `${y}px`, width: `${diameter}px`, height: `${diameter}px` });
    this.root.hidden = false;
    this.bubble.style.width = `${width}px`;
    const leftSide = x - diameter / 2 - 14 - width >= 8;
    const left = leftSide ? x - diameter / 2 - 14 - width : x + diameter / 2 + 14;
    this.bubble.dataset.side = leftSide ? 'left' : 'right';
    this.bubble.style.left = `${Phaser.Math.Clamp(left, 8, Math.max(8, bounds.width - width - 8))}px`;
    const halfHeight = this.bubble.offsetHeight / 2;
    this.bubble.style.top = `${Phaser.Math.Clamp(y, halfHeight + 8, bounds.height - halfHeight - 8)}px`;
    this.button.disabled = this.pending;
  }

  private hide(): void {
    this.root.hidden = true;
    this.button.disabled = true;
  }

  private destroy(): void {
    this.root.remove();
    this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.sync, this);
    this.scene.events.off(Phaser.Scenes.Events.PAUSE, this.hide, this);
    this.scene.events.off(Phaser.Scenes.Events.SLEEP, this.hide, this);
    this.scene.events.off(Phaser.Scenes.Events.RESUME, this.sync, this);
  }
}
