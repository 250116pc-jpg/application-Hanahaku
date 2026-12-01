/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250116
 * 氏名：武田優人、中村伊安
 * ================================== */
import { createFittedContainer, createImageButton } from '../utils/ui';
import { enableSceneUiLayout } from '../utils/ui/layout';
import Phaser from 'phaser';
import { openSceneWithLoading, trackSceneLoading } from '../utils/ui/scene-loading';
import testData, { getFlowerSkill } from './test_data';
import type { CharacterData } from './test_data';
import { SCENE_KEYS } from './sceneKeys';
import { navigateToTownMap } from './HomeScene/townMapNavigation';
import { applySmoothDisplay, BACK_BUTTON_POSITION } from '../utils/ui';
import background from '../assets/ui/training_background.png';
import parchment from '../assets/ui/training_panel.png';
import buttonArtwork from '../assets/ui/training_button_wood.png';
import selectedTabArtwork from '../assets/ui/training_tab_wood_selected.png';
import titleOrnament from '../assets/ui/training_title_ornament.png';
import compactButtonArtwork from '../assets/ui/training_button_wood_square.png';
import skillDefinitions from '../../php/skill/skills.json';
import { getMenuButtonDimensions } from '../display/MenuButtonLayout';
import { requestShop, shopCatalog } from './shop/ShopApi';
import { getShopItemImageUrl } from './shop/assets';
import { getPhpBaseUrl } from '../auth/PhpBaseUrl';
import { playSe } from '../audio/BgmManager';
import trainingScrollPreview from '../assets/audio/training-scroll-preview.mp3';
import trainingLevelPreview from '../assets/audio/training-level-preview.mp3';
import {
  MAX_FLOWER_LEVEL,
  experienceThresholds,
  flowerStats,
  batchPreview,
  targetMaterials,
  skillThresholds
} from './training/trainingRules';

// ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー
// 共通設定・状態管理
// ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー

