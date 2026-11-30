import Phaser from 'phaser';
import type { Player } from './Player';
import type { Enemy } from './Enemy';
import { battleNow } from './BattleClock';
import { playSe } from '../../audio/BgmManager';
// 効果音ラボ：建物が少し崩れる1／門を開ける／スイッチを押す（テスト用）。
import crumbleSe from '../../assets/audio/terrain-crumble.mp3';
import gateOpenSe from '../../assets/audio/terrain-gate-open.mp3';
import switchSe from '../../assets/audio/terrain-switch.mp3';

const gimmickSounds = { 'terrain-crumble': crumbleSe, 'terrain-gate-open': gateOpenSe, 'terrain-switch': switchSe };
export function preloadStageGimmickAudio(scene: Phaser.Scene): void {
  for (const [key, url] of Object.entries(gimmickSounds)) {
    if (!scene.cache.audio.exists(key)) scene.load.audio(key, url);
  }
}

/** Map-authored, reusable platforms. All deadlines use the paused battle clock. */
export function createStageGimmicks(scene: Phaser.Scene, map: Phaser.Tilemaps.Tilemap, player: Player, enemies: Enemy[]): void {
  const objects = map.getObjectLayer('Gimmicks')?.objects ?? [];
  if (!objects.length) return;
  for (const kind of ['lift', 'crumble', 'gate', 'switch']) {
    const key = `terrain-${kind}`;
    if (scene.textures.exists(key)) continue;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    if (kind === 'gate') {
      g.fillStyle(0x343b37).fillRect(0, 0, 32, 160);
      g.fillStyle(0x828578).fillRect(0, 0, 5, 160).fillRect(27, 0, 5, 160);
      for (let y = 8; y < 160; y += 24) g.fillStyle(0x555e52).fillRect(6, y, 20, 7);
      g.fillStyle(0xa8ad80).fillRect(12, 66, 8, 10);
      g.generateTexture(key, 32, 160);
    } else {
      g.fillStyle(0x333c32).fillRect(0, 0, 96, 16);
      g.fillStyle(kind === 'lift' ? 0x8c7957 : kind === 'switch' ? 0xb3a46b : 0x898a77).fillRect(1, 1, 94, 10);
      g.fillStyle(0xb6b393).fillRect(2, 1, 92, 3);
      for (let x = 14; x < 96; x += 22) g.fillStyle(0x4b5042).fillRect(x, 4, 2, 10);
      if (kind === 'crumble') g.lineStyle(2, 0x3c4239).lineBetween(40, 2, 35, 8).lineBetween(35, 8, 43, 13);
      if (kind === 'lift') g.fillStyle(0x58634b).fillRect(5, 4, 5, 10).fillRect(86, 4, 5, 10);
      g.generateTexture(key, 96, 16);
    }
    g.destroy();
  }
  const updates: Array<() => void> = [];
  const colliders: Phaser.Physics.Arcade.Collider[] = [];
  const label = (x: number, y: number, text: string) => scene.add.text(x, y, text, {
    fontFamily: '"Yu Gothic", sans-serif', fontSize: '13px', color: '#ece4cb',
    backgroundColor: '#303a30', padding: { x: 7, y: 4 },
  }).setOrigin(.5, 1).setDepth(4);
  objects.forEach(object => {
    const x = object.x ?? 0, y = object.y ?? 0, width = object.width ?? 96;
    const props = Object.fromEntries((object.properties as Array<{ name: string; value: number }> ?? []).map(p => [p.name, p.value]));
    const kind = object.type;
    if (!['lift', 'crumble', 'gate'].includes(kind)) return;
    const height = kind === 'gate' ? object.height ?? 160 : 16;
    const platform = scene.physics.add.image(x, y - height / 2, `terrain-${kind}`)
      .setDisplaySize(width, height).setImmovable(true).setDepth(2);
    platform.body.setAllowGravity(false);
    platform.body.setSize(platform.width, platform.height);
    const body = platform.body;
    if (kind !== 'gate') {
      body.checkCollision.down = false;
      body.checkCollision.left = false;
      body.checkCollision.right = false;
    }
    let deadline = 0;
    let collapsed = false;
    colliders.push(scene.physics.add.collider(player, platform, () => {
      const actor = player.body as Phaser.Physics.Arcade.Body;
      // Rising lifts transfer their velocity during separation; keep the rider ready to jump.
      if (kind !== 'gate' && actor.touching.down) actor.setVelocityY(0);
      if (kind === 'crumble' && !deadline && actor.touching.down && player.health > 0) {
        deadline = battleNow(scene) + 850;
        platform.setTint(0xc9a077);
      }
    }));
    if (kind === 'gate') enemies.forEach(enemy => colliders.push(scene.physics.add.collider(enemy, platform)));
    if (kind === 'lift') {
      const travel = props.travel ?? 144;
      const low = y - height / 2, high = low - travel;
      const speed = travel * 2 / ((props.period ?? 6000) / 1000);
      const guide = scene.add.graphics().setDepth(-2);
      guide.lineStyle(2, 0x59614f, .65).lineBetween(x - width / 2 + 8, high, x - width / 2 + 8, low)
        .lineBetween(x + width / 2 - 8, high, x + width / 2 - 8, low);
      const hint = label(x, low + 48, '昇降足場に乗って上へ');
      body.setVelocityY(-speed);
      updates.push(() => {
        if (platform.y <= high) body.setVelocityY(speed);
        else if (platform.y >= low) body.setVelocityY(-speed);
        hint.setAlpha(Math.abs(player.x - x) < 270 ? 1 : .45);
      });
    } else if (kind === 'crumble') {
      updates.push(() => {
        if (!deadline || battleNow(scene) < deadline) return;
        if (!collapsed) {
          collapsed = true; body.enable = false; platform.setVisible(false);
          if (!scene.sound.getAllPlaying().some(sound => sound.key === 'terrain-crumble')) {
            playSe(scene, 'terrain-crumble', .5);
          }
          deadline = battleNow(scene) + 3500;
        } else {
          // Do not rematerialize inside the player.
          const actor = player.body as Phaser.Physics.Arcade.Body;
          if (actor.right > body.left && actor.left < body.right && actor.bottom > body.top && actor.top < body.bottom) return;
          collapsed = false; deadline = 0; platform.clearTint().setVisible(true); body.enable = true;
        }
      });
    } else {
      const switchX = props.switchX ?? x - 120;
      const plate = scene.add.image(switchX, y - 4, 'terrain-switch').setDisplaySize(48, 8).setDepth(2);
      const hint = label(switchX, y - 38, '踏み板に乗ると門が開く');
      let opened = false;
      updates.push(() => {
        if (opened || player.health <= 0) return;
        const actor = player.body as Phaser.Physics.Arcade.Body;
        if (Math.abs(actor.center.x - switchX) <= 28 && Math.abs(actor.bottom - y) < 12 && (actor.blocked.down || actor.touching.down)) {
          opened = true; body.enable = false; plate.setTint(0xb2d394);
          playSe(scene, 'terrain-switch', .5);
          playSe(scene, 'terrain-gate-open', .4);
          hint.setText('門が開いた');
          scene.tweens.add({ targets: platform, y: platform.y - height, alpha: .2, duration: 650 });
        }
      });
    }
  });
  const firstBridge = objects.find(o => o.type === 'crumble');
  if (firstBridge) label(firstBridge.x ?? 0, (firstBridge.y ?? 0) - 48, 'ひび割れた足場は崩れる・下道も通れる');
  const update = () => {
    if (scene.physics.world.isPaused || scene.time.paused) return;
    updates.forEach(tick => tick());
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, update);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, update);
    colliders.forEach(collider => collider.destroy());
    for (const key of Object.keys(gimmickSounds)) scene.sound.stopByKey(key);
  });
}
