/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250056、250116
 * 氏名：斎藤永聖、中村伊安
 * ================================== */
import { showBattleNumber } from './BattleFeedback';
import { playSe } from '../../audio/BgmManager';
import { battleNow } from './BattleClock';
import Phaser from 'phaser';
import type { DamageType, Player } from './Player.ts';

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 受け渡すデータの型と共通設定を定義する
 * ================================== */
export interface EnemyStats {
  level: number;
  enhancementId: number;
  job: string;
  direction: string;
  hp: number;
  physicalAttack: number;
  magicAttack: number;
  physicalDefense: number;
  magicDefense: number;
  healingPower: number;
  attackIntervalMs: number;
  agility: number;
  criticalRate: number;
  criticalDamage: number;
  contractFlowerId: number;
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 受け取った値の形式と利用条件を確認する
 * ================================== */
export function isEnemyStats(value: unknown): value is EnemyStats {
  if (typeof value !== 'object' || value === null) return false;
  const stats = value as Record<string, unknown>;
  const numericKeys = ['level', 'enhancementId', 'hp', 'mp', 'physicalAttack', 'magicAttack', 'physicalDefense', 'magicDefense',
    'healingPower', 'attackIntervalMs', 'agility', 'criticalRate', 'criticalDamage', 'contractFlowerId'];
  return typeof stats.job === 'string' && typeof stats.direction === 'string' && numericKeys.every(key =>
    typeof stats[key] === 'number' && Number.isFinite(stats[key])
  );
}

export class Enemy extends Phaser.Physics.Arcade.Sprite {
  public tutorialWaiting = false;
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 状態・能力値・操作対象を保持する
   * ================================== */
  private readonly player: Player;
  private patrolCenterX: number;
  private readonly maxHealth: number;
  private readonly stats: EnemyStats;
  private readonly patrolDistance = 90;
  private readonly patrolSpeed = 35;
  private readonly chaseSpeed = 65;
  private readonly obstacleJumpSpeed = 210;
  private readonly obstacleJumpCooldownMs = 1200;
  private nextObstacleJumpAt = 0;
  private readonly aggroRange = 520;
  private readonly attackRange = 72;
  private readonly attackVerticalRange = 90;
  private readonly attackReachPadding = 20;
  private readonly aggroVerticalRange = 120;
  private readonly attackWindupMs = 300;
  private readonly healthBarOffsetY = 96;
  private readonly visual: Phaser.GameObjects.Sprite;
  private readonly healthBarBackground: Phaser.GameObjects.Rectangle;
  private readonly healthBar: Phaser.GameObjects.Rectangle;
  private readonly statusIcons = new Map<string, { image: Phaser.GameObjects.Image; until: number }>();
  private poisonUntil = 0;
  private poisonNextTick = 0;
  private poisonDamage = 0;
  private witherUntil = 0;
  private witherStacks = 0;
  private health: number;
  private nextAttackAt = 0;
  private attackSpeedSlowUntil = 0;
  private attackSpeedSlowPercent = 0;
  private locked = false;
  private dead = false;
  private patrolDirection = -1;
  private visualBottomPadding = 2;
  private readonly enemyId: number;

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 敵の能力値・当たり判定・表示とHPバーを初期化する
   * ================================== */
  constructor(scene: Phaser.Scene, x: number, y: number, player: Player, stats: EnemyStats, enemyId = 1) {
    super(scene, x, y, 'stage-enemy-idle');
    this.player = player;
    this.stats = stats;
    this.enemyId = enemyId;
    this.maxHealth = stats.hp;
    this.health = this.maxHealth;
    this.patrolCenterX = x;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, 1)
      .setScale(3)
      .setDepth(5)
      .setVisible(false)
      .setCollideWorldBounds(true);

    const body = this.body as Phaser.Physics.Arcade.Body;
    // 接触では敵を押し出さず、プレイヤー側を止める。AI移動・重力・技のノックバックは有効。
    body.pushable = false;
    body.setSize(16, 20);
    body.setOffset(7, 10);

