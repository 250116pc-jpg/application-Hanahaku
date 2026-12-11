/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250056、250116
 * 氏名：斎藤永聖、中村伊安
 * ================================== */
import { SkillSound } from './SkillSound';
import { playSe } from '../../audio/BgmManager';
import { battleNow } from './BattleClock';
import Phaser from 'phaser';
import type { Player, CombatTarget, SkillVisualPhase, SkillCastVisual } from './Player';
import { SkillCutIn } from './SkillCutIn';
import type { ServerFlowerSkill } from './SkillApi';
import { ensureBattleTextures } from './StageAtmosphere';

/* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
 * 処理内容 : スキル演出を定義する
 * ================================== */
const palettes: Record<ServerFlowerSkill['type'], [number, number, string]> = {
  multiHit: [0xff623d, 0xffd18b, '01_fire_slash'],
  defensiveRecovery: [0x75bbff, 0xe2f4ff, '02_guard_buff'],
  charge: [0xffb83e, 0xffffdf, '03_sun_beam'],
  balanced: [0xffa349, 0xffe6aa, '04_homing_orb'],
  continuous: [0x38bcff, 0xc9ffff, '05_water_burst'],
  maple: [0xe75849, 0xffca76, '06b_leaf_red'],
  fortify: [0x6eb7ff, 0xe3f3ff, '07_fortify'],
  slowAttack: [0xaaa2ff, 0xf3e3ff, '08_debuff'],
  heal: [0x73e9b0, 0xf3ffdf, '09_heal'],
  evasion: [0xa98bff, 0xeae2ff, '10_stealth'],
};

const trialSounds: Partial<Record<ServerFlowerSkill['type'], Partial<Record<SkillVisualPhase, string>>>> = {
  multiHit: { impact: 'skill-zinnia' },
  charge: { charge: 'skill-sunflower-charge', impact: 'skill-sunflower-beam' },
  balanced: { cast: 'skill-sarusuberi' },
  continuous: { cast: 'skill-mukuge' },
  maple: { buff: 'skill-kochia-green', impact: 'skill-kochia-red' },
  // Healing Spell Impacts by Lentikula (CC0).
  defensiveRecovery: { cast: 'skill-suiren' },
  heal: { cast: 'skill-ajisai' },
  // Shield and Debuff: https://game-no-oto.com/category/fantasy
  fortify: { buff: 'skill-hasu' },
  slowAttack: { impact: 'skill-rurimatsuri' },
  evasion: { cast: 'skill-hangesho' },
};
const trialSoundKeys = Object.values(trialSounds).flatMap(sounds => Object.values(sounds));

/** World-space spell choreography. HUD stays above all lights and overlays. */
export class SkillEffects {
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 状態・能力値・操作対象を保持する
   * ================================== */
  private readonly scene: Phaser.Scene;
  private readonly player: Player;
  private readonly followers = new Set<() => void>();
  private readonly auras = new Map<string, Phaser.GameObjects.Container>();
  private lastShake = -1000;
  private readonly sound: SkillSound;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly cutIn: SkillCutIn;

