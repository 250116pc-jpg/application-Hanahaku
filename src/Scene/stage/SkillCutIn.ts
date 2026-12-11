import Phaser from 'phaser';
import formation from '../../../php/flower/formation.json';
import type { ServerFlowerSkill } from './SkillApi';

const flowerNames = new Map(formation.characters.map(flower => [flower.id, flower.species]));
const ink = 0x121822;

type Crest = 'burst' | 'shield' | 'sun' | 'orbit' | 'wave' | 'leaf' | 'lotus' | 'bind' | 'rain' | 'veil';
const crests: Record<ServerFlowerSkill['type'], Crest> = {
  multiHit: 'burst', defensiveRecovery: 'shield', charge: 'sun', balanced: 'orbit',
  continuous: 'wave', maple: 'leaf', fortify: 'lotus', slowAttack: 'bind', heal: 'rain', evasion: 'veil',
};

/** Short, non-interactive overlay; it never touches the combat clock or input. */
export class SkillCutIn {
  private active?: Phaser.GameObjects.Container;
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  private readonly scene: Phaser.Scene;
  private hold?: Phaser.Time.TimerEvent;

  constructor(scene: Phaser.Scene) { this.scene = scene; }

  clear(): void {
    this.hold?.remove();
    this.hold = undefined;
    const previous = this.active;
    this.active = undefined;
    if (!previous?.scene) return;
    this.scene.tweens.killTweensOf(previous);
    previous.destroy();
  }

  show(skill: Pick<ServerFlowerSkill, 'type' | 'name' | 'category'>, color: number, light: number,
    flowerId?: number, mapleRed?: boolean): void {
    this.clear();
    const scene = this.scene;
    const reduced = this.reduceMotion.matches;
    const x = scene.scale.width / 2;
    const y = Math.min(112, scene.scale.height * .18);
    const size = Math.min(1, (scene.scale.width - 32) / 544);
    const panel = scene.add.container(x - (reduced ? 0 : 34), y)
      .setName('flower-skill-cut-in').setDepth(1985).setScale(size * (reduced ? 1 : .98)).setAlpha(0);
    this.active = panel;

    const g = scene.add.graphics();
    const points = (pairs: [number, number][]) => pairs.map(([px, py]) => new Phaser.Geom.Point(px, py));
    g.fillStyle(0x0c0e16, .82).fillPoints(points([[-265, -30], [269, -30], [235, 45], [-269, 45]]), true);
    g.fillStyle(ink, .96).fillPoints(points([[-254, -38], [267, -38], [227, 35], [-267, 35]]), true);
    g.fillStyle(color, .22).fillPoints(points([[-253, -38], [-113, -38], [-150, 35], [-267, 35]]), true);
    g.fillStyle(color, .1).fillPoints(points([[175, -38], [267, -38], [227, 35], [146, 35]]), true);
    g.fillStyle(color, .88).fillPoints(points([[-253, -38], [-240, -38], [-265, 35], [-274, 35]]), true);
    g.lineStyle(2, light, .85).lineBetween(-244, -37, 267, -37).lineBetween(-252, 34, 227, 34);
    g.lineStyle(1, color, .68).lineBetween(-129, 21, 200, 21).lineBetween(235, 38, 259, -6);
    for (let i = 0; i < 3; i++) {
      const px = 183 + i * 11;
      g.fillStyle(light, .52 + .12 * i).fillPoints(points([[px, 27], [px + 4, 23], [px + 8, 27], [px + 4, 31]]), true);
    }

    const px = -195;
    g.fillStyle(ink, .82).fillCircle(px, -2, 33);
    g.lineStyle(2, color, 1).strokeCircle(px, -2, 34);
    g.lineStyle(1, light, .79).strokeCircle(px, -2, 39);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      g.lineBetween(px + Math.cos(a) * 36, -2 + Math.sin(a) * 36, px + Math.cos(a) * 42, -2 + Math.sin(a) * 42);
    }
    const portraitKey = flowerId === undefined ? 'stage-flower' : `stage-flower-${flowerId}`;
    const portraitTexture = scene.textures.exists(portraitKey) ? portraitKey : 'stage-flower';
    const portrait = scene.textures.exists(portraitTexture) ? scene.add.image(px, -2, portraitTexture) : undefined;
    if (portrait) portrait.setScale(58 / Math.max(portrait.width, portrait.height));