    this.visual = scene.add.sprite(x, y, 'stage-enemy-idle')
      .setOrigin(0.5, 1)
      .setScale(3)
      .setDepth(6);
    this.playVisual('enemy-idle');
    this.visual.on(Phaser.Animations.Events.ANIMATION_START, (animation: Phaser.Animations.Animation) => {
      this.visualBottomPadding = this.getVisualBottomPadding(animation.key);
    });
    this.visual.on(Phaser.Animations.Events.ANIMATION_COMPLETE, (animation: Phaser.Animations.Animation) => {
      if (animation.key.startsWith('enemy-death')) {
        this.destroy();
      } else {
        this.locked = false;
        if (!this.dead) this.playVisual('enemy-idle');
      }
    });

    const barY = y - this.healthBarOffsetY;
    this.healthBarBackground = scene.add.rectangle(x, barY, 48, 6, 0x17131b, 0.9)
      .setDepth(10);
    this.healthBar = scene.add.rectangle(x, barY, 44, 4, 0xe54e62)
      .setDepth(11);
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 操作と現在の状態を表示へ反映する
   * ================================== */
  public update(time: number): void {
    if (this.dead || !this.body || !this.body.enable) return;

    if (this.tutorialWaiting) {
      this.setVelocityX(0);
      this.syncVisualAndHealthBar();
      return;
    }
    const now = battleNow(this.scene);
    while (!this.dead && this.poisonNextTick > 0 && this.poisonNextTick <= now && this.poisonNextTick <= this.poisonUntil) {
      this.poisonNextTick += 1000;
      this.receiveDamage(this.poisonDamage, 'physical', true);
    }
    if (this.dead) return;
    if (now >= this.witherUntil) this.witherStacks = 0;
    for (const [key, status] of this.statusIcons) {
      if (now >= status.until) { status.image.destroy(); this.statusIcons.delete(key); }
    }
    this.syncVisualAndHealthBar();
    if (this.locked) return;

    const distanceX = this.player.x - this.x;
    const distanceY = Math.abs(this.player.y - this.y);
    const distance = Math.abs(distanceX);
    const body = this.body as Phaser.Physics.Arcade.Body;
    const direction = Math.sign(distanceX);
    const wallAhead = direction < 0 ? body.blocked.left : direction > 0 && body.blocked.right;
    if (!wallAhead && distanceY <= this.attackVerticalRange && distance <= this.attackRange) {
      this.setVelocityX(0);
      this.setFlipX(distanceX < 0);
      this.visual.setFlipX(this.flipX);
      if (time >= this.nextAttackAt) this.attack(time);
      return;
    }

    if (distanceY <= this.aggroVerticalRange && distance <= this.aggroRange) {
      this.move(direction, this.chaseSpeed);
      this.jumpOverObstacle(direction, now);
      return;
    }

    this.patrol();
  }

  private patrol(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (body.blocked.left && body.blocked.right) {
      this.setVelocityX(0);
      this.playVisual('enemy-idle');
      return;
    }
    if (this.x <= this.patrolCenterX - this.patrolDistance) this.patrolDirection = 1;
    if (this.x >= this.patrolCenterX + this.patrolDistance) this.patrolDirection = -1;
    if ((this.patrolDirection < 0 && body.blocked.left) || (this.patrolDirection > 0 && body.blocked.right)) {
      this.patrolDirection *= -1;
      // 壁で折り返した後、元の巡回範囲へ戻そうとして即反転するのを防ぐ。
      this.patrolCenterX = this.x + this.patrolDirection * this.patrolDistance;
    }
    this.move(this.patrolDirection, this.patrolSpeed);
  }

