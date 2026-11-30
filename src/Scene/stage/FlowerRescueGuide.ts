import Phaser from 'phaser';
import type { PrototypeFlower } from '../encyclopedia/contractPreview';
import './flower-rescue-guide.css';

/** 救出地点の案内と、スマホでも押す場所が明確な画面固定のボタン。 */
export class FlowerRescueGuide {
  private readonly scene: Phaser.Scene;
  private readonly root = document.createElement('section');
  private readonly title = document.createElement('strong');
  private readonly description = document.createElement('p');
  private readonly action = document.createElement('div');
  private readonly button = document.createElement('button');
  private nearby: boolean | null = null;
  private pending = false;

  constructor(scene: Phaser.Scene, flower: PrototypeFlower, onConfirm: () => void) {
    this.scene = scene;
    this.root.className = 'flower-rescue-guide';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', '花の救出');
    const goal = document.createElement('div');
    goal.className = 'flower-rescue-goal';
    goal.setAttribute('role', 'status');
    goal.setAttribute('aria-live', 'polite');
    this.description.id = 'flower-rescue-description';
    goal.append(this.title, this.description);

    this.action.className = 'flower-rescue-action';
    this.action.hidden = true;
    const cue = document.createElement('span');
    cue.className = 'flower-rescue-cue';
    cue.textContent = 'ここをタップ ↓';
    this.button.type = 'button';
    this.button.className = 'flower-rescue-button';
    this.button.setAttribute('aria-label', `${flower.name}を助ける。契約画面へ進む`);
    this.button.setAttribute('aria-describedby', this.description.id);
    this.button.disabled = true;
    const icon = document.createElement('img');
    icon.src = flower.url;
    icon.alt = '';
    const label = document.createElement('span');
    const primary = document.createElement('strong');
    primary.textContent = '花を助ける';
    const secondary = document.createElement('small');
    secondary.textContent = '契約画面へ進む';
    label.append(primary, secondary);
    this.button.append(icon, label);
    this.button.addEventListener('click', event => {
      event.stopPropagation();
      if (!this.pending && this.nearby && this.canInteract()) onConfirm();
    });
    const keyboard = document.createElement('span');
    keyboard.className = 'flower-rescue-keyboard';
    keyboard.textContent = 'PC：Eキーでも進めます';
    this.action.append(cue, this.button, keyboard);
    this.root.append(goal, this.action);
    document.body.append(this.root);
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.sync, this);
    scene.events.on(Phaser.Scenes.Events.PAUSE, this.hide, this);
    scene.events.on(Phaser.Scenes.Events.SLEEP, this.hide, this);
    scene.events.on(Phaser.Scenes.Events.RESUME, this.sync, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
  }

  update(nearby: boolean, name: string): void {
    if (this.nearby !== nearby) {
      this.nearby = nearby;
      this.title.textContent = nearby ? `${name}が助けを待っています` : '花の封印が解けた！';
      this.description.textContent = nearby ? '下の「花を助ける」をタップしよう。' : 'ステージ右奥の、光っている花に近づこう →';
      this.action.hidden = !nearby;
    }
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
    if (this.nearby === null || !this.canInteract()) { this.hide(); return; }
    const bounds = this.scene.game.canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) { this.hide(); return; }
    Object.assign(this.root.style, { left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px`, height: `${bounds.height}px` });
    this.root.hidden = false;
    this.button.disabled = this.pending || !this.nearby;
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