// 花とスキルの画像をまとめて読み込む
const flowerImages = import.meta.glob('../assets/images/pixel_flowers/*.png', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>;
const skillImages = import.meta.glob('../assets/system/skill/icons/*.png', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>;

// タブの種類の定義
type Tab = 'status' | 'level' | 'skill';
// 花の基本情報に育成情報を追加（大きな経験値も正確に扱えるようにexpは文字列で保存）
type TrainingFlower = CharacterData & { exp: string; skillLevel: number; skillExp: string };

// 育成画面で使う共通設定
const TABS: Array<[Tab, string]> = [
  ['status', 'ステータス'],
  ['level', 'レベル強化'],
  ['skill', 'スキル強化']
];
const COLORS = {
  ink: '#17243d',
  muted: '#79694f',
  gold: '#d9b579',
  green: '#315b57',
  cream: 0xf8f4e8,
  line: 0xc5aa76,
  navy: 0x102d45
};
const CONTENT_OFFSET_Y = 20;
const seeds = shopCatalog.filter(item => item.id >= 6 && item.id <= 10);
const nutrients = shopCatalog.filter(
  item => item.category === 'material' && item.name.startsWith('栄養剤')
);

export class TrainingScene extends Phaser.Scene {
  // 選択中の花・タブ・ページと強化素材を管理
  private selectedFlowerId =
    testData.characters.find(flower => flower.code === 'sunflower')?.id ??
    testData.characters[0].id;
  private activeTab: Tab = 'status';
  private currentPage = 0;

  private targetLevel = 2;
  private targetPlan?: ReturnType<typeof targetMaterials>;
  private selectedMaterials: Record<string, number> = {};

  // 所持素材と花の情報、読み込み状態を管理
  private inventory: Record<string, number> = {};
  private inventoryStatus: 'loading' | 'ready' | 'error' = 'loading';
  private inventoryError = '';
  private inventoryRequestId = 0;

  private ownedFlowers: TrainingFlower[] = [];
  private flowersStatus: 'loading' | 'ready' | 'error' = 'loading';
  private flowersError = '';
  private flowersRequestId = 0;

  // 強化中の状態やメッセージ、画面を開き直したことを見分ける番号を管理
  private upgrading = false;
  private upgradeMessage = '';
  private upgradeResultUnknown = false;
  private sceneVersion = 0;

  // 画面の各パーツと花のアニメーションを管理
  private layout!: Phaser.GameObjects.Container;
  private content!: Phaser.GameObjects.Container;
  private flowerIdleTween?: Phaser.Tweens.Tween;
  private portrait!: Phaser.GameObjects.Container;
  private effects!: Phaser.GameObjects.Container;
  private portraitId = -1;

  // レベルや経験値の表示と強化演出を管理
  private flowerLevelText?: Phaser.GameObjects.Text;
  private upgradeButtonLabel?: Phaser.GameObjects.Text;
  private upgradeStatusText?: Phaser.GameObjects.Text;
  private expText?: Phaser.GameObjects.Text;
  private expGaugeFill?: Phaser.GameObjects.Rectangle;
  private finishEffect?: () => void;

  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー
  // 初期化・読み込み
  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー

  constructor() {
    super(SCENE_KEYS.TRAINING);
  }

  // 指定された花とページを選び、目標レベルや素材の選択をリセットする
  init(data: { characterId?: number } = {}): void {
    if (testData.characters.some(flower => flower.id === data.characterId))
      this.selectedFlowerId = data.characterId!;
    this.currentPage = Math.floor(
      testData.characters.findIndex(flower => flower.id === this.selectedFlowerId) / 6
    );
    this.selectedMaterials = {};
    this.targetLevel = 2;
    this.targetPlan = undefined;
  }

  // 使用する画像、音声の読み込み
  preload(): void {
    this.load.audio('training-scroll-preview', trainingScrollPreview);
    this.load.audio('training-level-preview', trainingLevelPreview);
    this.load.image('training-garden', background);
    this.load.image('training-parchment', parchment);
    this.load.image('training-button', buttonArtwork);
    this.load.image('training-tab', selectedTabArtwork);
    this.load.image('training-compact-button', compactButtonArtwork);
    this.load.image('training-title-ornament', titleOrnament);

    // 栄養剤、種、花、スキルの画像を読み込む
    [...nutrients, ...seeds].forEach(item =>
      this.load.image(`training-nutrient-${item.id}`, getShopItemImageUrl(item.id))
    );
    testData.characters.forEach(flower => {
      const url = flowerImages[`../assets/images/pixel_flowers/${flower.code}.png`];
      if (url) this.load.image(`training-flower-${flower.id}`, url);
    });
    skillDefinitions.skills.forEach(skill => {
      const url = skillImages[`../assets/system/skill/icons/${skill.icon}.png`];
      if (url) this.load.image(`training-skill-${skill.id}`, url);
    });
  }

  // 画面と部品を準備し、持っている素材と花を読み込み始める
  create(): void {
    // 設定画面で変更したGUIやボタンの位置・大きさを、この画面にも反映する
    enableSceneUiLayout(this);
    this.sceneVersion++;
    this.upgrading = false;
    this.upgradeMessage = '';
    this.upgradeResultUnknown = false;

    // ボタン画像の周りにある透明な余白を省き、表示に使う範囲を登録する
    const buttonFrames: Array<[string, number, number, number, number]> = [
      ['training-button', 25, 122, 2122, 459],
      ['training-tab', 9, 102, 2154, 492],
      ['training-compact-button', 74, 81, 1106, 1098]
    ];
    buttonFrames.forEach(([key, x, y, width, height]) => {
      const texture = this.textures.get(key);
      if (!texture.has('rect')) texture.add('rect', 0, x, y, width, height);
    });

    // 入力とカメラの設定
    this.input.enabled = true;
    this.cameras.main.setScroll(0, 0).setRoundPixels(false);
    // パネル画像を384×256のサイズで作成
    if (!this.textures.exists('training-panel-ui')) {
      const texture = this.textures.createCanvas('training-panel-ui', 384, 256);
      if (texture) {
        texture.context.drawImage(
          this.textures.get('training-parchment').getSourceImage() as HTMLImageElement,
          0,
          0,
          384,
          256
        );
        texture.refresh();
        texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
    }

    // 見出しの飾り線の表示範囲を設定
    const ornament = this.textures.get('training-title-ornament');
    if (!ornament.has('divider')) ornament.add('divider', 0, 0, 260, 2172, 200);

    // 1280×720を基準に画面サイズを調整して中央に配置
    this.layout = createFittedContainer(this);
    this.layout.add(this.add.image(640, 360, 'training-garden').setDisplaySize(1280, 720));
    this.layout.add(this.add.rectangle(640, 360, 1280, 720, 0x20120a, 0.14));
    this.portraitId = -1;
    this.portrait = this.add.container(0, CONTENT_OFFSET_Y);
    this.layout.add(this.portrait);
    this.content = this.add.container(0, CONTENT_OFFSET_Y);
    this.layout.add(this.content);

    // 演出と見出しを作成し、所持素材と花の情報を読み込む
    this.effects = this.add.container(0, CONTENT_OFFSET_Y);
    this.layout.add(this.effects);
    this.createHeader();
    this.inventory = {};
    this.inventoryStatus = 'loading';
    this.ownedFlowers = [];
    this.flowersStatus = 'loading';
    this.render();
    trackSceneLoading(this, this.loadInventory());
    trackSceneLoading(this, this.loadOwnedFlowers());
    applySmoothDisplay(this, [
      'training-garden',
      'training-parchment',
      'training-button',
      'training-tab',
      'training-compact-button',
      'training-title-ornament'
    ]);

    // 画面終了時に音声やアニメーションを止め、古い通信結果を無効にする
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.sound.stopByKey('training-scroll-preview');
      this.sound.stopByKey('training-level-preview');
      this.inventoryRequestId++;
      this.flowersRequestId++;
      this.sceneVersion++;
      this.finishEffect?.();
      this.finishEffect = undefined;
      this.flowerIdleTween?.remove();
      this.flowerIdleTween = undefined;
    });
  }

  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー
  // 共通の描画部品
  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー

  // 指定した位置に文字を表示する（サイズと色も設定可能）
  private text(
    x: number,
    y: number,
    value: string,
    size = 20,
    color = COLORS.ink
  ): Phaser.GameObjects.Text {
    const text = this.add.text(x, y, value, {
      fontFamily: '"Yu Gothic", "Meiryo", sans-serif',
      fontSize: size,
      color,
      fontStyle: 'bold',
      resolution: 2
    });
    this.content.add(text);
    return text;
  }

  // 指定した位置とサイズで枠付きの背景を作成
  private box(
    x: number,
    y: number,
    w: number,
    h: number,
    color = COLORS.cream,
    radius = 16,
    border = COLORS.line
  ): Phaser.GameObjects.Graphics {
    const backgroundGraphics = this.add
      .graphics()
      .fillStyle(color)
      .fillRoundedRect(x, y, w, h, radius)
      .lineStyle(1, border)
      .strokeRoundedRect(x, y, w, h, radius);
    this.content.add(backgroundGraphics);
    return backgroundGraphics;
  }

  // 画像を9分割して、指定した大きさのパネルを表示
  private panel(x: number, y: number, w: number, h: number): void {
    const corner = Math.min(68, h / 3);
    this.content.add(
      this.add.nineslice(x + w / 2, y + h / 2, 'training-panel-ui', undefined, w, h, corner, corner, corner, corner)
    );
  }

  // ボタンの画像や文字、クリックできる範囲を設定
  private button(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    action: () => void,
    selected = false,
    enabled = true,
    highlight = false
  ): Phaser.GameObjects.Text {
    // メニューのボタンサイズ設定を使い、共通部品で画像・文字・クリック範囲をまとめて作る
    const dimensions = getMenuButtonDimensions(w, h);
    const centerX = x + w / 2,
      centerY = y + h / 2;
    const isTab = h === 58;
    const isCompact = w <= 54;
    const texture = isCompact
      ? 'training-compact-button'
      : (isTab || highlight) && selected
        ? 'training-tab'
        : 'training-button';
    const large = dimensions.fontScale > 1;
    return createImageButton(this, {
      parent: this.content,
      x: centerX,
      y: centerY,
      width: large ? dimensions.width : w,
      height: large ? dimensions.height : h,
      texture,
      frame: 'rect',
      label,
      layoutId: `TrainingScene.${label}`,
      imageWidth: large ? dimensions.width : isCompact ? Math.min(46, w + 8) : isTab ? w : w + 8,
      imageHeight: large ? dimensions.height : isCompact ? Math.min(46, h + 8) : isTab ? h : h + 7,
      textStyle: {
        fontSize: (isCompact ? (w < 32 ? 20 : 24) : 18) * dimensions.fontScale,
        resolution: 2
      },
      enabled,
      hoverAlpha: 0.8,
      onClick: action
    }).label;
  }

  // 花の画像を縦横比を保ったまま指定サイズで表示
  private flowerImage(
    flower: CharacterData,
    x: number,
    y: number,
    size: number
  ): Phaser.GameObjects.Image | undefined {
    const key = `training-flower-${flower.id}`;
    if (!this.textures.exists(key)) return undefined;
    const image = this.add
      .image(x, y, key)
      .setScale(
        size /
          Math.max(
            this.textures.get(key).getSourceImage().width,
            this.textures.get(key).getSourceImage().height
          )
      );
    this.content.add(image);
    return image;
  }

  // 長い文章を指定した文字数で改行する
  private wrapped(value: string, columns = 28): string {
    return value
      .split('\n')
      .map(line =>
        Array.from(line).reduce(
          (result, char, index) => result + (index && index % columns === 0 ? '\n' : '') + char,
          ''
        )
      )
      .join('\n');
  }

  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー
  // 育成画面の表示
  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー

  // 画面上部の見出しと戻るボタンを作成
  private createHeader(): void {
    const previousContent = this.content;
    this.content = this.add.container(0, 0);
    this.layout.add(this.content);
    this.text(640, 43, '育成', 40, '#fff4dc')
      .setFontFamily('"Yu Mincho", "MS PMincho", serif')
      .setFontStyle('normal')
      .setOrigin(0.5)
      .setShadow(0, 2, '#241008', 3, true, true);
    this.content.add(
      this.add.image(640, 74, 'training-title-ornament', 'divider').setScale(300 / 2172)
    );
    this.button(BACK_BUTTON_POSITION.x - 70, BACK_BUTTON_POSITION.y - 8, 140, 36, '‹  町マップへ', () => navigateToTownMap(this));
    this.content = previousContent;
  }

  // 選択中の花やタブに合わせて画面を更新
  private render(): void {
    this.content.removeAll(true);
    // 古い文字やゲージの参照をリセット
    this.upgradeButtonLabel = undefined;
    this.upgradeStatusText = undefined;
    this.expText = undefined;
    this.expGaugeFill = undefined;
    const flower = this.ownedFlowers.find(item => item.id === this.selectedFlowerId);

    // 選択した花が変わった場合だけ、左の表示を更新
    if (this.portraitId !== (flower?.id ?? 0)) {
      this.flowerIdleTween?.remove();
      this.portrait.removeAll(true);
      const previousContent = this.content;
      this.content = this.portrait;
      if (flower) this.renderPortrait(flower);
      else {
        this.panel(36, 88, 400, 410);
        this.text(236, 290, '✿', 64, '#c6b58b').setOrigin(0.5);
      }
      this.content = previousContent;
      this.portraitId = flower?.id ?? 0;
    }
    if (flower) this.flowerLevelText?.setText(`Lv.${flower.level}`);
    TABS.forEach(([tab, label], index) => {
      const x = 460 + index * 264;
      this.button(x, 88, 256, 58, label, () => {
        this.activeTab = tab;
        this.resetTargetSelection();
        this.upgradeMessage = '';
        this.render();
      }, this.activeTab === tab);
    });
    this.panel(460, 160, 784, 338);
    if (!flower) {
      const message =
        this.flowersStatus === 'loading'
          ? '契約済みの花を読み込み中…'
          : this.flowersStatus === 'error'
            ? this.flowersError
            : '育成できる契約済みの花がありません。';
      this.text(852, 292, this.wrapped(message, 32), 20, COLORS.muted).setAlign('center').setOrigin(0.5);
      if (this.flowersStatus === 'error')
        this.button(752, 350, 200, 46, '再読み込み', () => {
          void this.reloadAfterUpgradeError();
        });
    } else if (this.activeTab === 'status') this.renderStatus(flower);
    else if (this.activeTab === 'level') this.renderLevel(flower);
    else this.renderSkill(flower);
    this.renderRoster();
  }

  // 選択した花の画像や情報を表示し、上下に動くアニメーションを設定
  private renderPortrait(flower: CharacterData): void {
    this.panel(36, 88, 400, 410);
    this.text(236, 177, '★'.repeat(flower.rarity), 16, '#b78028').setOrigin(0.5, 0);
    this.text(236, 153, flower.name, 32)
      .setOrigin(0.5)
      .setFontFamily('"Yu Mincho", "MS PMincho", serif');
    const halo = this.add.graphics();
    for (let r = 148; r > 0; r -= 8) halo.fillStyle(0xffe3a3, 0.035).fillCircle(236, 305, r);
    halo.lineStyle(1, 0xb7995b, 0.4).strokeCircle(236, 305, 126).strokeCircle(236, 305, 138);
    halo.fillStyle(0x9c7545, 0.2).fillEllipse(236, 394, 160, 23);
    this.content.add(halo);
    const image = this.flowerImage(flower, 236, 301, 223);
    if (image)
      this.flowerIdleTween = this.tweens.add({
        targets: image,
        y: 296,
        duration: 2300,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });
    this.text(236, 415, `${flower.element}属性   ·   ${flower.role}   ·   ${flower.season}の花`, 16, COLORS.muted).setOrigin(0.5);
    this.flowerLevelText = this.text(62, 459, `Lv.${flower.level}`, 24);
    this.text(129, 466, `/ ${flower.maxLevel}`, 16, COLORS.muted);

    // 選択中の花の図鑑詳細画面へ移動
    this.button(276, 449, 133, 35, '花の詳細  ›', () => {
      openSceneWithLoading(this, SCENE_KEYS.ENCYCLOPEDIA, {
        flowerId: flower.id,
        returnToTraining: true
      });
    });
  }

  // 花のステータスとスキルを表示
  private renderStatus(flower: TrainingFlower): void {
    this.text(488, 184, 'ステータス', 23);
    const rows = [
      ['HP', 'hp', 0x72a478],
      ['MP', 'mp', 0x689fb0],
      ['ATK', 'atk', 0xc18b6c],
      ['DEF', 'def', 0xb4a36c]
    ] as const;
    rows.forEach(([label, key, color], index) => {
      const x = 488 + (index % 2) * 372,
        y = 231 + Math.floor(index / 2) * 70;
      this.box(x, y, 352, 58, 0xeeeadd, 9, 0xe3ddcd);
      this.text(x + 16, y + 10, label, 17, COLORS.muted);
      this.text(x + 330, y + 8, String(flower.stats[key]), 24).setOrigin(1, 0);
      this.content.add(this.add.rectangle(x + 16, y + 45, 320, 3, 0xdad8ca).setOrigin(0, 0.5));
      // 所持している花の最大ステータスを基準にバーの長さを計算
      const ratio =
        flower.stats[key] / Math.max(1, ...this.ownedFlowers.map(item => item.stats[key]));
      this.content.add(this.add.rectangle(x + 16, y + 45, 320 * ratio, 3, color).setOrigin(0, 0.5));
    });
    this.text(488, 383, `SPD  ${flowerStats(flower.id, flower.level)?.spd ?? '—'}`, 17);
    const skill = getFlowerSkill(flower.id);
    this.text(488, 422, 'この花のスキル', 14, COLORS.muted);
    this.text(1215, 422, `Lv.${flower.skillLevel}`, 17, COLORS.green).setOrigin(1, 0);
    this.text(488, 448, this.wrapped(skill?.name ?? 'スキル未設定', 35), 18);
  }

  // レベル強化とスキル強化を同じ画面で表示し、タブに合わせて素材、上限、経験値を切り替える
  private renderLevel(flower: TrainingFlower): void {
    const isSkillUpgrade = this.activeTab === 'skill';
    const materials = isSkillUpgrade ? seeds : nutrients;
    const currentLevel = isSkillUpgrade ? flower.skillLevel : flower.level;
    const currentExp = isSkillUpgrade ? flower.skillExp : flower.exp;
    const maxLevel = isSkillUpgrade ? skillThresholds.length : MAX_FLOWER_LEVEL;
    // 選択した素材から強化後のレベルや経験値を計算
    const preview = this.previewMaterials(flower);
    if (isSkillUpgrade) {
      // 上段をスキル専用の見出しにして、名前とアイコンを大きく見せる
      const skill = skillDefinitions.skills.find(item => item.id === flower.id);
      const iconKey = `training-skill-${skill?.id}`;
      if (skill && this.textures.exists(iconKey)) {
        const icon = this.add.image(540, 212, iconKey);
        icon.setScale(68 / Math.max(icon.width, icon.height));
        this.content.add(icon);
      }
      this.content.add(this.add.rectangle(592, 212, 1, 48, 0xb88c40));
      const skillName = this.text(617, 212, skill?.name ?? 'スキル未設定', 32, COLORS.ink).setOrigin(0, 0.5);
      if (skillName.width > 599) skillName.setScale(599 / skillName.width);
      this.content.add(this.add.rectangle(488, 250, 728, 1, 0xc5aa76).setOrigin(0, 0.5));
      this.content.add(this.add.rectangle(824, 285, 1, 46, 0xc5aa76));
      this.content.add(this.add.rectangle(488, 435, 728, 1, 0xc5aa76).setOrigin(0, 0.5));
    } else this.text(488, 183, 'レベル強化', 23);
    this.text(488, isSkillUpgrade ? 262 : 226,
      preview.used
        ? `Lv.${currentLevel}  →  Lv.${preview.afterLevel}`
        : `Lv.${currentLevel} / ${maxLevel}`,
      29,
      COLORS.green
    );

    // 目標レベルを変更するボタンを表示
    this.text(isSkillUpgrade ? 848 : 786, isSkillUpgrade ? 279 : 226, '目標', isSkillUpgrade ? 18 : 14);
    this.button(isSkillUpgrade ? 904 : 830, isSkillUpgrade ? 270 : 218, isSkillUpgrade ? 36 : 26, isSkillUpgrade ? 36 : 24, '−', () => {
      this.chooseTarget(this.targetLevel - 1);
      this.render();
    }, false, !this.upgrading && this.targetLevel > currentLevel + 1);
    this.text(isSkillUpgrade ? 975 : 892, isSkillUpgrade ? 288 : 230, 'Lv.' + this.targetLevel, isSkillUpgrade ? 23 : 19).setOrigin(0.5);
    const reachableLevel = this.maximumTarget(flower);
    this.button(isSkillUpgrade ? 1008 : 930, isSkillUpgrade ? 270 : 218, isSkillUpgrade ? 36 : 26, isSkillUpgrade ? 36 : 24, '＋', () => {
      this.chooseTarget(this.targetLevel + 1);
      this.render();
    }, false, !this.upgrading && this.inventoryStatus === 'ready' && this.targetLevel < reachableLevel);
    this.button(isSkillUpgrade ? 1120 : 1122, isSkillUpgrade ? 268 : 215, isSkillUpgrade ? 96 : 90, isSkillUpgrade ? 38 : 32, isSkillUpgrade ? '最大' : '上限', () => {
      this.chooseTarget(reachableLevel);
      this.render();
    }, false, !this.upgrading && this.inventoryStatus === 'ready' && reachableLevel > currentLevel);
    // 強化前と強化後のステータス・経験値を表示
    if (!isSkillUpgrade && preview.used)
      this.text(851, 258,
        'HP ' +
          flower.stats.hp +
          ' → ' +
          preview.stats?.hp +
          ' ／ ATK ' +
          flower.stats.atk +
          ' → ' +
          preview.stats?.atk,
        14,
        COLORS.green
      );
    this.expText = this.text(
      488,
      isSkillUpgrade ? 298 : 258,
      `累計EXP  ${BigInt(currentExp).toLocaleString('ja-JP')}${preview.used ? `  →  ${preview.afterExp.toLocaleString('ja-JP')}` : ''}`,
      16,
      COLORS.muted
    );

    if (isSkillUpgrade && this.expText.width > 320) this.expText.setScale(320 / this.expText.width);

    // 現在の経験値に合わせてゲージを表示
    this.content.add(this.add.rectangle(488, isSkillUpgrade ? 326 : 279, 728, 3, 0xd8ceb4).setOrigin(0, 0.5));
    this.expGaugeFill = this.add.rectangle(488, isSkillUpgrade ? 326 : 279, 0, 3, 0xa99150).setOrigin(0, 0.5);
    this.content.add(this.expGaugeFill);
    this.updateExperienceGauge(
      Math.min(
        Number(currentExp),
        isSkillUpgrade
          ? skillThresholds[skillThresholds.length - 1]
          : experienceThresholds[MAX_FLOWER_LEVEL - 1]
      )
    );
    // 素材の読み込み状態に合わせて表示を切り替える
    if (this.inventoryStatus === 'loading') {
      this.text(488, isSkillUpgrade ? 345 : 315, '所持している素材を読み込み中…', 18, COLORS.muted);
    } else if (this.inventoryStatus === 'error') {
      this.text(488, isSkillUpgrade ? 345 : 310, this.wrapped(this.inventoryError, 36), 17, '#9b4739');
      this.button(1040, isSkillUpgrade ? 354 : 363, 176, 40, '再読み込み', () => {
        void this.reloadAfterUpgradeError();
      });
    } else {
      const owned = materials.filter(item => (this.inventory[String(item.id)] ?? 0) > 0);
      if (!owned.length)
        this.text(488, isSkillUpgrade ? 345 : 315, isSkillUpgrade ? '種を所持していません。' : '栄養剤を所持していません。', 19, COLORS.muted);

      // 素材が少ないときはカードを広くし、アイコンと操作ボタンを見やすくする
      const cardWidth = isSkillUpgrade ? Math.min(216, Math.floor((704 - (owned.length - 1) * 16) / Math.max(1, owned.length))) : 128;
      // カードを押すと使用数を増やし、右上の丸いボタンで減らす
      owned.forEach((item, index) => {
        const x = 488 + index * (cardWidth + 16);
        const y = isSkillUpgrade ? 340 : 293;
        const cardHeight = isSkillUpgrade ? 80 : 90;
        const quantity = this.selectedMaterials[String(item.id)] ?? 0;
        const ownedCount = this.inventory[String(item.id)] ?? 0;
        this.box(x, y, cardWidth, cardHeight, quantity ? 0xffeac1 : 0xf1e6cf, 6, quantity ? 0xcf943b : 0xd6c29b);
        this.text(x + 12, y + 8, item.name, isSkillUpgrade ? 14 : 13);
        this.text(x + 12, y + 28, `所持 ${ownedCount} → ${ownedCount - quantity}`, 11, COLORS.muted);
        const image = this.add.image(x + 30, y + 59, `training-nutrient-${item.id}`);
        image.setScale(36 / Math.max(image.width, image.height));
        this.content.add(image);
        const countText = this.text(x + cardWidth - 12, y + 59, `× ${quantity}`, 22, COLORS.green).setOrigin(1, 0.5);
        if (countText.width > cardWidth - 68) countText.setScale((cardWidth - 68) / countText.width);
        const change = (amount: number): void => {
          const nextQuantity = Math.max(0, Math.min(ownedCount, quantity + amount));
          if (nextQuantity) this.selectedMaterials[String(item.id)] = nextQuantity;
          else delete this.selectedMaterials[String(item.id)];
          this.upgradeMessage = '';
          this.render();
        };
        const canIncrease = !this.upgrading && quantity < ownedCount && currentLevel < maxLevel &&
          preview.discarded === 0 && preview.afterLevel < maxLevel;
        const card = this.add.zone(x + cardWidth / 2, y + cardHeight / 2, cardWidth, cardHeight)
          .setName(`training-material-${item.id}`);
        if (canIncrease) {
          // 右上の減らすボタンと、カードを押す判定が重ならないようにする
          card.setInteractive(new Phaser.Geom.Rectangle(0, 0, cardWidth, cardHeight), (area: Phaser.Geom.Rectangle, localX: number, localY: number) =>
            Phaser.Geom.Rectangle.Contains(area, localX, localY) &&
            (localX - (cardWidth - 17)) ** 2 + (localY - 17) ** 2 > 16 ** 2
          );
          card.input!.cursor = 'pointer';
        }
        card.on('pointerup', () => { if (canIncrease) change(1); });
        this.content.add(card);
        const canDecrease = !this.upgrading && quantity > 0;
        const minus = this.add.circle(x + cardWidth - 17, y + 17, 11, 0x624422)
          .setStrokeStyle(1, 0xc5aa76)
          .setAlpha(canDecrease ? 1 : 0.35)
          .setName(`training-material-minus-${item.id}`);
        this.content.add(minus);
        this.text(minus.x, minus.y, '−', 18, '#fff5df').setOrigin(0.5).setAlpha(canDecrease ? 1 : 0.35);
        if (canDecrease) {
          minus.setInteractive(new Phaser.Geom.Circle(11, 11, 16), Phaser.Geom.Circle.Contains);
          minus.input!.cursor = 'pointer';
        }
        minus.on('pointerup', () => { if (canDecrease) change(-1); });
      });
    }
    this.text(488, isSkillUpgrade ? 452 : 400, `合計 ${preview.used}個 ／ 獲得EXP +${preview.gain.toLocaleString('ja-JP')}`, isSkillUpgrade ? 18 : 16, COLORS.green);
    if (!isSkillUpgrade && preview.discarded > 0)
      this.text(488, 423, `上限超過の ${preview.discarded.toLocaleString('ja-JP')} EXP は加算されません。`, 13, '#9b4739');

    // 選択した素材を解除し、目標を次のレベルに戻す
    this.button(isSkillUpgrade ? 850 : 835, isSkillUpgrade ? 443 : 434, isSkillUpgrade ? 140 : 125, 38, '選択解除', () => {
      this.selectedMaterials = {};
      this.targetPlan = undefined;
      this.targetLevel = Math.min(maxLevel, currentLevel + 1);
      this.upgradeMessage = '';
      this.render();
    }, false, !this.upgrading && preview.used > 0);

    // 不足経験値や強化メッセージを表示し、強化ボタンを設定
    const shortage = this.targetPlan?.missingExp
      ? '目標まで ' +
        this.targetPlan.missingExp.toLocaleString('ja-JP') +
        ' EXP不足（到達可能 Lv.' +
        this.targetPlan.reachableLevel +
        '）'
      : '';
    const message = this.upgrading
      ? '強化しています…'
      : this.upgradeMessage || shortage || preview.reason ||
        (isSkillUpgrade && preview.discarded > 0 ? `上限超過の ${preview.discarded.toLocaleString('ja-JP')} EXP は加算されません。` : '');
    this.upgradeStatusText = this.text(488, isSkillUpgrade ? 500 : 447, this.wrapped(message, isSkillUpgrade ? 60 : 23), isSkillUpgrade ? 11 : 13, isSkillUpgrade ? '#fff1d0' : COLORS.muted).setLineSpacing(3);
    this.upgradeButtonLabel = this.button(isSkillUpgrade ? 1006 : 986, isSkillUpgrade ? 440 : 430, 200, 46, this.upgrading ? '強化中…' : '強化', () => {
      void this.upgradeLevel(flower);
    }, true, !this.upgrading && !this.upgradeResultUnknown && this.flowersStatus === 'ready' && this.inventoryStatus === 'ready' && !preview.reason && preview.used > 0, true);

    // プロトタイプでは花のレベル上限を50とし、プレイヤーレベルによる制限は設けない。
    // 回復力はレベル強化による成長計算の対象に含めない。（試作品発表会後調整）
  }

  // スキル強化もレベル強化と同じ処理で表示
  private renderSkill(flower: TrainingFlower): void {
    this.renderLevel(flower);
  }

  // 所持している花を6体ずつ表示し、ページ切り替えを設定
  private renderRoster(): void {
    this.panel(36, 514, 1208, 144);
    const centerY = 514 + 144 / 2;
    const cardTop = centerY - 77 / 2;
    const pages = Math.ceil(this.ownedFlowers.length / 6);
    this.text(1208, centerY - 43, `${pages ? this.currentPage + 1 : 0}/${pages}`, 13, COLORS.muted).setOrigin(0.5, 1);
    const maxPage = Math.max(0, pages - 1);

    this.button(51, centerY - 53 / 2, 42, 53, '‹', () => {
      this.currentPage = Math.max(0, this.currentPage - 1);
      this.render();
    }, false, this.currentPage > 0);
    this.button(1187, centerY - 53 / 2, 42, 53, '›', () => {
      this.currentPage = Math.min(maxPage, this.currentPage + 1);
      this.render();
    }, false, this.currentPage < maxPage);

    // 花の画像やレベルを表示し、クリックで選択できるようにする
    this.ownedFlowers.slice(this.currentPage * 6, this.currentPage * 6 + 6).forEach((flower, index) => {
      const x = 107 + index * 178,
        selected = flower.id === this.selectedFlowerId;
      this.box(x, cardTop, 167, 77, selected ? 0xffeac1 : 0xf1e6cf, 6, selected ? 0xcf943b : 0xd6c29b);
      this.flowerImage(flower, x + 34, centerY - 3, 62);
      this.text(x + 72, centerY - 20, flower.name, 15);
      this.text(x + 72, centerY + 7, `Lv.${flower.level}`, 13, COLORS.muted);
      if (selected) this.text(x + 153, cardTop + 4, '✓', 15, COLORS.green).setOrigin(1, 0);
      const hitArea = this.add.zone(x + 83, centerY, 167, 77).setInteractive({ useHandCursor: true });
      this.content.add(hitArea);
      hitArea.on('pointerup', () => {
        this.selectedFlowerId = flower.id;
        this.resetTargetSelection();
        this.render();
      });
    });
  }

  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー
  // 強化内容の計算・選択
  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー

  // 選択した素材のIDと使用数を一覧にする
  private materials(): Array<{ itemId: number; quantity: number }> {
    return Object.entries(this.selectedMaterials)
      .filter(([, quantity]) => quantity > 0)
      .map(([id, quantity]) => ({ itemId: Number(id), quantity }));
  }

  // 選択した素材を使った場合の強化結果を計算
  private previewMaterials(flower: TrainingFlower, materials = this.materials()) {
    const isSkillUpgrade = this.activeTab === 'skill';
    return batchPreview(
      flower.id,
      isSkillUpgrade ? flower.skillLevel : flower.level,
      isSkillUpgrade ? flower.skillExp : flower.exp,
      materials,
      this.inventory,
      isSkillUpgrade
    );
  }

  // 到達可能な目標レベルを設定し、目標レベルに合わせて必要な素材を自動選択
  private chooseTarget(target: number, clearMessage = true): void {
    const flower = this.ownedFlowers.find(item => item.id === this.selectedFlowerId);
    if (!flower || this.activeTab === 'status') return;
    const isSkillUpgrade = this.activeTab === 'skill',
      level = isSkillUpgrade ? flower.skillLevel : flower.level;
    const maximum = isSkillUpgrade ? skillThresholds.length : MAX_FLOWER_LEVEL;
    const reachableLevel = this.maximumTarget(flower);
    this.targetLevel = Math.min(reachableLevel, Math.max(level + 1, target));

    // レベルアップできない場合も、次のレベルを仮の目標に素材を選ぶ
    const planningLevel =
      this.targetLevel > level ? this.targetLevel : Math.min(maximum, level + 1);
    const plan = targetMaterials(
      flower.id,
      level,
      isSkillUpgrade ? flower.skillExp : flower.exp,
      planningLevel,
      this.inventory,
      isSkillUpgrade
    );
    this.targetPlan = {
      ...plan,
      targetLevel: this.targetLevel,
      missingExp: this.targetLevel > level ? plan.missingExp : 0
    };
    this.selectedMaterials = Object.fromEntries(
      this.targetPlan.materials.map(item => [String(item.itemId), item.quantity])
    );
    if (clearMessage) this.upgradeMessage = '';
  }

  // 花やタブを切り替えたときに素材の選択をリセット
  private resetTargetSelection(): void {
    this.selectedMaterials = {};
    this.targetPlan = undefined;
    const flower = this.ownedFlowers.find(item => item.id === this.selectedFlowerId);
    if (flower) this.chooseTarget((this.activeTab === 'skill' ? flower.skillLevel : flower.level) + 1);
  }

  // 所持素材で到達できる最大レベルを計算
  private maximumTarget(flower: TrainingFlower): number {
    const isSkillUpgrade = this.activeTab === 'skill',
      level = isSkillUpgrade ? flower.skillLevel : flower.level;
    const maximum = isSkillUpgrade ? skillThresholds.length : MAX_FLOWER_LEVEL;
    if (level >= maximum || this.inventoryStatus !== 'ready') return level;
    return targetMaterials(
      flower.id,
      level,
      isSkillUpgrade ? flower.skillExp : flower.exp,
      maximum,
      this.inventory,
      isSkillUpgrade
    ).reachableLevel;
  }

  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー
  // データ取得・強化の保存
  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー

  // 通信失敗後は花と素材を両方取得できたときだけ再操作を許可する。
  private async reloadAfterUpgradeError(): Promise<void> {
    await Promise.all([this.loadOwnedFlowers(true), this.loadInventory(true)]);
    if (!this.sys.isActive()) return;
    if (this.flowersStatus === 'ready' && this.inventoryStatus === 'ready') {
      this.upgradeResultUnknown = false;
      this.upgradeMessage = '';
      this.selectedMaterials = {};
      this.chooseTarget(this.targetLevel, false);
    }
    this.render();
  }

  // ログイン中のユーザーの所持素材を読み込む
  private async loadInventory(silent = false): Promise<void> {
    // 古い通信結果で上書きされないようにする
    const requestId = ++this.inventoryRequestId;
    this.inventoryStatus = 'loading';
    if (!silent && this.activeTab !== 'status') this.render();
    try {
      // ショップAPIから所持アイテムの情報を取得
      const state = await requestShop('state');
      // 古い通信結果や画面終了後の処理を防ぐ
      if (requestId !== this.inventoryRequestId || !this.sys.isActive()) return;
      if (
        !state.items ||
        typeof state.items !== 'object' ||
        Array.isArray(state.items) ||
        Object.values(state.items).some(count => !Number.isSafeInteger(count) || count < 0)
      ) {
        throw new Error('所持品データの形式を確認してください。');
      }
      this.inventory = state.items;
      this.inventoryStatus = 'ready';
      if (this.flowersStatus === 'ready') this.chooseTarget(this.targetLevel, false);
    } catch (error) {
      if (requestId !== this.inventoryRequestId || !this.sys.isActive()) return;
      this.inventoryStatus = 'error';
      this.inventoryError =
        error instanceof Error ? error.message : '所持品を読み込めませんでした。';
    }
    if (!silent && this.activeTab !== 'status') this.render();
  }

  // ログイン中のユーザーの所持花と育成情報を読み込む
  private async loadOwnedFlowers(silent = false): Promise<void> {
    // 古い通信結果で上書きされないようにする
    const requestId = ++this.flowersRequestId;
    this.flowersStatus = 'loading';
    if (!silent) {
      this.ownedFlowers = [];
      this.render();
    }

    // 8秒経過、または画面終了時に通信を中止
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const abort = (): void => controller.abort();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, abort);
    try {
      // ログインCookieを使ってPHPから所持花を取得
      const response = await fetch(`${getPhpBaseUrl()}/flower/owned.php`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        cache: 'no-store',
        signal: controller.signal
      });
      const result = await response.json();
      if (!response.ok || result?.ok !== true)
        throw new Error(result?.error ?? '契約済みの花を読み込めませんでした。');
      if (!Array.isArray(result.flowers)) {
        throw new Error('契約済みの花のデータが正しくありません。');
      }

      // 花IDごとに育成情報を管理
      const progress = new Map<
        number,
        { level: number; exp: string; skillLevel: number; skillExp: string }
      >();
      // 取得した花の育成データが正しいか確認
      for (const row of result.flowers) {
        if (
          !row ||
          !Number.isSafeInteger(row.flowerId) ||
          row.flowerId < 1 ||
          progress.has(row.flowerId) ||
          !Number.isSafeInteger(row.level) ||
          row.level < 1 ||
          !Number.isSafeInteger(row.skillLevel) ||
          row.skillLevel < 1 ||
          typeof row.skillExp !== 'string' ||
          !/^[0-9]+$/.test(row.skillExp) ||
          typeof row.exp !== 'string' ||
          !/^[0-9]+$/.test(row.exp)
        ) {
          throw new Error('花の育成データが正しくありません。');
        }
        progress.set(row.flowerId, {
          level: row.level,
          exp: row.exp,
          skillLevel: row.skillLevel,
          skillExp: row.skillExp
        });
      }
      if (requestId !== this.flowersRequestId || !this.sys.isActive()) return;

      // 花の基本データとDBの育成情報を組み合わせる
      this.ownedFlowers = testData.characters.flatMap(flower => {
        const saved = progress.get(flower.id);
        if (!saved) return [];
        const stats = flowerStats(flower.id, saved.level);
        return [
          {
            ...flower,
            ...saved,
            maxLevel: MAX_FLOWER_LEVEL,
            stats: {
              ...flower.stats,
              hp: stats?.hp ?? 0,
              mp: stats?.mp ?? 0,
              atk: stats?.atk ?? 0,
              def: stats?.def ?? 0
            }
          }
        ];
      });
      if (progress.size > 0 && this.ownedFlowers.length === 0) {
        throw new Error('所持している花の育成用データが未登録です。');
      }
      // 選択中の花とページを調整し、読み込みを完了する
      if (!this.ownedFlowers.some(flower => flower.id === this.selectedFlowerId))
        this.selectedFlowerId = this.ownedFlowers[0]?.id ?? 0;
      this.currentPage = Math.max(
        0,
        Math.floor(this.ownedFlowers.findIndex(flower => flower.id === this.selectedFlowerId) / 6)
      );
      this.flowersStatus = 'ready';
      if (this.inventoryStatus === 'ready') this.chooseTarget(this.targetLevel, false);
    } catch (error) {
      if (requestId !== this.flowersRequestId || !this.sys.isActive()) return;
      this.flowersStatus = 'error';
      this.ownedFlowers = [];
      this.flowersError =
        error instanceof TypeError || (error instanceof Error && error.name === 'AbortError')
          ? '通信できませんでした。接続を確認して、もう一度お試しください。'
          : error instanceof Error ? error.message : '所持花を読み込めませんでした。';
    } finally {
      // 通信終了後にタイマーとイベントを解除
      window.clearTimeout(timer);
      this.events.off(Phaser.Scenes.Events.SHUTDOWN, abort);
    }
    if (!silent && requestId === this.flowersRequestId && this.sys.isActive()) this.render();
  }

  // 強化内容をPHPに送り、結果に合わせて画面を更新
  private async upgradeLevel(flower: TrainingFlower): Promise<void> {
    if (this.upgrading || this.inventoryStatus !== 'ready' || this.flowersStatus !== 'ready')
      return;
    const isSkillUpgrade = this.activeTab === 'skill';
    const preview = this.previewMaterials(flower);
    if (this.upgradeResultUnknown || this.flowersStatus !== 'ready' || this.inventoryStatus !== 'ready' || preview.reason || preview.used < 1) return;
    // 古い画面の通信結果を使わないよう管理番号を保存
    const startedSceneVersion = this.sceneVersion;
    // 強化前のレベルと経験値もPHPに送信（別のブラウザなどで強化されていないか確認するため）
    const body = {
      kind: isSkillUpgrade ? 'skill' : 'level',
      flowerId: flower.id,
      materials: this.materials(),
      expectedLevel: isSkillUpgrade ? flower.skillLevel : flower.level,
      expectedExp: isSkillUpgrade ? flower.skillExp : flower.exp
    };

    // 強化中は操作を止め、保存中のメッセージを表示
    this.upgrading = true;
    this.upgradeMessage = '';
    this.input.enabled = false;
    this.upgradeButtonLabel?.setText('保存中…');
    this.upgradeStatusText?.setText('強化しています…');

    // PHPに強化内容を送信し、10秒でタイムアウトするよう設定
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`${getPhpBaseUrl()}/flower/upgrade.php`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      const result = await response.json();
      if (!response.ok || result?.ok !== true)
        throw new Error(result?.error ?? '強化を完了できませんでした。');
      if (startedSceneVersion !== this.sceneVersion || !this.sys.isActive()) return;

      // PHPから返ってきた強化結果が正しいか確認
      // 大きな経験値も正確に比較できるようBigIntを使用
      if (
        result.flowerId !== flower.id ||
        !Number.isSafeInteger(result.level) ||
        result.level < flower.level ||
        result.level > MAX_FLOWER_LEVEL ||
        typeof result.exp !== 'string' ||
        !/^[0-9]+$/.test(result.exp) ||
        BigInt(result.exp) > BigInt(experienceThresholds[MAX_FLOWER_LEVEL - 1]) ||
        BigInt(result.exp) < BigInt(flower.exp) ||
        !Number.isSafeInteger(result.skillLevel) ||
        result.skillLevel < 1 ||
        typeof result.skillExp !== 'string' ||
        !/^[0-9]+$/.test(result.skillExp) ||
        (isSkillUpgrade
          ? result.skillLevel !== preview.afterLevel || Number(result.skillExp) !== preview.afterExp
          : result.level !== preview.afterLevel || Number(result.exp) !== preview.afterExp) ||
        this.materials().some(
          item =>
            result.items?.[String(item.itemId)] !==
            (this.inventory[String(item.itemId)] ?? 0) - item.quantity
        ) ||
        !result.items ||
        typeof result.items !== 'object' ||
        Array.isArray(result.items) ||
        Object.values(result.items).some(count => !Number.isSafeInteger(count) || Number(count) < 0)
      ) {
        throw new Error('強化結果を確認できませんでした。最新の状態を取得します。');
      }

      // 強化成功後の演出を再生し、終了するまで待つ
      await this.playUpgradeEffect(
        flower,
        isSkillUpgrade ? result.skillLevel : result.level,
        Number(isSkillUpgrade ? result.skillExp : result.exp)
      );
      // 演出中に画面が閉じられていないか確認
      if (startedSceneVersion !== this.sceneVersion || !this.sys.isActive()) return;
      // 強化後のレベルやステータス、所持素材を更新
      const stats = flowerStats(flower.id, result.level);
      this.ownedFlowers = this.ownedFlowers.map(item =>
        item.id === flower.id
          ? {
              ...item,
              level: result.level,
              exp: result.exp,
              skillLevel: result.skillLevel,
              skillExp: result.skillExp,
              stats: {
                ...item.stats,
                hp: stats?.hp ?? 0,
                mp: stats?.mp ?? 0,
                atk: stats?.atk ?? 0,
                def: stats?.def ?? 0
              }
            }
          : item
      );
      this.inventory = { ...result.items };
      this.selectedMaterials = {};
      this.upgradeMessage = '強化しました。';
    } catch (error) {
      if (startedSceneVersion !== this.sceneVersion || !this.sys.isActive()) return;
      this.upgradeResultUnknown = true;
      this.upgradeMessage =
        error instanceof TypeError || (error instanceof Error && error.name === 'AbortError')
          ? '通信結果を確認できません。再読み込みしてください。'
          : error instanceof Error ? error.message : '強化できませんでした。';

      // 保存結果が不明な場合もあるため、花と素材の最新情報を読み直す
      await this.reloadAfterUpgradeError();
    } finally {
      // 通信終了後にタイマーを解除し、操作と画面表示を元に戻す
      window.clearTimeout(timer);
      if (startedSceneVersion === this.sceneVersion && this.sys.isActive()) {
        this.selectedMaterials = {};
        this.chooseTarget(this.targetLevel, false);
        this.upgrading = false;
        this.input.enabled = true;
        this.render();
      }
    }
  }

  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー
  // 強化演出
  // ーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーーー

  // 経験値から現在のレベルを計算し、ゲージを更新
  private updateExperienceGauge(exp: number): number {
    const thresholds = this.activeTab === 'skill' ? skillThresholds : experienceThresholds;
    const maximum = thresholds.length;
    let level = 1;
    while (level < maximum && exp >= thresholds[level]) level++;
    // 現在のレベルから次のレベルまでの経験値を計算
    const start = thresholds[level - 1];
    const end = thresholds[level] ?? start;
    // もし最大レベルならゲージを満タンにする
    const ratio = level === maximum ? 1 : Phaser.Math.Clamp((exp - start) / (end - start), 0, 1);
    this.expGaugeFill?.setSize(728 * ratio, 3);
    return level;
  }

  // 強化成功時のアニメーションを再生
  private playUpgradeEffect(
    before: TrainingFlower,
    afterLevel: number,
    afterExp: number
  ): Promise<void> {
    const isSkillUpgrade = this.activeTab === 'skill';
    const beforeLevel = isSkillUpgrade ? before.skillLevel : before.level;
    // 端末の設定に合わせて演出時間を変更
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reducedMotion ? 300 : 1100;
    this.upgradeButtonLabel?.setText('強化中…');
    this.upgradeStatusText?.setText(
      afterLevel > beforeLevel
        ? isSkillUpgrade
          ? 'スキルレベルが上がりました！'
          : '花のレベルが上がりました！'
        : '経験値を獲得しました。'
    );
    // 花の周りに光が広がる演出
    const glow = this.add.graphics().setPosition(236, 301);
    for (let radius = 136; radius > 0; radius -= 8)
      glow.fillStyle(0xffda7c, 0.025).fillCircle(0, 0, radius);
    glow.lineStyle(2, 0xffdf9b, 0.8).strokeCircle(0, 0, 97);
    this.effects.add(glow);
    this.tweens.add({
      targets: glow,
      alpha: 0,
      scaleX: 1.35,
      scaleY: 1.35,
      duration,
      ease: 'Sine.easeOut'
    });
    // 花の周りに粒子を飛ばす
    if (!reducedMotion) {
      for (let index = 0; index < 24; index++) {
        const angle = (Math.PI * 2 * index) / 24;
        const star = this.add.star(236 + Math.cos(angle) * 35, 301 + Math.sin(angle) * 45, 4, 1.5, 4, 0xffe5a3);
        this.effects.add(star);
        this.tweens.add({
          targets: star,
          x: 236 + Math.cos(angle) * 145,
          y: 281 + Math.sin(angle) * 135,
          alpha: 0,
          angle: 90,
          duration: duration * 0.9,
          ease: 'Cubic.easeOut'
        });
      }
    }
    // 強化結果の文字をアニメーションで表示
    const title = this.add
      .text(236, 237, afterLevel > beforeLevel ? (isSkillUpgrade ? 'SKILL UP!' : 'LEVEL UP!') : 'EXP UP!',
        {
          fontFamily: 'Georgia, serif',
          fontSize: 30,
          fontStyle: 'bold',
          color: '#fff1b8',
          stroke: '#75502a',
          strokeThickness: 3,
          resolution: 2
        }
      )
      .setOrigin(0.5)
      .setAlpha(0);
    this.effects.add(title);
    this.tweens.add({
      targets: title,
      alpha: 1,
      y: 221,
      duration: duration * 0.25,
      yoyo: true,
      hold: duration * 0.35
    });

    // 経験値ゲージを徐々に増やし、レベルアップ時に効果音を再生
    const counter = { exp: Number(isSkillUpgrade ? before.skillExp : before.exp) };
    let levelSoundPlayed = false;
    if (afterExp > counter.exp) playSe(this, 'training-scroll-preview', 0.25);
    // 演出が終わるまで待機し、画面を閉じた場合も待機を終了できるようにする
    return new Promise(resolve => {
      this.finishEffect = resolve;
      this.tweens.add({
        targets: counter,
        exp: afterExp,
        duration,
        ease: 'Sine.easeInOut',
        onUpdate: () => {
          const exp = Math.floor(counter.exp);
          const level = this.updateExperienceGauge(exp);
          this.expText?.setText(`累計EXP  ${exp.toLocaleString('ja-JP')}`);
          // レベルアップ音が重複しないようにする
          if (!levelSoundPlayed && level > beforeLevel && afterLevel > beforeLevel) {
            levelSoundPlayed = true;
            this.sound.stopByKey('training-scroll-preview');
            playSe(this, 'training-level-preview', 0.4);
          }
          if (!isSkillUpgrade) this.flowerLevelText?.setText(`Lv.${Math.max(before.level, level)}`);
        },
        onComplete: () => {
          this.sound.stopByKey('training-scroll-preview');
          // 演出終了後にエフェクトを削除
          this.effects.removeAll(true);
          this.finishEffect = undefined;
          resolve();
        }
      });
    });
  }
}
