/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import Phaser from 'phaser';
import { createFittedContainer, createImageButton, applySmoothDisplay, smoothText, FONT_FAMILY, HEADING_FONT_FAMILY } from '../../utils/ui';
import { enableSceneUiLayout } from '../../utils/ui/layout';
import { transitionWithLoading, waitForSceneReveal } from '../../utils/ui/scene-loading';
import { heroLevel, STAGE_PROGRESSION } from './StageProgress';
import { SCENE_KEYS } from '../sceneKeys';
import { showDebugSceneName } from '../../debug';
import { playSe, stopBgm } from '../../audio/BgmManager';
import { navigateToTownOutdoor } from '../HomeScene/townMapNavigation';
import { getSelectedPlayerCharacter, getPlayerAnimation } from '../../animation/playerCharacter';
import type { PlayerAnimationData } from '../../animation/playerCharacter';
import { loadCharacterAnimation, createCharacterAnimation } from '../../animation/animation';
import { loadFormation } from '../../form/formationStorage';
import { prototypeFlowers } from '../encyclopedia/contractPreview';
import formationData from '../../../php/flower/formation.json';
import fallbackBackground from '../../assets/stage/flower_ruins/sanctuary-twilight.png';
import panelImage from '../../assets/ui/area_select_card.png';
import woodButton from '../../assets/ui/training_button_wood.png';
import ornamentImage from '../../assets/ui/training_title_ornament.png';