    const title = scene.add.text(-131, -15, skill.name || 'スキル', {
      fontFamily: '"Yu Mincho", "Noto Serif JP", serif', fontStyle: 'bold', fontSize: '30px',
      color: '#fff8ed', stroke: '#111521', strokeThickness: 3,
    }).setOrigin(0, 0);
    if (title.width > 320) title.setScale(320 / title.width);
    const labelText = flowerNames.get(flowerId ?? -1) ?? '花スキル';
    const form = skill.type === 'maple' ? (mapleRed ? '赤の形態' : '緑の形態') : skill.category;
    const label = scene.add.text(-130, -28, [labelText, form].filter(Boolean).join('  ／  '), {
      fontFamily: '"Yu Gothic", sans-serif', fontSize: '13px', fontStyle: 'bold',
      color: Phaser.Display.Color.IntegerToColor(light).rgba,
      stroke: '#151821', strokeThickness: 2,
    }).setOrigin(0, .5);
    if (label.width > 330) label.setScale(330 / label.width);
    drawCrest(g, crests[skill.type], 218, -7, light);
    panel.add([g, ...(portrait ? [portrait] : []), title, label]).setScrollFactor(0, 0, true);

    const release = (): void => {
      this.hold = undefined;
      if (this.active !== panel || !panel.scene) return;
      scene.tweens.add({
        targets: panel, x: x + (reduced ? 0 : 20), alpha: 0, duration: reduced ? 110 : 145, ease: 'Sine.In',
        onComplete: () => { if (this.active === panel) this.active = undefined; panel.destroy(); },
      });
    };
    scene.tweens.add({
      targets: panel, x, alpha: 1, scaleX: size, scaleY: size, duration: reduced ? 70 : 105,
      ease: 'Cubic.Out', onComplete: () => {
        if (this.active === panel && panel.scene) this.hold = scene.time.delayedCall(skill.type === 'charge' ? 515 : 395, release);
      },
    });
  }
}

function drawCrest(g: Phaser.GameObjects.Graphics, kind: Crest, x: number, y: number, color: number): void {
  const line = (a: number, b: number, c: number, d: number) => g.lineBetween(x + a, y + b, x + c, y + d);
  g.lineStyle(2, color, .9);
  switch (kind) {
    case 'burst':
      line(-12, 10, 7, -12); line(-4, 12, 14, -8); line(-13, 1, 1, -14); break;
    case 'shield':
      line(-10, -10, 10, -10); line(-10, -10, -8, 4); line(10, -10, 8, 4);
      line(-8, 4, 0, 12); line(8, 4, 0, 12); line(0, -5, 0, 6); break;
    case 'sun':
      g.strokeCircle(x, y, 6);
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; line(Math.cos(a) * 9, Math.sin(a) * 9, Math.cos(a) * 14, Math.sin(a) * 14); }
      break;
    case 'orbit':
      g.strokeEllipse(x, y, 26, 11).fillStyle(color, 1).fillCircle(x + 10, y - 4, 3).fillCircle(x - 5, y + 2, 3); break;
    case 'wave':
      for (let i = -1; i <= 1; i++) g.beginPath().arc(x - 7, y + i * 7 + 2, 6, 3.2, 5.8).arc(x + 5, y + i * 7 - 2, 6, .0, 2.6).strokePath();
      break;
    case 'leaf':
      line(-10, 10, 10, -10); line(-10, 10, -10, -1); line(-10, -1, 10, -10);
      line(10, -10, 7, 6); line(7, 6, -10, 10); break;
    case 'lotus':
      line(-13, 0, -6, 10); line(-6, 10, 6, 10); line(6, 10, 13, 0);
      line(-13, 0, -5, 4); line(-5, 4, 0, -11); line(0, -11, 5, 4); line(5, 4, 13, 0); break;
    case 'bind':
      g.strokeEllipse(x - 5, y, 14, 9).strokeEllipse(x + 5, y, 14, 9); line(-10, 9, 10, -9); break;
    case 'rain':
      line(-5, 0, 5, 0); line(0, -5, 0, 5);
      for (let i = -1; i <= 1; i++) line(i * 8, 8, i * 8 - 2, 13);
      break;
    case 'veil':
      line(-13, -6, -3, -6); line(-13, 0, 2, 0); line(-13, 6, -3, 6); line(5, -7, 13, 0); line(13, 0, 5, 7); break;
  }
}
