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
import { playSkillArt } from './SkillArt';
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
      this.focus(x, y, 420);
      this.light(x, y, color, 124, 215);
      if (!this.reducedMotion) this.sparks(x, y, light, 8, 100, 165, true);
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
      // Periodic regeneration should not mask the player every second.
      if (phase === 'heal' && skill.type !== 'heal') {
        this.sparks(x, y + 20, light, 5, 69, 450, false, true);
        this.ring(x, this.player.y - 4, color, 62, 350);
        return;
      }
      if (skill.type === 'fortify') playSkillArt(this.scene, 'lotus', x, y + 4).setDepth(-.5);
      else if (skill.type !== 'evasion') this.sprite(x, y, sheet, 155, false, true);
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
    const heavy = skill.type === 'charge' || (skill.type === 'maple' && area.length >= 11) || !!cast?.finisher;
    if (skill.type === 'charge') this.beam(area, color, light);
    else if (skill.type === 'maple') this.leafBurst(x, y, area, color, light);
    else if (skill.type === 'multiHit' || skill.type === 'evasion') {
      const veil = skill.type === 'evasion';
      const rising = (cast?.hitIndex ?? 0) % 2 === 1;
      const mid = x + facing * 99;
      const slash = (up: boolean) => playSkillArt(this.scene, veil ? 'veil' : 'flame', mid, y - 6)
        .setFlip(facing < 0, up).setScale(heavy ? 2.1 : 1.9, heavy ? 2.1 : 1.75);
      slash(rising);
      if (heavy) {
        slash(!rising);
        this.focus(mid, y, 310);
        this.petals(mid, y, color, light, 12, 116, 465);
        if (targets.length) this.sound.play('impact', true);
      }
      if (veil && !this.reducedMotion) this.afterimages(facing, color);
    } else if (skill.type === 'continuous') {
      playSkillArt(this.scene, 'surf', x + facing * 77, this.player.y - 30).setFlipX(facing < 0);
    } else if (skill.type === 'slowAttack' && !targets.length) {
      playSkillArt(this.scene, 'vines', x + facing * 87, y);
    }

    // Keep impact flashes on real targets. A missed swing still draws its trail.
    targets.slice(0, 6).forEach(target => {
      const hitY = target.y - 34;
      if (skill.type === 'slowAttack') playSkillArt(this.scene, 'vines', target.x, hitY);
      if (skill.type === 'balanced' || skill.type === 'maple') this.sprite(target.x, hitY, sheet, 136, facing < 0);
      this.light(target.x, hitY, color, heavy ? 165 : 102, 200);
      this.sparks(target.x, hitY, light, heavy ? 11 : 5, heavy ? 112 : 69, 280);
      this.hitMark(target.x, hitY, color, light, facing, heavy);
    });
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
  private sprite(x: number, y: number, sheet: string, size: number, flip = false, behind = false): void {
    const key = `skill-effect-${sheet}`;
    if (!this.scene.anims.exists(key)) return;
    // Preserve the artwork's white-hot core instead of multiplying every pixel by a flat tint.
    const sprite = this.scene.add.sprite(x, y, key).setDisplaySize(size, size).setFlipX(flip)
      .setDepth(behind ? -.4 : 32).setAlpha(behind ? .72 : 1).setBlendMode(Phaser.BlendModes.ADD).play(key);
    sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => sprite.destroy());
  }

  private focus(x: number, y: number, duration: number): void {
    if (this.reducedMotion) return;
    const shade = this.scene.add.image(x, y, 'battle-glow').setDepth(-.8)
      .setDisplaySize(600, 380).setTint(0x100b29).setAlpha(.62);
    this.fade(shade, duration, { ease: 'Quad.In' });
  }

  private afterimages(direction: number, color: number): void {
    const p = this.player;
    for (let i = 1; i <= 3; i++) {
      const ghost = this.scene.add.image(p.x, p.y, p.texture.key, p.frame.name)
        .setOrigin(p.originX, p.originY).setFlipX(p.flipX).setScale(p.scaleX, p.scaleY)
        .setDepth(p.depth - .1).setTintFill(color).setAlpha(.64 - i * .1);
      this.fade(ghost, 190 + i * 65, { x: p.x - direction * i * 21, ease: 'Quad.Out' });
    }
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
    const x = this.player.x + dir * left;
    const y = this.player.y - 30;
    const mid = x + dir * length / 2;
    this.focus(mid, y, 395);
    playSkillArt(this.scene, 'sunbeam', mid, y).setFlipX(dir < 0).setDisplaySize(length * 176 / 160, 120);
    const corona = this.solarDisc().setDepth(33).setPosition(x, y);
    this.fade(corona, 380, { scale: this.reducedMotion ? 1 : 1.6, ease: 'Quad.In' });
    this.ring(x, y, light, 78, 350, false);
    this.light(x, y, color, 174, 360);
    this.light(x + dir * length, y, color, 135, 310);
    this.sparks(x + dir * length, y, light, 10, 79, 340);
  }

  private solarDisc(): Phaser.GameObjects.Graphics {
    const sun = this.scene.add.graphics({ y: -30 });
    sun.lineStyle(1.5, 0xffef9b).strokeCircle(0, 0, 22);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      const r = i % 2 ? 29 : 38;
      sun.fillStyle(i % 2 ? 0xffac20 : 0xffee77).fillTriangle(
        Math.cos(a - .17) * 17, Math.sin(a - .17) * 17,
        Math.cos(a) * r, Math.sin(a) * r,
        Math.cos(a + .17) * 17, Math.sin(a + .17) * 17);
    }
    return sun.fillStyle(0xff7511).fillCircle(0, 0, 17)
      .fillStyle(0xffdc2f).fillCircle(0, 0, 14).fillStyle(0xfffce4).fillCircle(0, 0, 10);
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
    const start = battleNow(this.scene);
    const sun = aim && this.solarDisc();
    const guide = aim && this.scene.add.graphics({ y: -30 });
    if (guide && aim) {
      guide.fillStyle(color, .10).fillRect(aim.left, -9, aim.length, 18);
      guide.lineStyle(2, color, .62).lineBetween(aim.left, 0, aim.left + aim.length, 0);
      for (let dx = 16; dx < aim.length; dx += 32) {
        const u = aim.left + dx;
        guide.lineBetween(u - 5, -4, u, 0).lineBetween(u, 0, u - 5, 4);
      }
      aura.add(guide);
      if (sun) aura.add(sun);
    }
    const follow = (): void => {
      if (!aura.active) { this.followers.delete(follow); return; }
      if (!this.player.active || this.player.health <= 0) { aura.destroy(); return; }
      aura.setPosition(this.player.x, this.player.y);
      const dir = this.player.flipX ? -1 : 1;
      guide?.setScale(dir, 1);
      if (sun && aim) {
        const t = Math.min(1, (battleNow(this.scene) - start) / duration);
        sun.setX(dir * (aim.left + 16)).setScale(.26 + .85 * t);
        if (!this.reducedMotion) sun.rotation = 2 * t + 4 * t * t;
      }
    };
    this.followers.add(follow);
    follow();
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
    const trail = this.scene.add.graphics().setDepth(33);
    const orb = this.scene.add.image(startX, startY, 'battle-glow').setDisplaySize(68, 68).setTint(color)
      .setDepth(34).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.addCounter({ from: 0, to: 1, duration: 220, onUpdate: tween => {
      const t = tween.getValue() ?? 0;
      trail.clear();
      const steps = this.reducedMotion ? 2 : 8;
      for (let i = steps; i >= 0; i--) {
        const u = Math.max(0, t - i * .042);
        const x = Phaser.Math.Linear(startX, target.x, u);
        const y = Phaser.Math.Linear(startY, target.y - 34, u) - Math.sin(u * Math.PI) * (this.reducedMotion ? 15 : 53);
        const r = 9 - i;
        trail.fillStyle(0xff5912, 1 - i / 10).fillCircle(x, y, r + 2);
        trail.fillStyle(i ? 0xffcb42 : 0xfffdd4).fillCircle(x, y, r);
        if (!i) orb.setPosition(x, y);
      }
    }, onComplete: () => { orb.destroy(); trail.destroy(); } });
  }

  private petals(x: number, y: number, color: number, light: number, count: number, radius: number, ms: number): void {
    if (this.reducedMotion) { count = Math.min(4, count); radius *= .6; }
    for (let i = 0; i < count; i++) {
      const a = (i + .36) * Math.PI * 2 / count;
      const petal = this.scene.add.graphics({ x, y }).setDepth(34).setRotation(a);
      petal.fillStyle(i % 3 ? color : light).fillTriangle(-7, 0, 3, -4, 8, 0)
        .fillTriangle(-7, 0, 3, 4, 8, 0).fillStyle(light).fillRect(-2, -2, 6, 2);
      this.fade(petal, ms, { x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius * .65 - 14,
        rotation: a + (this.reducedMotion ? 0 : 1.15), scale: .35, ease: 'Cubic.Out' });
    }
  }

  private hitMark(x: number, y: number, color: number, light: number, dir: number, heavy: boolean): void {
    const mark = this.scene.add.graphics({ x, y }).setDepth(37).setScale(dir * .62, .62);
    const reach = heavy ? 64 : 35;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 - .28;
      const dx = Math.cos(a), dy = Math.sin(a);
      const r = reach * (i % 2 ? .45 : 1);
      const w = heavy ? 7 : 4;
      mark.fillStyle(color).fillTriangle(-dy * w, dx * w, dy * w, -dx * w, dx * r, dy * r);
      mark.fillStyle(light).fillTriangle(-dy * 2, dx * 2, dy * 2, -dx * 2, dx * r * .86, dy * r * .86);
    }
    mark.fillStyle(0xffffff).fillCircle(0, 0, heavy ? 8 : 5);
    this.fade(mark, heavy ? 235 : 140, { scaleX: dir * 1.16, scaleY: 1.16, ease: 'Sine.Out' });
  }

  private recovery(x: number, y: number, color: number, light: number): void {
    this.petals(x, y - 7, color, light, 9, 58, 530);
    if (!this.reducedMotion) {
      for (let i = 0; i < 9; i++) {
        const dx = (i * 31 % 100) - 50;
        const rain = this.scene.add.graphics({ x: x + dx, y: y - 110 + i % 4 * 12 }).setDepth(28);
        rain.fillStyle(color, .8).fillTriangle(0, -24, -3, 0, 2, 0).fillStyle(light).fillRect(-1, -10, 2, 12);
        this.fade(rain, 355, { delay: i * 31, y: y + 34, ease: 'Quad.In' });
      }
    }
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
    const leaves = this.scene.add.graphics({ x, y }).setDepth(29).setScale(.45);
    const radius = diameter * .48;
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const u = Math.cos(a), v = Math.sin(a);
      const px = u * radius, py = v * radius * .44;
      leaves.fillStyle(i % 2 ? 0xff942d : color, .96)
        .fillTriangle(px, py, px + 17 * v, py - 9 * u, px - 7 * u, py - 6 * v)
        .fillTriangle(px, py, px - 20 * v, py + 10 * u, px - 7 * u, py - 6 * v);
    }
    this.fade(leaves, 420, { scale: 1.14, rotation: this.reducedMotion ? 0 : .35, ease: 'Quad.Out' });
    this.petals(x, y, color, light, area.length >= 11 ? 14 : 9, diameter * .34, 480);
  }
}
