import Phaser from 'phaser';
import type { Player } from './Player';
import type { Enemy } from './Enemy';
import type { StageHUD } from './StageHUD';

const lessons = [
  { title: '右へ進もう', line: 'あの花を助けに行こう。まずは右へ！', hint: '左下のスティックを右にスライド（← → キーでもOK）', target: 'move', cue: '右へスライド →' },
  { title: '一度ジャンプしよう', line: '段差も、ジャンプで飛び越えられるよ。', hint: '右下のジャンプボタンを押す（↑ キー）', target: 'stage-jump', cue: 'ここを押してジャンプ' },
  { title: '盾を長押ししよう', line: '押し続けると、受けるダメージを減らせるよ。', hint: '右側の盾ボタンを少し長押し（↓ キー）', target: 'stage-guard', cue: '盾を長押し' },
  { title: '影に剣を当てよう', line: '影に近づいて、相手の方を向いて一振り！', hint: '剣ボタンを押す（Z キー）', target: 'stage-attack', cue: '近づいて、この剣を押す' },
  { title: '花のスキルを使おう', line: '花の右側にある、技のアイコンが目印だよ。', hint: '光っている技アイコンを押す（1〜4 キー）', target: 'skill', cue: 'この技アイコンを押す' },
] as const;

/** 1−1の実操作ガイド。練習中だけ敵を待機させ、終了時・画面終了時に必ず解除する。 */
export class BattleTutorial {
  private step = -1;
  private busyUntil = 0;
  private startX = 0;
  private walked = 0;
  private lastX = 0;
  private guardSince = 0;
  private completeAt = 0;
  private rescueMode = false;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly title: Phaser.GameObjects.Text;
  private readonly line: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;
  private readonly skip: Phaser.GameObjects.Text;
  private readonly continueButton: Phaser.GameObjects.Text;
  private readonly replay: Phaser.GameObjects.Text;
  private readonly ring: Phaser.GameObjects.Graphics;
  private readonly targetLabel: Phaser.GameObjects.Text;
  private readonly speaker: Phaser.GameObjects.Text;
  private readonly storageKey: string | null;
  private readonly onJump = () => this.success(1);
  private readonly onHit = () => this.success(3);
  private readonly onSwing = () => { if (this.enemies.every(enemy => enemy.isDefeated)) this.success(3); };
  private readonly onSkill = () => this.success(4);
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.repeat || !this.scene.input.enabled || this.rescueMode) return;
    if (event.code === 'Escape' && this.isLearning) this.finish(false);
    if (event.code === 'KeyH' && !this.isLearning) this.start();
  };
  private readonly scene: Phaser.Scene;
  private readonly player: Player;
  private readonly enemies: Enemy[];
  private readonly hud: StageHUD;

  constructor(scene: Phaser.Scene, player: Player, enemies: Enemy[], hud: StageHUD, force = false) {
    this.scene = scene;
    this.player = player;
    this.enemies = enemies;
    this.hud = hud;
    this.storageKey = force ? null : this.getStorageKey();
    const w = Math.min(600, scene.scale.width - 40);
    const text = (x: number, y: number, value: string, size: number, color: string) => scene.add.text(x, y, value, {
      fontFamily: '"Yu Gothic", "Meiryo", sans-serif', fontSize: `${size}px`, color,
    }).setScrollFactor(0);
    const paper = scene.add.graphics().setScrollFactor(0);
    paper.fillStyle(0x142b2b, .96).fillRoundedRect(0, 0, w, 153, 22);
    paper.lineStyle(1.5, 0xc5d7a5, .9).strokeRoundedRect(0, 0, w, 153, 22);
    paper.fillStyle(0x294b40).fillCircle(49, 54, 37);
    paper.lineStyle(1.5, 0xe5cb91, .9).strokeCircle(49, 54, 37);
    const portrait = scene.add.image(49, 54, 'stage-flower-1').setScrollFactor(0);
    portrait.setScale(66 / Math.max(portrait.width, portrait.height));
    const name = text(49, 96, 'ジニア', 14, '#f3dfa9').setOrigin(.5, 0);
    this.speaker = text(100, 14, '', 14, '#b6cfb6');
    this.title = text(100, 37, '', 23, '#fff0bb');
    this.line = text(100, 73, '', 17, '#f6f2e7').setWordWrapWidth(w - 120);
    this.hint = text(22, 126, '', 15, '#c3dfcc');
    this.skip = text(w - 18, 13, '終了 [Esc] ›', 14, '#d3dccb').setOrigin(1, 0)
      .setInteractive({ useHandCursor: true }).on('pointerup', () => this.finish(false));
    this.continueButton = text(w - 18, 124, '次へ ›', 16, '#ffe3a3').setOrigin(1, 0)
      .setInteractive({ useHandCursor: true }).on('pointerup', () => {
        if (this.step === 4 && !this.hud.getTutorialSkill().available) this.finish(true, false);
      }).setVisible(false);
    this.panel = scene.add.container((scene.scale.width - w) / 2, 137,
      [paper, portrait, name, this.speaker, this.title, this.line, this.hint, this.skip, this.continueButton]).setScrollFactor(0, 0, true).setDepth(2200).setVisible(false);
    this.replay = text(scene.scale.width / 2, 130, '✿ 操作ガイドをもう一度 [H]', 15, '#eee2c5')
      .setOrigin(.5, 0).setPadding(12, 8).setBackgroundColor('#142b2b').setScrollFactor(0).setDepth(2200)
      .setInteractive({ useHandCursor: true }).on('pointerup', () => this.start());
    this.targetLabel = text(0, 0, '', 15, '#fff0be').setOrigin(.5, 1).setPadding(10, 6)
      .setBackgroundColor('#203e35').setDepth(2195).setVisible(false);
    this.ring = scene.add.graphics().setScrollFactor(0).setDepth(2190);
    scene.input.keyboard?.on('keydown', this.onKey);
    player.on('battle-jump', this.onJump);
    player.on('battle-hit', this.onHit);
    player.on('battle-swing', this.onSwing);
    scene.events.on('battle-skill-used', this.onSkill);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
    if (force || !this.hasCompleted()) this.start();
  }

  get isLearning(): boolean { return this.step >= 0; }

  private start(): void {
    if (this.rescueMode) return;
    this.step = 0;
    this.busyUntil = 0;
    this.completeAt = 0;
    this.replay.setVisible(false);
    this.panel.setVisible(true);
    this.setSafety(true);
    this.showLesson();
  }

  private showLesson(): void {
    const lesson = lessons[this.step];
    this.startX = this.lastX = this.player.x;
    this.walked = 0;
    this.guardSince = 0;
    this.speaker.setText(`いっしょに練習  ${this.step + 1} / ${lessons.length}`);
    this.title.setText(lesson.title);
    this.line.setText(lesson.line);
    this.hint.setText(lesson.hint);
    this.continueButton.setVisible(false);
    if (this.step === 4 && !this.hud.getTutorialSkill().available) {
      this.line.setText(this.hud.getTutorialSkill().reason);
      this.hint.setText('準備ができたら、この案内で練習できるよ。');
      this.continueButton.setVisible(true);
    }
  }

  update(): void {
    const now = this.scene.time.now;
    if (this.completeAt && now >= this.completeAt) {
      this.completeAt = 0;
      this.panel.setVisible(false);
      this.replay.setVisible(true);
    }
    if (!this.isLearning) return;
    this.targetLabel.setVisible(false);
    if (this.busyUntil) {
      if (now < this.busyUntil) return;
      this.busyUntil = 0;
      if (this.step === lessons.length - 1) { this.finish(true); return; }
      this.step++;
      this.showLesson();
    }
    const body = this.player.body as Phaser.Physics.Arcade.Body | null;
    if (this.step === 0) {
      // カメラや落下ではなく、地上を歩いた距離で判定。
      if (body && (body.blocked.down || body.touching.down)) this.walked += Math.abs(this.player.x - this.lastX);
      this.lastX = this.player.x;
      if (this.walked >= 75 && this.player.x - this.startX > 12) this.success(0);
    }
    if (this.step === 2) {
      if (!this.player.isGuarding()) this.guardSince = 0;
      else if (!this.guardSince) this.guardSince = now;
      else if (now - this.guardSince >= 650) this.success(2);
    }
    this.ring.clear();
    if (this.busyUntil) return;
    const target = this.hud.getTutorialTarget(lessons[this.step].target);
    if (target) {
      const pulse = .65 + Math.sin(now / 220) * .25;
      this.ring.lineStyle(3, 0xffdf8b, pulse).strokeRoundedRect(target.x - 7, target.y - 7, target.width + 14, target.height + 14, 16);
      this.targetLabel.setText(lessons[this.step].cue).setPosition(
        Phaser.Math.Clamp(target.centerX, 125, this.scene.scale.width - 125), target.y - 14).setVisible(true);
      this.ring.fillStyle(0xffdf8b, pulse).fillTriangle(target.centerX - 6, target.y - 11,
        target.centerX + 6, target.y - 11, target.centerX, target.y - 3);
      if (this.step === 0) {
        const travel = target.width * .22;
        const progress = (now % 1500) / 1500;
        this.ring.lineStyle(2, 0xffedb8, .65).lineBetween(target.centerX, target.centerY, target.centerX + travel, target.centerY);
        this.ring.fillStyle(0xffedb8, .85).fillCircle(target.centerX + Math.min(1, progress * 1.6) * travel, target.centerY, 7);
      }
    }
  }

  private success(expected: number): void {
    if (this.step !== expected || this.busyUntil) return;
    this.busyUntil = this.scene.time.now + 650;
    this.title.setText(`✓ できた！  ${lessons[this.step].title}`);
    this.hint.setText('その調子！');
    this.targetLabel.setVisible(false);
    this.ring.clear();
  }

  private finish(completed: boolean, persist = true): void {
    if (!this.isLearning) return;
    this.step = -1;
    this.busyUntil = 0;
    this.setSafety(false);
    this.ring.clear();
    this.targetLabel.setVisible(false);
    this.continueButton.setVisible(false);
    if (completed) {
      try { if (persist && this.storageKey) localStorage.setItem(this.storageKey, 'done'); } catch { /* 保存不可でも進行を止めない。 */ }
      this.speaker.setText('練習できたね！');
      this.title.setText('さあ、花を助けに行こう！');
      this.line.setText('困ったらバッグ [I]。回復薬を選んで「使用」できるよ。');
      this.hint.setText('HPが減ったら、バッグから回復薬を使ってみよう。');
      this.completeAt = this.scene.time.now + 3500;
    } else {
      this.panel.setVisible(false);
      this.replay.setVisible(true);
    }
  }

  public hideForRescue(): void {
    this.rescueMode = true;
    if (this.isLearning) this.finish(false);
    this.completeAt = 0;
    this.panel.setVisible(false);
    this.replay.setVisible(false);
    this.targetLabel.setVisible(false);
    this.ring.clear();
  }

  private setSafety(enabled: boolean): void {
    this.player.tutorialProtected = enabled;
    this.enemies.forEach(enemy => { enemy.tutorialWaiting = enabled; });
  }

  private getStorageKey(): string | null {
    try {
      const user = JSON.parse(localStorage.getItem('hanahakuCurrentUser') ?? 'null');
      return Number.isSafeInteger(user?.id) && user.id > 0 ? `hanahaku.battle-tutorial.v1:${user.id}` : null;
    } catch { return null; }
  }

  private hasCompleted(): boolean {
    try { return this.storageKey !== null && localStorage.getItem(this.storageKey) === 'done'; } catch { return false; }
  }

  private destroy(): void {
    this.setSafety(false);
    this.scene.input.keyboard?.off('keydown', this.onKey);
    this.player.off('battle-jump', this.onJump);
    this.player.off('battle-hit', this.onHit);
    this.player.off('battle-swing', this.onSwing);
    this.scene.events.off('battle-skill-used', this.onSkill);
  }
}
