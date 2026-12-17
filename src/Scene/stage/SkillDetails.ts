import Phaser from 'phaser';
import { FONT_FAMILY } from '../../utils/ui/styles';
import type { ServerFlowerSkill } from './SkillApi';
import { battleNow } from './BattleClock';

const holdMs = 400;
type SkillInfo = {
  flower: string;
  skill: ServerFlowerSkill;
  mp: number;
  cooldownUntil: number;
  red: boolean;
};

// Use the resolved battle values, including skill upgrades and the next form of 紅葉.
function effectLines({ skill: s, red }: SkillInfo): string[] {
  const seconds = s.durationMs / 1000;
  const change = (n: number) => (n > 0 ? '+' : '') + n + '%';
  const defense = '防御力' + change(s.defenseBonusPercent);
  const stats = '攻撃力' + change(s.attackBonusPercent) + '、' + defense;
  const regen = `${s.healIntervalMs / 1000}秒ごとに最大HPの${s.healPercent}%を回復。`;
  const repeat = `${s.repeatIntervalMs / 1000}秒ごとに`;
  const damage = `花の攻撃力の${s.damagePercent}%`;
  switch (s.type) {
    case 'multiHit':
      return [`前方の敵を${s.hitCount}回連続で攻撃。`, `一撃ごとに${damage}のダメージ。`];
    case 'defensiveRecovery':
      return [`${seconds}秒間、${defense}。`, regen];
    case 'charge':
      return [`${seconds}秒間ためて、前方に光線を放つ。`, `${damage}のダメージ。`, `ため中は移動・通常攻撃不可。${defense}。`];
    case 'balanced':
      return [`${seconds}秒間、${stats}。`, `${repeat}追尾弾で${damage}のダメージ。`];
    case 'continuous':
      return [`${seconds}秒間、攻撃速度${change(s.attackSpeedBonusPercent)}。`, stats + '。', `${repeat}前方に${damage}のダメージ。`];
    case 'maple':
      return red
        ? [`赤の形態で周囲を${s.stages.length}回攻撃。最後に吹き飛ばす。`,
          '花の攻撃力の' + s.stages.map(stage => stage.damagePercent + '%').join(' → ') + '。',
          `各段で${s.witherChancePercent}%の確率で${s.witherDurationMs / 1000}秒間、衰退を付与。`]
        : [`緑の形態で${seconds}秒間、${defense}。`, regen, '次の発動で赤の形態に変わり、周囲を攻撃。'];
    case 'fortify':
      return [`${seconds}秒間、最大HP${change(s.maxHealthBonusPercent)}。`, '増えた分だけ現在HPも回復。', stats + '。'];
    case 'slowAttack':
      return [`前方の敵に${damage}のダメージ。`, `${seconds}秒間、敵の攻撃速度を${s.slowPercent}%下げる。`];
    case 'heal':
      return [`回復力の${s.healPercent}%分、自分のHPを回復。`];
    case 'evasion':
      return [`前方に${damage}のダメージ。`, `${seconds}秒間、回避率${change(s.evasionPercent)}。通常攻撃で${s.basicAttackPoisonChancePercent}%の確率で毒を付与。`,
        `毒は${s.poisonDurationMs / 1000}秒間、毎秒、花の攻撃力の${s.poisonDamagePercent}%のダメージ。`];
  }
}