const backgrounds = import.meta.glob('../../assets/stage/area1/background-*.png', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;
const flowerNames = new Map(formationData.characters.map(flower => [flower.id, flower.name]));
const flowers = new Map(prototypeFlowers.map(flower => [flower.id, flower]));
const INK = '#25352e';
const GOLD = 0xb69050;
const GAME_OVER_TIPS = [
  '花をレベル強化して、もう一度挑戦しよう',
  'スキルレベルを上げて、花の力を引き出そう',
  '苦戦したときは、編成する花も見直してみよう',
];

/* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 / 250082 武田優人 ] ===
 * 処理内容 : 保存済みの報酬と、契約画面から受け取る出会いの結果を定義する
 * ================================== */
interface StageResultData {
  stageId: number;
  stageNumber?: string;
  victory: boolean;
  reward: number;
  heroExperience?: number;
  heroExperienceTotal?: number;
  experienceAward?: number;
  coins: number;
  persisted: 'server' | 'device' | 'memory';
  saveError?: string;
  contractMessage?: string;
  contractFlowerId?: number;
  contracted?: boolean;
  fromContract?: boolean;
  formation?: Array<number | null>;
}

export class StageResultScene extends Phaser.Scene {
  private resultData!: StageResultData;
  private backgroundKey = '';
  private playerKey = '';
  private playerIdle!: PlayerAnimationData;
  private screen!: Phaser.GameObjects.Container;
  private revealEffects: Array<() => void> = [];

  constructor() { super(SCENE_KEYS.RESULT); }

  init(data: StageResultData): void {
    this.resultData = data;
    this.revealEffects = [];
    this.backgroundKey = 'stage-result-background-' + data.stageId;
    this.playerKey = 'stage-result-idle-' + getSelectedPlayerCharacter();
    this.playerIdle = getPlayerAnimation('idle');
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : クリアした場所の背景・編成した花・選択中の主人公を読み込む
   * ================================== */
  preload(): void {
    const data = this.resultData;
    const index = [2, 4, 6, 8, 10].indexOf(data.stageId) + 1;
    const background = index === 5 ? fallbackBackground
      : backgrounds['../../assets/stage/area1/background-' + index + '.png'] ?? fallbackBackground;
    if (!this.textures.exists(this.backgroundKey)) this.load.image(this.backgroundKey, background);
    if (!this.textures.exists('result-wood')) this.load.image('result-wood', woodButton);
    if (!data.victory) return;
    if (!this.textures.exists('result-panel-source')) this.load.image('result-panel-source', panelImage);
    if (!this.textures.exists('result-ornament')) this.load.image('result-ornament', ornamentImage);
    if (!this.textures.exists(this.playerKey)) loadCharacterAnimation(this, this.playerKey, this.playerIdle);

    const ids = new Set([...(data.formation ?? loadFormation()), data.contractFlowerId]);
    ids.forEach(id => {
      const flower = id == null ? undefined : flowers.get(id);
      const key = 'stage-result-flower-' + id;
      if (flower && !this.textures.exists(key)) this.load.image(key, flower.url);
    });
  }

  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : 効果音と表示品質を設定し、勝敗に合わせて結果画面を組み立てる
   * ================================== */
  create(): void {
    const data = this.resultData;
    enableSceneUiLayout(this);
    showDebugSceneName(this);
    stopBgm(this);
    if (!data.fromContract) {
      const sound = data.victory ? 'stage-clear' : 'game-over';
      playSe(this, sound, data.victory ? 0.75 : 0.5);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.sound.stopByKey(sound));
    }
    this.prepareTextures();
    this.cameras.main.roundPixels = false;
    this.screen = createFittedContainer(this);
    this.screen.add(this.add.image(640, 360, this.backgroundKey).setDisplaySize(1280, 720));
    this.screen.add(this.add.rectangle(640, 360, 1280, 720, data.victory ? 0x16221e : 0x080d13, data.victory ? 0.20 : 0.72));

    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : 勝利時は報酬を表示し、敗北時は見出し・ヒント・ボタンを並べる
     * ================================== */
    if (data.victory) {
      this.label(640, 44, 'ステージクリア！', 45, '#fff0c6', true)
        .setFontStyle('bold').setStroke('#394a37', 1).setShadow(0, 2, '#26342e', 5, true, true);
      this.screen.add(this.add.image(640, 91, 'result-ornament', 'ui').setDisplaySize(365, 33));
      const stageName = data.stageNumber ?? STAGE_PROGRESSION.find(stage => stage.id === data.stageId)?.name ?? String(data.stageId);
      this.label(640, 121, 'ステージ ' + stageName, 22, '#fff4df').setFontStyle('bold').setShadow(0, 2, '#26342e', 4, true, true);

      this.addRewards(data);
      this.addEncounter(data);
      this.addFormation(data.formation ?? loadFormation());
      this.addPlayer();
    } else {
      this.addGameOver();
    }
    this.addNavigation(data);
    if (data.victory) this.addSaveStatus(data);
    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : ロードの幕が外れてから演出を始め、画面を離れた後は再生しない
     * ================================== */
    const screen = this.screen;
    const effects = this.revealEffects;
    void waitForSceneReveal(this).then(() => {
      if (!this.sys.isActive() || this.screen !== screen) return;
      effects.forEach(play => play());
    });

    this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextDisplay, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextDisplay, this);
    });
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 共通のカードと木目ボタンを、余白や飾りの比率を保って使う
   * ================================== */
  private prepareTextures(): void {
    const frames: Array<[string, number, number, number, number]> = [
      ['result-wood', 25, 122, 2122, 459],
    ];
    if (this.resultData.victory) frames.push(['result-ornament', 0, 260, 2172, 200]);
    frames.forEach(([key, x, y, width, height]) => {
      const texture = this.textures.get(key);
      if (!texture.has('ui')) texture.add('ui', 0, x, y, width, height);
    });
    if (this.resultData.victory && !this.textures.exists('result-panel')) {
      const panel = this.textures.createCanvas('result-panel', 384, 256);
      if (panel) {
        panel.context.drawImage(this.textures.get('result-panel-source').getSourceImage() as HTMLImageElement, 0, 0, 384, 256);
        panel.refresh();
      }
    }
    const imageKeys = [this.backgroundKey, 'result-wood'];
    if (this.resultData.victory) imageKeys.push('result-panel', 'result-ornament');
    applySmoothDisplay(this, imageKeys);
  }

  private label(x: number, y: number, value: string, size: number, color = INK, heading = false): Phaser.GameObjects.Text {
    const label = smoothText(this.add.text(x, y, value, {
      fontFamily: heading ? HEADING_FONT_FAMILY : FONT_FAMILY, fontSize: size, color,
      padding: { top: 4, bottom: 4, left: 3, right: 3 },
    }).setOrigin(0.5));
    this.screen.add(label);
    return label;
  }

  private card(x: number, y: number, width: number, height: number, corner = 26): void {
    this.screen.add(this.add.nineslice(x + width / 2, y + height / 2, 'result-panel', undefined, width, height, corner, corner, corner, corner));
  }

  private fitLabel(label: Phaser.GameObjects.Text, width: number): void {
    if (label.width > width) label.setFontSize(Math.max(14, Math.floor(parseFloat(String(label.style.fontSize)) * width / label.width)));
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 保存結果を表示し、未同期の報酬を獲得済みとして見せない
   * ================================== */
  private addRewards(data: StageResultData): void {
    this.card(185, 146, 910, 196);
    this.label(640, 175, data.victory ? 'クリア報酬' : 'リザルト', 26, INK, true).setFontStyle('bold');
    this.screen.add(this.add.rectangle(640, 201, 792, 1, GOLD, 0.65));
    if (!data.victory) {
      this.label(640, 250, '今回の報酬はありません', 31);
      return;
    }

    const confirmed = data.persisted === 'server';
    const experience = data.heroExperience ?? 0;
    const total = Math.max(heroLevel(experience) * 100, data.heroExperienceTotal ?? STAGE_PROGRESSION.length * 100);
    const award = confirmed ? data.experienceAward ?? 0 : 0;
    const coinIcon = this.add.graphics();
    coinIcon.fillStyle(0xd9a642).fillCircle(282, 243, 22);
    coinIcon.lineStyle(2, 0x936521).strokeCircle(282, 243, 22);
    coinIcon.lineStyle(1, 0xffedb2).strokeCircle(282, 243, 17);
    this.screen.add(coinIcon);
    this.label(282, 243, '✿', 22, '#82551c');
    const coinText = this.label(447, 242, confirmed ? '+' + data.reward.toLocaleString() + ' コイン' : '報酬は同期後に確定', confirmed ? 35 : 24, '#52371f');
    coinText.setFontStyle('bold').setName('result-coins');
    this.fitLabel(coinText, 306);
    const balance = this.label(447, 278, '所持コイン ' + data.coins.toLocaleString(), 20, '#6e5b40');
    this.fitLabel(balance, 320);

    this.screen.add(this.add.rectangle(640, 250, 1, 71, GOLD, 0.65));
    this.label(708, 241, '✦', 40, '#74833c');
    const experienceText = this.label(871, 242, confirmed ? '+' + award.toLocaleString() + ' EXP' : '獲得EXPは同期後に確定', confirmed ? 35 : 22, '#35562f');
    experienceText.setFontStyle('bold').setName('result-experience');
    this.fitLabel(experienceText, 300);
    const levelText = this.label(871, 278, '主人公 Lv.' + heroLevel(experience), 21).setName('result-hero-level');

    const barX = 239, barY = 310, barWidth = 510;
    this.screen.add(this.add.rectangle(barX, barY, barWidth, 13, 0x32442b).setOrigin(0).setStrokeStyle(1, 0xa58948));
    const previous = Math.max(0, experience - award);
    if (previous > 0) {
      this.screen.add(this.add.rectangle(barX, barY, barWidth * previous / total, 13, 0x8eb456).setOrigin(0));
    }
    let gainedBar: Phaser.GameObjects.Rectangle | undefined;
    if (award > 0) {
      gainedBar = this.add.rectangle(barX + barWidth * previous / total, barY, barWidth * (experience - previous) / total, 13, 0xe4c272)
        .setOrigin(0).setScale(0, 1).setName('result-exp-gain');
      this.screen.add(gainedBar);
    }
    const totalText = this.label(1041, 316, '累計 ' + experience.toLocaleString() + ' / ' + total.toLocaleString() + ' EXP', 16);
    totalText.setOrigin(1, 0.5).setName('result-exp-total');
    this.fitLabel(totalText, 270);

    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : 確定済みの獲得コインと経験値だけを、約0.8秒かけて増やす
     * ================================== */
    if (confirmed && (data.reward > 0 || award > 0)) {
      const update = (progress: number) => {
        const coins = Math.floor(data.reward * progress);
        const gained = Math.floor((experience - previous) * progress);
        const current = previous + gained;
        coinText.setText('+' + coins.toLocaleString() + ' コイン');
        experienceText.setText('+' + Math.floor(award * progress).toLocaleString() + ' EXP');
        totalText.setText('累計 ' + current.toLocaleString() + ' / ' + total.toLocaleString() + ' EXP');
        levelText.setText('主人公 Lv.' + heroLevel(current));
        gainedBar?.setScale(progress, 1).setAlpha(0.65 + progress * 0.35);
      };
      update(0);
      this.revealEffects.push(() => {
        this.tweens.addCounter({
          from: 0, to: 1, delay: 120, duration: 800, ease: 'Cubic.Out',
          onUpdate: tween => update(tween.getValue() ?? 0),
          onComplete: () => {
            update(1);
            this.tweens.add({ targets: coinIcon, alpha: { from: 0.65, to: 1 }, duration: 220, ease: 'Sine.Out' });
          },
        });
      });
    }
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 契約した花と結果を表示し、辞退時は自然へ帰ったことを伝える
   * ================================== */
  private addEncounter(data: StageResultData): void {
    const encounter = this.add.container(0, 8).setAlpha(0).setName('result-encounter');
    this.screen.add(encounter);
    const frame = this.add.graphics();
    frame.fillStyle(0xf4edcd, 0.88).fillRoundedRect(185, 359, 910, 92, 8);
    frame.lineStyle(1.5, GOLD).strokeRoundedRect(185, 359, 910, 92, 8);
    frame.lineBetween(290, 375, 290, 435);
    encounter.add(frame);

    const key = 'stage-result-flower-' + data.contractFlowerId;
    let glow: Phaser.GameObjects.Ellipse | undefined;
    if (data.victory && this.textures.exists(key)) {
      if (data.contracted === true || Boolean(data.contractMessage)) {
        glow = this.add.ellipse(240, 405, 78, 70, 0xffd58a).setAlpha(0).setName('result-contract-glow');
        encounter.add(glow);
      }
      const image = this.add.image(240, 405, key);
      image.setScale(62 / Math.max(image.width, image.height));
      if (data.contracted === false) image.setAlpha(0.75);
      encounter.add(image);
    } else {
      encounter.add(this.label(239, 405, '✿', 34, '#aa8440'));
    }
    encounter.add(this.label(313, 379, data.victory ? '花との出会い' : '次の冒険へ', 18, '#56633d').setOrigin(0, 0.5));
    const message = !data.victory ? '編成や育成を見直して、もう一度挑戦しよう'
      : data.contractMessage ?? (data.contracted === false || data.fromContract
        ? '花は自然へ帰っていきました'
        : 'このステージの冒険を終えました');
    const label = this.label(313, 416, message, 28, '#52371f');
    label.setOrigin(0, 0.5).setFontStyle('bold').setName('result-contract-message');
    this.fitLabel(label, 747);
    encounter.add(label);

    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : 報酬の演出後に出会いの結果を表示し、契約した花だけを淡く光らせる
     * ================================== */
    const animateRewards = data.victory && data.persisted === 'server' && (data.reward > 0 || (data.experienceAward ?? 0) > 0);
    this.revealEffects.push(() => {
      this.tweens.add({
        targets: encounter, alpha: 1, y: 0, delay: animateRewards ? 920 : 100, duration: 320, ease: 'Sine.Out',
        onStart: () => {
          if (glow) this.tweens.add({ targets: glow, alpha: 0.28, duration: 260, yoyo: true, ease: 'Sine.InOut' });
        },
      });
    });
  }
  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 出撃した4枠の花を表示し、未編成の枠も同じ位置にそろえる
   * ================================== */
  private addFormation(formation: Array<number | null>): void {
    this.label(640, 478, '編成した花', 22, '#fff4df').setShadow(0, 2, '#26342e', 4, true, true);
    this.screen.add(this.add.rectangle(366, 478, 344, 1, 0xd7bc7c, 0.75));
    this.screen.add(this.add.rectangle(914, 478, 344, 1, 0xd7bc7c, 0.75));
    for (let i = 0; i < 4; i++) {
      const x = 185 + i * 230.5;
      this.card(x, 499, 218.5, 78, 18);
      const id = formation[i];
      if (id == null) {
        this.label(x + 109, 538, '＋ 空き枠', 19, '#8e826d');
        continue;
      }
      const key = 'stage-result-flower-' + id;
      if (this.textures.exists(key)) {
        const image = this.add.image(x + 42, 538, key);
        image.setScale(56 / Math.max(image.width, image.height));
        this.screen.add(image);
      }
      const name = this.label(x + 80, 538, flowerNames.get(id) ?? flowers.get(id)?.name ?? '花' + id, 20);
      name.setOrigin(0, 0.5).setFontStyle('bold');
      this.fitLabel(name, 121);
    }
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 選択中の男女のドット主人公を、左下で待機させる
   * ================================== */
  private addPlayer(): void {
    createCharacterAnimation(this, this.playerKey, this.playerKey, this.playerIdle.frameCount, this.playerIdle.frameRate);
    this.screen.add(this.add.ellipse(95, 666, 56, 12, 0x142019, 0.27));
    const player = this.add.sprite(95, 664, this.playerKey).setOrigin(0.5, 1).setScale(2);
    player.setName('stage-result-player').play(this.playerKey);
    this.screen.add(player);
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : ゲームオーバーの見出しと、画面を開くたびに1つ選ぶヒントを表示する
   * ================================== */
  private addGameOver(): void {
    this.label(640, 320, 'ゲームオーバー', 60, '#ead5c6', true)
      .setFontStyle('bold').setStroke('#352b30', 1).setShadow(0, 3, '#080d13', 7, true, true);
    const card = this.add.graphics().setName('game-over-tip-card');
    card.fillStyle(0x18251f, 0.94).fillRoundedRect(340, 389, 600, 86, 8);
    card.lineStyle(1, 0x7b8b79, 0.8).strokeRoundedRect(340, 389, 600, 86, 8);
    card.lineStyle(1, 0x7b8b79, 0.4).lineBetween(364, 422, 916, 422);
    this.screen.add(card);
    this.label(640, 407, '冒険のヒント', 15, '#b7c7a9').setFontStyle('bold');
    const tip = GAME_OVER_TIPS[Phaser.Math.Between(0, GAME_OVER_TIPS.length - 1)];
    this.label(640, 447, tip, 21, '#e2eadf').setWordWrapWidth(552, true).setName('game-over-tip');
  }
  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : 勝利時のステージ選択と、敗北時の再挑戦・町への移動を用意する
   * ================================== */
  private addNavigation(data: StageResultData): void {
    const button = (x: number, width: number, label: string, id: string, action: () => void) => {
      const result = createImageButton(this, {
        x, y: data.victory ? 628 : 570, width, height: 84, imageHeight: 62, texture: 'result-wood', frame: 'ui',
        label, layoutId: 'StageResultScene.' + id, parent: this.screen,
        textStyle: { fontSize: data.victory ? 27 : 22, resolution: 2 }, hoverTint: 0xffe4ac,
        canActivate: () => this.input.enabled, onClick: action,
      });
      result.hit.setName('result-' + id);
    };
    if (data.victory) {
      button(640, 474, 'ステージ選択へ ›', '‹ ステージ選択へ', () => {
        transitionWithLoading(this, SCENE_KEYS.SELECT_STAGE, { areaId: 1 });
      });
    } else {
      button(375, 234, 'もう一度', 'もう一度', () => {
        transitionWithLoading(this, SCENE_KEYS.STAGE, { stageId: data.stageId, stageNumber: data.stageNumber });
      });
      button(640, 234, 'ステージ選択へ', '‹ ステージ選択へ', () => {
        transitionWithLoading(this, SCENE_KEYS.SELECT_STAGE, { areaId: 1 });
      });
      button(905, 234, '町の外へ', '町の外へ', () => {
        navigateToTownOutdoor(this, 'gate', 1120);
      });
    }
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 出会いの結果とは別の欄で、保存成功・未同期・保存失敗を知らせる
   * ================================== */
  private addSaveStatus(data: StageResultData): void {
    const saved = data.persisted === 'server';
    const message = !data.victory ? 'ステージ選択画面から再挑戦できます'
      : saved ? '✓ 進行状況を保存しました'
      : data.persisted === 'device' ? '端末に保存済み・報酬は再同期後に確定'
      : '未保存・画面を閉じずに再同期してください';
    const error = data.victory && !saved ? data.saveError : undefined;
    this.screen.add(this.add.rectangle(640, error ? 691 : 685, 940, error ? 58 : 36, 0x183025, 0.8));
    this.label(640, error ? 676 : 685, message, 16, data.victory && !saved ? '#ffe0a5' : '#e2edc8')
      .setName('result-save-status');
    if (error) {
      this.label(640, 704, error, 13, '#ffd1ba').setWordWrapWidth(908, true).setName('result-save-error');
    }
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 表示内容が更新されても、文字とボタン文字の滑らかさを保つ
   * ================================== */
  private refreshTextDisplay(): void {
    const canvas = this.game.canvas;
    if (canvas.style.imageRendering !== 'auto') canvas.style.imageRendering = 'auto';
    const renderer = this.game.renderer;
    const resolution = Math.max(2, window.devicePixelRatio || 1);
    const visit = (object: Phaser.GameObjects.GameObject): void => {
      if (object instanceof Phaser.GameObjects.Text) {
        const source = object.texture.source[0];
        const nearest = renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer
          ? source.glTexture && source.glTexture.magFilter !== renderer.gl.LINEAR
          : source.scaleMode !== Phaser.Textures.FilterMode.LINEAR;
        if (object.style.resolution < resolution || nearest) smoothText(object);
      } else if (object instanceof Phaser.GameObjects.Container) object.list.forEach(visit);
    };
    this.children.list.forEach(visit);
  }
}
