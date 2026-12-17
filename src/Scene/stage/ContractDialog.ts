/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import Phaser from 'phaser';
import { createFittedContainer, createImageButton, applySmoothDisplay, smoothText, FONT_FAMILY, HEADING_FONT_FAMILY } from '../../utils/ui';
import { enableSceneUiLayout } from '../../utils/ui/layout';
import { trackSceneLoading } from '../../utils/ui/scene-loading';
import { preloadAudio, playSe, stopBgm } from '../../audio/BgmManager';
import type { PrototypeFlower } from '../encyclopedia/contractPreview';
import { SCENE_KEYS } from '../sceneKeys';
import { requestShop } from '../shop/ShopApi';
import { getShopItemImageUrl } from '../shop/assets';
import { completeStage } from './StageProgress';
import { prepareFlowerContract, readFlowerContracts } from './flowerContracts';
import { loadFormation } from '../../form/formationStorage';
import fallbackBackground from '../../assets/stage/flower_ruins/sanctuary-twilight.png';
import woodButton from '../../assets/ui/training_button_wood.png';
import smallButton from '../../assets/ui/story_button_wood_small.png';
import contractButton from '../../assets/ui/contract_button_wood.png';

const potionId = 12;
const potionTexture = 'contract-treatment-potion';
const stageBackgrounds = import.meta.glob('../../assets/stage/area1/background-*.png', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;
const skillImages = import.meta.glob('../../assets/skill/*.png', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;

interface ContractSceneData {
  flower: PrototypeFlower;
  stageId: number;
  stageNumber?: string;
  rewardRunId?: string;
}

export class ContractScene extends Phaser.Scene {
  private contractData!: ContractSceneData;
  private backgroundKey = '';

  constructor() { super(SCENE_KEYS.CONTRACT); }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 救出した花と、直前のステージに対応する背景を受け取る
   * ================================== */
  init(data: ContractSceneData): void {
    this.contractData = data;
    this.backgroundKey = 'contract-background-' + data.stageId;
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : ステージ背景・花・スキルアイコンと木目ボタンを読み込む
   * ================================== */
  preload(): void {
    preloadAudio(this);
    const { flower, stageId } = this.contractData;
    const index = [2, 4, 6, 8, 10].indexOf(stageId) + 1;
    const background = index === 5 ? fallbackBackground
      : stageBackgrounds['../../assets/stage/area1/background-' + index + '.png'] ?? fallbackBackground;
    if (!this.textures.exists(this.backgroundKey)) this.load.image(this.backgroundKey, background);
    if (!this.textures.exists(flower.key)) this.load.image(flower.key, flower.url);
    if (!this.textures.exists(potionTexture)) this.load.image(potionTexture, getShopItemImageUrl(potionId));
    if (!this.textures.exists('contract-wood')) this.load.image('contract-wood', woodButton);
    if (!this.textures.exists('contract-small')) this.load.image('contract-small', smallButton);
    if (!this.textures.exists('contract-primary')) this.load.image('contract-primary', contractButton);
    const icon = flower.skill?.icon;
    const iconUrl = skillImages['../../assets/skill/' + icon + '.png'];
    if (iconUrl && !this.textures.exists('contract-skill-' + icon)) this.load.image('contract-skill-' + icon, iconUrl);
  }

  create(): void {
    enableSceneUiLayout(this);
    const { flower, stageId, stageNumber, rewardRunId } = this.contractData;
    const owned = Boolean(readFlowerContracts()[flower.id]);
    let count: number | undefined;
    let contractMessage: string | undefined;
    let busy = false;
    let active = true;
    let detailsOpen = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { active = false; });
    stopBgm(this);
    playSe(this, 'stage-clear', 0.75);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.sound.stopByKey('stage-clear'));

    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : ボタン画像の余白を除き、画面と文字を滑らかに表示する
     * ================================== */
    const frames: Array<[string, number, number, number, number]> = [
      ['contract-wood', 25, 122, 2122, 459],
      ['contract-small', 295, 151, 1433, 461],
      ['contract-primary', 8, 92, 2156, 502],
    ];
    frames.forEach(([key, x, y, width, height]) => {
      const texture = this.textures.get(key);
      if (!texture.has('ui')) texture.add('ui', 0, x, y, width, height);
    });
    applySmoothDisplay(this, [this.backgroundKey, 'contract-wood', 'contract-small', 'contract-primary']);
    this.cameras.main.roundPixels = false;
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextDisplay, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextDisplay, this);
    });
    const screen = createFittedContainer(this);
    const text = (parent: Phaser.GameObjects.Container, x: number, y: number, value: string, size: number, heading = false) => {
      const label = smoothText(this.add.text(x, y, value, {
        fontFamily: heading ? HEADING_FONT_FAMILY : FONT_FAMILY, fontSize: size, color: '#fff3d8',
        padding: { top: 4, bottom: 4, left: 3, right: 3 },
        shadow: { offsetX: 0, offsetY: 2, color: '#151b1b', blur: 4, fill: true },
      }).setOrigin(0.5));
      parent.add(label);
      return label;
    };

    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : 戦っていた場所を背景に残し、救出した花を中央に見せる
     * ================================== */
    screen.add(this.add.image(640, 360, this.backgroundKey).setDisplaySize(1280, 720));
    screen.add(this.add.rectangle(640, 360, 1280, 720, 0x10191b, 0.35));
    text(screen, 640, 43, '花との契約', 39, true);
    const decoration = this.add.graphics().lineStyle(1, 0xd7b676, 0.8);
    decoration.lineBetween(530, 82, 615, 82).lineBetween(665, 82, 750, 82);
    decoration.fillStyle(0xd7b676, 0.9).fillEllipse(634, 80, 12, 5).fillEllipse(646, 84, 12, 5);
    screen.add(decoration);
    text(screen, 640, 117, flower.name, 36, true);
    text(screen, 640, 160, flower.season + 'の花 ・ ' + (flower.element ? flower.element + '属性' : '属性未設定'), 18);

    const glow = this.add.graphics({ x: 640, y: 420 });
    glow.fillStyle(0xf5d391, 0.09).fillEllipse(0, 0, 280, 42);
    glow.lineStyle(1.5, 0xf5d391, 0.7).strokeEllipse(0, 0, 234, 28);
    glow.lineStyle(1, 0xf5d391, 0.4).strokeEllipse(0, 0, 266, 38);
    screen.add(glow);
    const flowerArt = this.add.image(640, 411, flower.key).setOrigin(0.5, 1).setName('contract-flower');
    flowerArt.setScale(238 / Math.max(flowerArt.width, flowerArt.height));
    screen.add(flowerArt);
    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : 花の小さな移動を滑らかに描き、上下の揺れを4pxに抑える
     * ================================== */
    const flowerFilter = flowerArt.texture.source[0].scaleMode;
    flowerArt.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => flowerArt.texture.setFilter(flowerFilter));
    this.tweens.add({ targets: flowerArt, y: 407, duration: 1800, ease: 'Sine.InOut', yoyo: true, repeat: -1 });

    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : スキル名だけを表示し、長い説明は詳細ボタンで開く
     * ================================== */
    const skill = flower.skill;
    screen.add(this.add.rectangle(640, 472, 844, 62, 0x18211e, 0.76).setStrokeStyle(1, 0xc7a466, 0.45));
    const iconKey = 'contract-skill-' + skill?.icon;
    if (skill && this.textures.exists(iconKey)) {
      screen.add(this.add.image(264, 472, iconKey).setDisplaySize(42, 42).setName('contract-skill-icon'));
    } else {
      screen.add(this.add.rectangle(264, 472, 42, 42, 0x26332b).setStrokeStyle(1, 0xc7a466, 0.7));
      text(screen, 264, 472, '✦', 25).setColor('#dec18a').setName('contract-skill-placeholder');
    }
    const skillName = text(screen, 307, 472, skill?.name ?? 'スキル情報なし', 23);
    skillName.setOrigin(0, 0.5).setWordWrapWidth(565, true).setLineSpacing(2);
    if (skillName.height > 60) skillName.setFontSize(19);

    let detailDialog: Phaser.GameObjects.Container | undefined;
    let detailText: Phaser.GameObjects.DOMElement | undefined;
    const closeDetails = () => {
      detailText?.destroy();
      detailText = undefined;
      detailDialog?.destroy();
      detailDialog = undefined;
      detailsOpen = false;
    };
    const openDetails = () => {
      if (busy || detailsOpen || !skill) return;
      detailsOpen = true;
      detailDialog = this.add.container();
      screen.add(detailDialog);
      const shade = this.add.rectangle(640, 360, 1280, 720, 0x071013, 0.7).setInteractive();
      shade.on('pointerup', closeDetails);
      detailDialog.add(shade);
      detailDialog.add(this.add.rectangle(640, 358, 840, 434, 0xf8edd7).setStrokeStyle(2, 0xc49b53).setInteractive());
      text(detailDialog, 640, 179, '契約で得られる力', 26, true).setColor('#25352e').setShadow(0, 0, '#000000', 0);
      detailDialog.add(this.add.rectangle(640, 211, 744, 1, 0xb88b48, 0.65));
      /* === [ 担当 : 250082 武田優人 ] ===
       * 処理内容 : 長い説明はスクロールさせ、読みやすい文字サイズを保つ
       * ================================== */
      const content = document.createElement('section');
      content.setAttribute('aria-label', '契約で得られる力');
      content.tabIndex = 0;
      Object.assign(content.style, {
        width: '728px', height: '246px', overflowY: 'auto', boxSizing: 'border-box',
        padding: '6px 14px 12px 4px', color: '#25352e', fontFamily: FONT_FAMILY,
        fontSize: '21px', lineHeight: '1.75', overflowWrap: 'anywhere',
        touchAction: 'pan-y', overscrollBehavior: 'contain', scrollbarWidth: 'thin',
        scrollbarColor: '#af8444 #eadeca',
      });
      const title = document.createElement('h2');
      title.textContent = skill.name;
      Object.assign(title.style, { margin: '0 0 14px', fontSize: '26px', lineHeight: '1.5' });
      const description = document.createElement('p');
      description.textContent = skill.descriptionLevel1 ?? skill.description;
      Object.assign(description.style, { margin: '0 0 12px', whiteSpace: 'pre-wrap' });
      const metadata = document.createElement('p');
      metadata.textContent = '消費MP ' + (skill.mp ?? '―') + '　｜　CT ' + (skill.cooldown === null ? '―' : skill.cooldown + '秒');
      Object.assign(metadata.style, { margin: '0', fontSize: '18px', color: '#6f6049' });
      content.append(title, description, metadata);
      detailText = this.add.dom(640, 227, content).setOrigin(0.5, 0);
      detailDialog.add(detailText);
      createImageButton(this, {
        x: 640, y: 527, width: 190, height: 78, imageHeight: 50, texture: 'contract-small', frame: 'ui',
        label: '閉じる', layoutId: 'ContractScene.details-close', parent: detailDialog,
        textStyle: { fontSize: 22, resolution: 2 }, onClick: closeDetails,
      });
    };
    this.input.keyboard?.on('keydown-ESC', closeDetails);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown-ESC', closeDetails);
      closeDetails();
    });
    const details = createImageButton(this, {
      x: 984, y: 472, width: 126, height: 64, imageHeight: 43, texture: 'contract-small', frame: 'ui',
      label: '詳細 ›', layoutId: 'ContractScene.details', parent: screen, enabled: Boolean(skill),
      textStyle: { fontSize: 21, resolution: 2 }, hoverTint: 0xffe4ac,
      canActivate: () => !busy && !detailsOpen, onClick: openDetails,
    });

    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : 治療薬の消費数と契約する・しないの選択肢を下部にまとめる
     * ================================== */
    screen.add(this.add.rectangle(640, 618, 1280, 204, 0x17201e, 0.88));
    screen.add(this.add.rectangle(640, 516, 1280, 1, 0xd7b676, 0.75));
    text(screen, 640, 544, 'この花と契約しますか？', 26, true);
    const potion = this.add.image(373, 583, potionTexture);
    potion.setScale(48 / Math.max(potion.width, potion.height));
    screen.add(potion);
    text(screen, 497, 583, '治療薬 ×1 を使用', 20);
    screen.add(this.add.rectangle(642, 583, 1, 22, 0xd7b676, 0.55));
    const countLabel = text(screen, 813, 583, '所持数を確認中…', 20).setName('contract-potion-count');
    const initialMessage = owned ? '契約済みの花は花片 ×1 を獲得します。クリア報酬も受け取れます。'
      : 'どちらを選んでもクリア報酬を受け取れます';
    const message = text(screen, 640, 697, initialMessage, 15).setName('contract-message');
    message.setWordWrapWidth(1120, true);

    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 契約の有無にかかわらずクリア結果を保存してリザルトへ進む
     * ================================== */
    const finish = async (contracted: boolean) => {
      const completion = await completeStage(stageId, rewardRunId);
      if (!active) return;
      this.scene.start(SCENE_KEYS.RESULT, {
        ...completion, stageId, stageNumber, victory: true,
        contractMessage: contracted ? contractMessage : undefined,
        contractFlowerId: flower.id, contracted,
        fromContract: true, formation: loadFormation(),
      });
    };
    const yes = createImageButton(this, {
      x: 840, y: 644, width: 340, height: 84, imageHeight: 62, texture: 'contract-primary', frame: 'ui',
      label: '契約する', layoutId: 'ContractScene.confirm', parent: screen,
      textStyle: { fontSize: 27, resolution: 2 }, hoverTint: 0xffe8bc,
      canActivate: () => !busy && !detailsOpen && ((count ?? 0) > 0 || Boolean(contractMessage)),
      onClick: () => { void confirm(); },
    });
    const no = createImageButton(this, {
      x: 440, y: 644, width: 340, height: 84, imageHeight: 62, texture: 'contract-wood', frame: 'ui',
      label: '契約しない', layoutId: 'ContractScene.cancel', parent: screen,
      textStyle: { fontSize: 27, resolution: 2 }, hoverTint: 0xffe4ac,
      canActivate: () => !busy && !detailsOpen && !contractMessage,
      onClick: () => { void decline(); },
    });
    yes.hit.setName('flower-contract-confirm');
    no.hit.setName('flower-contract-decline');

    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : 所持数の取得前・治療薬不足・通信中には契約ボタンを無効にする
     * ================================== */
    const updateControls = () => {
      const canConfirm = !busy && ((count ?? 0) > 0 || Boolean(contractMessage));
      const states = [[yes, canConfirm], [no, !busy && !contractMessage], [details, !busy && Boolean(skill)]] as const;
      states.forEach(([button, enabled]) => {
        button.image.clearTint().setAlpha(enabled ? 1 : 0.4);
        button.label.setAlpha(enabled ? 1 : 0.5);
        if (enabled) button.hit.setInteractive({ useHandCursor: true });
        else button.hit.disableInteractive();
      });
      countLabel.setText(count === undefined ? '所持数を確認できません'
        : contractMessage ? '使用後の所持数 ' + count
        : '所持数 ' + count + ' → ' + Math.max(0, count - 1) + (count === 0 ? '（不足）' : ''));
    };

    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 治療薬を消費して契約し、成功後にクリア報酬を受け取る
     * ================================== */
    const confirm = async () => {
      if (busy || detailsOpen || (contractMessage === undefined && (count ?? 0) < 1)) return;
      busy = true;
      updateControls();
      playSe(this, 'flower-contract-confirm', 0.4);
      message.setText('契約を確認中…').setColor('#fff1d7');
      try {
        if (!contractMessage) {
          const state = await requestShop('contract', potionId, 1, flower.id);
          if (!active) return;
          let localOutcome: 'new' | 'duplicate' = 'new';
          /* === [ 担当 : 250082 武田優人 ] ===
           * 処理内容 : DBで契約が成功してから端末側の契約記録も更新する
           * ================================== */
          try { localOutcome = prepareFlowerContract(flower.id)(); }
          catch {
            /* 端末保存に失敗しても、
             * 成功済みの契約を再送しないよう
             * DBの結果を優先して先へ進む。 */
          }
          const outcome = state.contractOutcome ?? localOutcome;
          count = state.items[String(potionId)] ?? 0;
          contractMessage = outcome === 'new' ? flower.name + 'と契約しました' : flower.name + 'の花片 ×1 を獲得しました';
          updateControls();
          message.setText(contractMessage + ' ／ クリア結果を保存中…');
        }
        await finish(true);
      } catch (error) {
        if (!active) return;
        busy = false;
        updateControls();
        message.setText(error instanceof Error ? error.message : '契約できませんでした。').setColor('#ffc1b1');
      }
    };
    const decline = async () => {
      if (busy || detailsOpen || contractMessage) return;
      busy = true;
      updateControls();
      playSe(this, 'flower-contract-decline', 0.4);
      message.setText('クリア結果を保存中…').setColor('#fff1d7');
      try {
        await finish(false);
      } catch {
        if (!active) return;
        busy = false;
        updateControls();
        message.setText('クリア結果を保存できませんでした。もう一度お試しください。').setColor('#ffc1b1');
      }
    };
    updateControls();
    countLabel.setText('所持数を確認中…');
    trackSceneLoading(this, requestShop().then(state => {
      if (!active) return;
      count = state.items[String(potionId)] ?? 0;
      updateControls();
    }).catch(() => {
      if (!active) return;
      updateControls();
      message.setText('所持数を取得できませんでした。契約せずに報酬を受け取ることはできます。').setColor('#ffc1b1');
    }));
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 文字更新後も、本文やボタンの文字を滑らかに描画する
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