function showDetails(scene: Phaser.Scene, button: Phaser.GameObjects.Zone, info: SkillInfo) {
  const { skill, flower } = info;
  const lines = effectLines(info);
  const w = 542, h = 143 + lines.length * 28;
  const scale = Math.min(1, (scene.scale.width - 24) / w, (scene.scale.height - 24) / h);
  const bounds = button.getBounds();
  // Keep the battle lane and both thumbs clear, including when controls are relocated.
  const x = (scene.scale.width - w * scale) / 2;
  const y = bounds.top > h * scale + 48 ? 24 : scene.scale.height - h * scale - 24;
  const panel = scene.add.container(x, y).setName('stage-skill-details').setScale(scale).setDepth(2250);
  const bg = scene.add.graphics();
  bg.fillStyle(0x070c17, .56).fillRoundedRect(3, 5, w, h, 12);
  bg.fillStyle(0x101e30, .98).fillRoundedRect(0, 0, w, h, 12);
  bg.lineStyle(2, 0xdfc08a).strokeRoundedRect(0, 0, w, h, 12);
  bg.lineStyle(1, 0xdfc08a, .48).lineBetween(20, 91, w - 20, 91);
  panel.add(bg);
  const label = (px: number, py: number, value: string, size: number, color: string, maxWidth: number, right = false) => {
    const text = scene.add.text(px, py, value, { fontFamily: FONT_FAMILY, fontSize: size, color, fontStyle: 'bold' })
      .setOrigin(right ? 1 : 0, .5);
    if (text.width > maxWidth) text.setScale(maxWidth / text.width);
    panel.add(text);
    return text;
  };
  label(20, 30, skill.name + '  Lv.' + skill.level, 25, '#ffe4a8', 237);
  label(w - 20, 30, flower + '  ／  ' + skill.category, 17, '#dfebf4', 252, true);
  label(20, 68, `消費MP  ${skill.mpCost}   ／   現在MP  ${info.mp}`, 19, '#8deafa', 300);
  label(w - 20, 68, `再使用間隔  ${skill.cooldownSeconds}秒`, 19, '#f8edcf', 188, true);
  lines.forEach((line, i) => label(20, 115 + 28 * i, line, 20, '#ffffff', w - 40));
  label(w - 20, h - 22, '離すと閉じます', 16, '#b3c6db', 158, true);
  const status = label(20, h - 22, '', 17, '#ffca89', 300);
  panel.setScrollFactor(0, 0, true);
  const update = () => {
    const remaining = Math.ceil((info.cooldownUntil - battleNow(scene)) / 1000);
    status.setText(remaining > 0 ? `再使用まであと${remaining}秒` : info.mp < skill.mpCost ? 'MP不足' : '短く押すと発動');
  };
  return { panel, update };
}

/** Commit taps only on release over the original button. A hold never reserves a skill. */
export function bindSkillButtons(scene: Phaser.Scene, targets: ReadonlyMap<number, Phaser.GameObjects.Zone>,
  read: (index: number) => SkillInfo | undefined, cast: (index: number) => void): void {
  let press: { pointer: Phaser.Input.Pointer; index: number; start: number } | undefined;
  let details: ReturnType<typeof showDetails> | undefined;
  let outline: Phaser.GameObjects.Rectangle | undefined;
  const clear = () => {
    press = undefined;
    outline?.destroy();
    outline = undefined;
    details?.panel.destroy();
    details = undefined;
  };
  const cancel = (pointer: Phaser.Input.Pointer) => {
    if (pointer === press?.pointer) clear();
  };
  for (const [index, button] of targets) {
    button.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (press || (!pointer.wasTouch && pointer.button !== 0)) return;
      press = { pointer, index, start: performance.now() };
      const b = button.getBounds();
      outline = scene.add.rectangle(b.centerX, b.centerY, b.width + 6, b.height + 6, 0xffd578, .12)
        .setStrokeStyle(3, 0xffe4a8).setScrollFactor(0).setDepth(2249);
    });
    button.on('pointerout', (pointer: Phaser.Input.Pointer) => {
      if (press?.index === index) cancel(pointer);
    });
    button.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!press || pointer !== press.pointer || index !== press.index) return;
      const tap = !pointer.wasCanceled && !details && performance.now() - press.start < holdMs;
      clear();
      if (tap) cast(index);
    });
  }
  const update = () => {
    if (!press) return;
    if (!press.pointer.isDown || !scene.input.enabled) return clear();
    if (performance.now() - press.start < holdMs) return;
    if (!details) {
      const info = read(press.index);
      const target = targets.get(press.index);
      if (!info || !target) return clear();
      details = showDetails(scene, target, info);
    }
    details.update();
  };
  const events = Phaser.Scenes.Events;
  scene.events.on(events.PRE_UPDATE, update);
  scene.events.on('battle-skill-used', clear);
  scene.events.on(events.PAUSE, clear);
  scene.events.on(events.SLEEP, clear);
  scene.input.on('pointerup', cancel);
  scene.input.on('pointerupoutside', cancel);
  scene.input.on('gameout', clear);
  const preventMenu = (event: MouseEvent) => { if (press) event.preventDefault(); };
  scene.game.canvas.addEventListener('contextmenu', preventMenu);
  window.addEventListener('blur', clear);
  scene.events.once(events.SHUTDOWN, () => {
    clear();
    scene.events.off(events.PRE_UPDATE, update);
    scene.events.off('battle-skill-used', clear);
    scene.events.off(events.PAUSE, clear);
    scene.events.off(events.SLEEP, clear);
    scene.input.off('pointerup', cancel);
    scene.input.off('pointerupoutside', cancel);
    scene.input.off('gameout', clear);
    scene.game.canvas.removeEventListener('contextmenu', preventMenu);
    window.removeEventListener('blur', clear);
  });
}