  /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
   * 処理内容 : 演出用の画像・効果音と更新・終了処理を準備する
   * ================================== */
  constructor(scene: Phaser.Scene, player: Player) {
    this.scene = scene;
    this.player = player;
    this.sound = new SkillSound(scene);
    this.cutIn = new SkillCutIn(scene);
    ensureBattleTextures(scene);
    const update = (): void => this.followers.forEach(follow => follow());
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, update);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, update);
      this.cutIn.clear();
      this.followers.clear();
      this.auras.clear();
      for (const key of trialSoundKeys) scene.sound.stopByKey(key);
    });
  }

  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 音声の再生状態と音量を管理する
   * ================================== */
  private playSound(type: ServerFlowerSkill['type'], phase: SkillVisualPhase): void {
    if (phase === 'projectile') return;
    const sounds = trialSounds[type];
    const key = sounds?.[phase];
    if (key && this.scene.cache.audio.exists(key)) {
      if (!this.scene.sound.getAllPlaying().some(sound => sound.key === key)) {
        playSe(this.scene, key, 0.4);
      }
      return;
    }

    const beamImpact = type === 'charge' && phase === 'impact';
    const hasTrialAudio = sounds && Object.values(sounds).some(sound => this.scene.cache.audio.exists(sound));
    if (!hasTrialAudio || beamImpact) this.sound.play(phase, beamImpact);
  }

  play(skill: Pick<ServerFlowerSkill, 'type' | 'durationMs'> & Partial<Pick<ServerFlowerSkill, 'name' | 'category'>>, phase: SkillVisualPhase, targets: readonly CombatTarget[],
    area: readonly (readonly number[])[], cast?: SkillCastVisual): void {
    /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 発動段階に合わせてスキル名・発光・溜め演出を表示する
     * ================================== */
    if (!this.player.active || this.player.health <= 0) return;
    this.playSound(skill.type, phase);
    let [color, light, sheet] = palettes[skill.type];
    if (skill.type === 'maple' && phase !== 'impact' && !cast?.mapleRed) {
      color = 0x85dd9e; light = 0xe5ffb9; sheet = '06a_leaf_green';
    }
    const x = this.player.x;
    const y = this.player.y - 38;
    if (phase === 'cast') {
      this.cutIn.show({ type: skill.type, name: skill.name ?? 'スキル', category: skill.category ?? '' }, color, light, cast?.flowerId, cast?.mapleRed);
      this.light(x, y, color, 144, 255);
      this.ring(x, this.player.y - 4, color, 76, 300);
      this.petals(x, y, color, light, 8, 75, 460);
      return;
    }
    if (phase === 'charge') {
      this.aura('charge', color, skill.durationMs, this.beamSpan(area));
      const starts = battleNow(this.scene);
      const timer = this.scene.time.addEvent({ delay: 100, repeat: Math.max(0, Math.ceil(skill.durationMs / 100) - 1), callback: () => {
        if (!this.player.active || this.player.health <= 0) { timer.remove(); return; }
        const progress = Math.min(1, (battleNow(this.scene) - starts) / skill.durationMs);
        this.sparks(this.player.x, this.player.y - 38, light, 3, 95 + progress * 60, 260, true);
      } });
      return;
    }
    if (phase === 'projectile') {
      targets.forEach(target => this.projectile(target, color));
      return;
    }
    if (phase === 'buff' || phase === 'heal') {
      this.sprite(x, y, sheet, phase === 'heal' ? 160 : 200);
      this.light(x, y, color, 190, 450);
      this.ring(x, this.player.y - 4, light, 108, 520);
      if (phase === 'heal') this.recovery(x, y, color, light);
      else if (skill.type === 'fortify' || skill.type === 'defensiveRecovery') this.guardBloom(x, y, color, light);
      else this.petals(x, y, color, light, 7, 64, 450);
      if (phase === 'buff') this.aura(skill.type, color, skill.durationMs || 1500);
      return;
    }
    // Visuals are emitted in the same callback as damage, never staggered by target index.
    const facing = this.player.flipX ? -1 : 1;
    if (skill.type === 'charge') this.beam(area, color, light);
    else if (skill.type === 'maple') this.leafBurst(x, y, area, color, light);
    else if (skill.type === 'multiHit' || skill.type === 'evasion') {
      this.slash(x + facing * 35, y, color, light, facing, 1);
    } else if (skill.type === 'continuous') {
      this.wave(area, color);
    }
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 命中対象へスプライト・発光・粒子と画面揺れを表示する
     * ================================== */
    const points = targets.length ? targets : [{ x: x + facing * 80, y: this.player.y }];
    points.slice(0, 6).forEach(target => {
      const hitY = target.y - 34;
      if (skill.type !== 'charge') this.sprite(target.x, hitY, sheet, 170, facing < 0);
      this.light(target.x, hitY, color, skill.type === 'charge' ? 185 : 116, 245);
      this.sparks(target.x, hitY, light, targets.length ? 9 : 4, skill.type === 'charge' ? 105 : 72, 290);
      if (targets.length) this.hitMark(target.x, hitY, color, light, facing, skill.type === 'charge');
      if (skill.type === 'slowAttack') {
        const seal = this.scene.add.graphics({ x: target.x, y: hitY }).setDepth(35);
        seal.lineStyle(2, color, .85).strokeCircle(0, 0, 32);
        for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; seal.lineBetween(Math.cos(a) * 20, Math.sin(a) * 20, Math.cos(a) * 40, Math.sin(a) * 40); }
        this.fade(seal, 650, { rotation: 1, scale: 1.4 });
      }
    });
    const heavy = skill.type === 'charge' || (skill.type === 'maple' && area.length >= 11);
    if (!this.reducedMotion && heavy && targets.length && battleNow(this.scene) - this.lastShake >= 200) {
      this.lastShake = battleNow(this.scene);
      this.scene.cameras.main.shake(115, .0025);
    }
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 演出を薄くして消去する
   * ================================== */
  private fade(object: Phaser.GameObjects.GameObject, duration: number, extra: object = {}): void {
    this.scene.tweens.add({ targets: object, alpha: 0, duration, ...extra, onComplete: () => object.destroy() });
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 命中位置などに広がる発光を表示する
   * ================================== */
  private light(x: number, y: number, color: number, size: number, duration: number): void {
    const glow = this.scene.add.image(x, y, 'battle-glow').setTint(color).setDisplaySize(size, size)
      .setBlendMode(Phaser.BlendModes.ADD).setAlpha(.55).setDepth(24);
    this.fade(glow, duration, { scaleX: glow.scaleX * 1.5, scaleY: glow.scaleY * 1.5 });
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 広がる輪の演出を表示する
   * ================================== */
  private ring(x: number, y: number, color: number, size: number, duration: number, ground = true): void {
    const ring = this.scene.add.ellipse(x, y, size, ground ? size * .27 : size, color, .05)
      .setStrokeStyle(2, color, .8).setBlendMode(Phaser.BlendModes.ADD).setDepth(25).setScale(.3);
    this.fade(ring, duration, { scale: 1.5, ease: 'Cubic.Out' });
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 散開・集合・上昇する光の粒子を表示する
   * ================================== */
  private sparks(x: number, y: number, color: number, count: number, radius: number, duration: number, gather = false, rise = false): void {
    if (this.reducedMotion) count = Math.ceil(count / 2);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const distance = radius * (.4 + Math.random() * .6);
      const dx = Math.cos(a) * distance;
      const dy = rise ? -distance : Math.sin(a) * distance * .7;
      const spark = this.scene.add.image(gather ? x + dx : x, gather ? y + dy : y, 'battle-spark')
        .setTint(i % 3 === 0 ? 0xffffff : color).setScale(.4 + Math.random() * .6)
        .setRotation(a).setBlendMode(Phaser.BlendModes.ADD).setDepth(36);
      this.scene.tweens.add({ targets: spark, x: gather ? x : x + dx, y: gather ? y : y + dy,
        scale: 0, alpha: 0, duration: duration * (.7 + Math.random() * .3), ease: gather ? 'Cubic.In' : 'Cubic.Out', onComplete: () => spark.destroy() });
    }
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : スキル用スプライトシートをアニメーション再生する
   * ================================== */
  private sprite(x: number, y: number, sheet: string, size: number, flip = false): void {
    const key = `skill-effect-${sheet}`;
    if (!this.scene.anims.exists(key)) return;
    // Preserve the artwork's white-hot core instead of multiplying every pixel by a flat tint.
    const sprite = this.scene.add.sprite(x, y, key).setDisplaySize(size, size).setFlipX(flip)
      .setDepth(32).setBlendMode(Phaser.BlendModes.ADD).play(key);
    sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => sprite.destroy());
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 向きと大きさに合わせた斬撃を表示する
   * ================================== */
  private slash(x: number, y: number, color: number, light: number, direction: number, scale: number): void {
    const arc = this.scene.add.graphics({ x, y }).setDepth(34).setBlendMode(Phaser.BlendModes.ADD);
    arc.lineStyle(19, color, .15).beginPath().arc(0, 0, 65, -1.3, 1.3).strokePath();
    arc.lineStyle(7, color, .85).beginPath().arc(0, 0, 65, -1.3, 1.3).strokePath();
    arc.lineStyle(2, light, 1).beginPath().arc(0, 0, 63, -1.2, 1.2).strokePath();
    arc.setScale(direction * scale, scale).setRotation(-.6 * direction);
    this.fade(arc, 230, { rotation: .6 * direction, x: x + 25 * direction });
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 攻撃範囲に沿って光線を表示する
   * ================================== */
  private beamSpan(area: readonly (readonly number[])[]): { left: number; length: number } | undefined {
    const originRow = area.findIndex(row => row.includes(1));
    if (originRow < 0) return;
    const originColumn = area[originRow].indexOf(1);
    const cells = area[originRow].flatMap((cell, i) => cell === 2 ? [i - originColumn] : []);
    if (!cells.length) return;
    return { left: (Math.min(...cells) - .5) * 40, length: (Math.max(...cells) - Math.min(...cells) + 1) * 40 };
  }

  private beam(area: readonly (readonly number[])[], color: number, light: number): void {
    const span = this.beamSpan(area);
    if (!span) return;
    const { left, length } = span;
    const dir = this.player.flipX ? -1 : 1;
    const beam = this.scene.add.graphics({ x: this.player.x, y: this.player.y - 30 }).setDepth(30)
      .setScale(dir, this.reducedMotion ? .8 : .12);
    const end = left + length;
    beam.fillStyle(color, .2).fillTriangle(left, -26, end, 0, left, 26);
    beam.fillStyle(color, .9).fillTriangle(left, -14, end, 0, left, 14);
    beam.fillStyle(light, 1).fillTriangle(left, -5, end, 0, left, 5);
    beam.lineStyle(2, color, .8).lineBetween(left, -24, end, 0).lineBetween(left, 24, end, 0);
    beam.lineStyle(3, light, .95).strokeEllipse(left + 4, 0, 14, 58);
    for (let i = 0; i < 6; i++) {
      const px = left + length * (i + .4) / 7;
      beam.lineStyle(1, light, .78).lineBetween(px, -18, Math.min(end, px + 28), -12)
        .lineBetween(px, 18, Math.min(end, px + 28), 12);
    }
    this.scene.tweens.add({ targets: beam, scaleY: 1, duration: 60, ease: 'Cubic.Out' });
    this.fade(beam, 290, { delay: 70, scaleY: this.reducedMotion ? .82 : .33, ease: 'Cubic.In' });
    this.ring(this.player.x + dir * left, this.player.y - 30, light, 56, 370, false);
    this.light(this.player.x, this.player.y - 30, color, 182, 340);
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 攻撃範囲に沿って波状の演出を表示する
   * ================================== */
  private wave(area: readonly (readonly number[])[], color: number): void {
    const row = area.find(r => r.includes(1));
    const reach = row ? (row.lastIndexOf(2) - row.indexOf(1)) * 40 : 120;
    const dir = this.player.flipX ? -1 : 1;
    for (let i = 1; i <= 3; i++) {
      const wave = this.scene.add.graphics({ x: this.player.x + dir * reach * i / 3, y: this.player.y - 24 }).setDepth(28).setScale(dir, 1);
      wave.lineStyle(8, color, .65).beginPath().arc(-24, 0, 35, -1.09, 1.07).strokePath();
      wave.lineStyle(2, 0xc9ffff, .95).beginPath().arc(-22, -1, 35, -1.03, .82).strokePath();
      this.fade(wave, 300, { scaleY: 1.23, y: wave.y - 12 });
    }
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 主人公を追従する強化・溜めのオーラを表示する
   * ================================== */
  private aura(key: string, color: number, duration: number, aim?: { left: number; length: number }): void {
    const charging = key === 'charge';
    this.auras.get(key)?.destroy();
    const aura = this.scene.add.container(this.player.x, this.player.y).setDepth(22);
    this.auras.set(key, aura);
    const glow = this.scene.add.image(0, -32, 'battle-glow').setTint(color).setDisplaySize(charging ? 185 : 125, charging ? 185 : 125)
      .setBlendMode(Phaser.BlendModes.ADD).setAlpha(charging ? .5 : .2);
    const seal = this.scene.add.graphics();
    seal.lineStyle(2, color, .65).strokeEllipse(0, -3, 85, 24);
    seal.lineStyle(1, 0xfff1cf, .6).strokeEllipse(0, -3, 65, 18);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; seal.fillStyle(color, .9).fillRect(Math.cos(a) * 40 - 2, -3 + Math.sin(a) * 10 - 2, 4, 4); }
    aura.add([glow, seal]);
    const guide = aim && this.scene.add.graphics({ y: -30 });
    if (guide && aim) {
      guide.fillStyle(color, .10).fillRect(aim.left, -9, aim.length, 18);
      guide.lineStyle(2, color, .62).lineBetween(aim.left, 0, aim.left + aim.length, 0);
      for (let dx = 16; dx < aim.length; dx += 32) {
        const u = aim.left + dx;
        guide.lineBetween(u - 5, -4, u, 0).lineBetween(u, 0, u - 5, 4);
      }
      aura.add(guide);
    }
    const follow = (): void => {
      if (!aura.active) { this.followers.delete(follow); return; }
      if (!this.player.active || this.player.health <= 0) { aura.destroy(); return; }
      aura.setPosition(this.player.x, this.player.y);
      guide?.setScale(this.player.flipX ? -1 : 1, 1);
    };
    this.followers.add(follow);
    aura.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.followers.delete(follow);
      if (this.auras.get(key) === aura) this.auras.delete(key);
      this.scene.tweens.killTweensOf(glow);
    });
    this.scene.tweens.add({ targets: glow, alpha: charging ? .9 : .38, duration: 650, yoyo: true, repeat: -1 });
    this.scene.time.delayedCall(duration, () => { if (aura.active) this.fade(aura, 160); });
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 主人公から対象へ飛ぶ光弾を表示する
   * ================================== */
  private projectile(target: CombatTarget, color: number): void {
    const startX = this.player.x;
    const startY = this.player.y - 40;
    const orb = this.scene.add.image(startX, startY, 'battle-glow').setDisplaySize(48, 48).setTint(color)
      .setDepth(31).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.addCounter({ from: 0, to: 1, duration: 220, onUpdate: tween => {
      const t = tween.getValue() ?? 0;
      orb.setPosition(Phaser.Math.Linear(startX, target.x, t), Phaser.Math.Linear(startY, target.y - 34, t) - Math.sin(t * Math.PI) * 45);
    }, onComplete: () => orb.destroy() });
  }

  private petals(x: number, y: number, color: number, light: number, count: number, radius: number, ms: number): void {
    if (this.reducedMotion) { count = Math.min(4, count); radius *= .6; }
    for (let i = 0; i < count; i++) {
      const a = (i + .36) * Math.PI * 2 / count;
      const petal = this.scene.add.ellipse(x, y, i % 2 ? 13 : 9, 4, i % 3 ? color : light, .95)
        .setDepth(34).setRotation(a);
      this.fade(petal, ms, { x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius * .65 - 14,
        rotation: a + (this.reducedMotion ? 0 : 1.15), scale: .35, ease: 'Cubic.Out' });
    }
  }

  private hitMark(x: number, y: number, color: number, light: number, dir: number, heavy: boolean): void {
    const mark = this.scene.add.graphics({ x, y }).setDepth(37).setScale(dir * .62, .62);
    const reach = heavy ? 36 : 23;
    mark.fillStyle(color, .8).fillTriangle(-reach, 5, -4, -8, reach, -5);
    mark.fillStyle(light, 1).fillTriangle(-reach, 2, -3, -4, reach, -3);
    mark.lineStyle(2, light, .95).lineBetween(-10, -reach * .65, 8, reach * .65);
    this.fade(mark, heavy ? 245 : 175, { scaleX: dir * 1.23, scaleY: 1.23, ease: 'Cubic.Out' });
  }

  private recovery(x: number, y: number, color: number, light: number): void {
    this.petals(x, y - 7, color, light, 9, 58, 530);
    for (const [dx, dy, size] of [[-31, -4, 6], [6, -22, 9], [34, 3, 5]]) {
      const cross = this.scene.add.graphics({ x: x + dx, y: y + dy }).setDepth(36);
      cross.lineStyle(6, color, .64).lineBetween(-size, 0, size, 0).lineBetween(0, -size, 0, size);
      cross.lineStyle(2, light, 1).lineBetween(-size, 0, size, 0).lineBetween(0, -size, 0, size);
      this.fade(cross, 480, { y: cross.y - (this.reducedMotion ? 12 : 33), ease: 'Sine.Out' });
    }
  }

  private guardBloom(x: number, y: number, color: number, light: number): void {
    const crest = this.scene.add.graphics({ x, y }).setDepth(27).setScale(.82);
    const border = [new Phaser.Geom.Point(-36, -22), new Phaser.Geom.Point(0, -38), new Phaser.Geom.Point(36, -22),
      new Phaser.Geom.Point(29, 17), new Phaser.Geom.Point(0, 36), new Phaser.Geom.Point(-29, 17)];
    crest.fillStyle(color, .17).fillPoints(border, true).lineStyle(3, color, .92).strokePoints(border, true);
    crest.lineStyle(1.5, light, .9).strokeEllipse(0, 14, 55, 13);
    this.fade(crest, 470, { scale: this.reducedMotion ? 1 : 1.22, ease: 'Cubic.Out' });
    this.petals(x, y, color, light, 6, 68, 420);
  }

  private leafBurst(x: number, y: number, area: readonly (readonly number[])[], color: number, light: number): void {
    const diameter = Math.max(100, (Math.max(...area.map(row => row.length)) - 1) * 40);
    this.ring(x, this.player.y - 1, light, diameter * .8, 495);
    this.petals(x, y, color, light, area.length >= 11 ? 14 : 9, diameter * .34, 480);
  }
}