  public receiveDamage(amount: number, damageType: DamageType = 'physical', poison = false): void {
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 被ダメージと無敵・撃破処理を行う
     * ================================== */
    if (this.dead || amount <= 0) return;
    const defense = Math.max(0, damageType === 'magical' ? this.stats.magicDefense : this.stats.physicalDefense);
    const reduction = battleNow(this.scene) < this.witherUntil ? this.witherStacks * 0.05 : 0;
    const mitigatedDamage = poison ? amount : amount * 100 / (100 + defense * (1 - reduction));
    // 練習途中で敵が全滅して操作を試せなくなるのを防ぐ。
    const damage = Math.min(Math.max(0, this.health - (this.tutorialWaiting ? 1 : 0)), Math.max(1, Math.round(mitigatedDamage)));
    this.health -= damage;
    showBattleNumber(this.scene, this.x, this.y, damage, poison ? 'poison' : damageType);
    this.updateHealthBar();
    this.visual.setTint(0xffbbbb);
    this.scene.time.delayedCall(120, () => {
      if (this.visual.active && !this.dead) this.visual.clearTint();
    });

    /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : HPが0なら撃破処理を行い、生存時は被弾動作へ切り替える
     * ================================== */
    if (this.health === 0) {
      this.dead = true;
      this.statusIcons.forEach(status => status.image.destroy());
      this.statusIcons.clear();
      this.poisonNextTick = 0;
      this.locked = true;
      this.setVelocity(0, 0);
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.enable = false;
      this.playVisual('enemy-death');
      // とどめの命中音と消滅音が重なるのを防ぐ。
      this.scene.sound.stopByKey('player-sword-hit');
      if (!this.scene.sound.getAllPlaying().some(sound => sound.key === 'enemy-vanish')) {
        playSe(this.scene, 'enemy-vanish', 0.42);
      }
      return;
    }

    if (poison) return;
    this.locked = true;
    this.setVelocityX(0);
    this.playVisual('enemy-hurt');
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 攻撃速度を下げる割合と効果の終了時刻を更新する
   * ================================== */
  public applyAttackSpeedSlow(percent: number, durationMs: number): void {
    this.attackSpeedSlowPercent = Math.max(this.attackSpeedSlowPercent, percent);
    this.attackSpeedSlowUntil = Math.max(this.attackSpeedSlowUntil, battleNow(this.scene) + durationMs);
    this.applyStatusIcon('debuff_atk_down', durationMs);
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 敵の状態効果アイコンを一定時間表示する
   * ================================== */
  public applyStatusIcon(iconKey: string, durationMs: number): void {
    if (this.dead || durationMs <= 0 || !this.scene.textures.exists(`status-${iconKey}`)) return;
    const until = battleNow(this.scene) + durationMs;
    const existing = this.statusIcons.get(iconKey);
    if (existing) existing.until = Math.max(existing.until, until);
    else this.statusIcons.set(iconKey, {
      image: this.scene.add.image(this.x, this.y - this.healthBarOffsetY - 24, `status-${iconKey}`).setDisplaySize(24, 24).setDepth(13), until,
    });
  }

  public applyPoison(damage: number, durationMs: number): void {
    if (this.dead || !Number.isFinite(damage) || damage <= 0 || durationMs <= 0) return;
    const now = battleNow(this.scene);
    if (now >= this.poisonUntil) { this.poisonNextTick = now + 1000; this.poisonDamage = 0; }
    this.poisonDamage = Math.max(this.poisonDamage, damage);
    this.poisonUntil = now + durationMs;
    this.applyStatusIcon('ailment_poison', durationMs);
  }

  public applyWither(durationMs: number): void {
    if (this.dead || durationMs <= 0) return;
    const now = battleNow(this.scene);
    this.witherStacks = Math.min(5, (now < this.witherUntil ? this.witherStacks : 0) + 1);
    this.witherUntil = now + durationMs;
    for (const [key, status] of this.statusIcons) {
      if (key.startsWith('ailment_decline_')) { status.image.destroy(); this.statusIcons.delete(key); }
    }
    this.applyStatusIcon(`ailment_decline_${this.witherStacks}`, durationMs);
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 敵を攻撃方向へ押し戻す
   * ================================== */
  public applyKnockback(direction: number): void {
    if (this.dead || !Number.isFinite(direction)) return;
    this.setVelocityX(Math.sign(direction) * 300);
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 敵が撃破済みかを返す
   * ================================== */
  public get isDefeated(): boolean {
    return this.dead;
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 敵の移動方向と速度を更新する
   * ================================== */
  // 担当：250056 斎藤永聖。追跡中に壁へ接触したら、接地中だけ段差越えを試す。
  private jumpOverObstacle(direction: number, now: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (direction === 0 || now < this.nextObstacleJumpAt || body.blocked.up) return;
    if (!(body.blocked.down || body.touching.down)) return;
    const blocked = direction < 0 ? body.blocked.left : body.blocked.right;
    const bounds = this.scene.physics.world.bounds;
    // マップの端はジャンプしても越えられないため対象外。
    if (!blocked || (direction < 0 ? body.left <= bounds.left : body.right >= bounds.right)) return;
    this.nextObstacleJumpAt = now + this.obstacleJumpCooldownMs;
    this.setVelocityY(-this.obstacleJumpSpeed);
  }

  private move(direction: number, speed: number): void {
    this.setVelocityX(direction * speed * this.stats.agility / 100);
    this.setFlipX(direction < 0);
    this.visual.setFlipX(this.flipX);
    this.playVisual('enemy-run');
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 通常攻撃を行う
   * ================================== */
  private attack(time: number): void {
    const slowPercent = time < this.attackSpeedSlowUntil ? this.attackSpeedSlowPercent : 0;
    if (slowPercent === 0) this.attackSpeedSlowPercent = 0;
    this.nextAttackAt = time + this.stats.attackIntervalMs * (1 + slowPercent / 100);
    this.locked = true;
    this.setVelocityX(0);
    this.playVisual('enemy-attack');
    this.scene.time.delayedCall(this.attackWindupMs, () => {
      if (!this.active || this.dead) return;
      if (
        Math.abs(this.player.x - this.x) <= this.attackRange + this.attackReachPadding &&
        Math.abs(this.player.y - this.y) <= this.attackVerticalRange
      ) {
        const isCritical = Math.random() * 100 < this.stats.criticalRate;
        const damage = isCritical
          ? Math.round(this.stats.physicalAttack * (1 + this.stats.criticalDamage / 100))
          : this.stats.physicalAttack;
        const reduction = battleNow(this.scene) < this.witherUntil ? this.witherStacks * 0.05 : 0;
        this.player.receiveDamage(damage * (1 - reduction));
      }
    });
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 敵の種類に応じたアニメーションを再生する
   * ================================== */
  private playVisual(animationKey: string): void {
    const variantKey = `${animationKey}-${this.enemyId}`;
    if (this.scene.anims.exists(variantKey)) animationKey = variantKey;
    if (this.visual.anims.currentAnim?.key !== animationKey) {
      this.visual.play(animationKey, true);
    }
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : アニメーションごとの画像の足元の余白を返す
   * ================================== */
  private getVisualBottomPadding(animationKey: string): number {
    switch (animationKey) {
      case 'enemy-attack': return 12;
      case 'enemy-hurt': return 29;
      case 'enemy-death': return 2;
      default: return 2;
    }
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 敵の表示画像・HPバー・状態アイコンを本体の位置に合わせる
   * ================================== */
  private syncVisualAndHealthBar(): void {
    this.visual.setPosition(
      this.x,
      this.y + this.visualBottomPadding * this.visual.scaleY
    );
    const barY = this.y - this.healthBarOffsetY;
    this.healthBarBackground.setPosition(this.x, barY);
    this.healthBar.setSize(44 * this.health / this.maxHealth, 4)
      .setPosition(
        this.x - 22 + 22 * this.health / this.maxHealth,
        barY
      );
    [...this.statusIcons.values()].forEach((status, i) => status.image.setPosition(this.x + (i - (this.statusIcons.size - 1) / 2) * 26, barY - 20));
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 残りHPの割合に合わせて敵のHPバーの幅と位置を更新する
   * ================================== */
  private updateHealthBar(): void {
    const width = 44 * this.health / this.maxHealth;
    this.healthBar.setSize(width, 4)
      .setPosition(this.x - 22 + width / 2, this.y - this.healthBarOffsetY);
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 画面終了時に表示とイベントを解除する
   * ================================== */
  public override destroy(fromScene?: boolean): void {
    this.visual.destroy();
    this.healthBarBackground.destroy();
    this.healthBar.destroy();
    this.statusIcons.forEach(status => status.image.destroy());
    this.statusIcons.clear();
    super.destroy(fromScene);
  }
}
