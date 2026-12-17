import { preloadAudio } from '../audio/BgmManager';
import { keyboardAction } from '../utils/ui/keyboard-action';
import { enableSceneUiLayout, registerButton } from '../utils/ui/layout';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import { transitionWithLoading, openSceneWithLoading } from '../utils/ui/scene-loading';
import storyData from '../scenario_data/story_data.json';
import { getContractPool } from './stage/flowerContracts';
import Phaser from 'phaser';

import testData from './test_data';
import { loadFormation } from '../form/formationStorage';
import { requestOwnedFlowers } from '../flower/OwnedFlowersApi';
import { AREA_STAGE_LAYOUTS, type StagePosition } from './stageSelectData';
import { STAGE_PROGRESSION, getCachedStageProgress, loadStageProgress, type StageProgress } from './stage/StageProgress';
/* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
 * 処理内容 : ステージ選択・詳細・移動を定義する
 * ================================== */
const battleData = import.meta.glob('../../php/stage/stage*.json', { eager: true, import: 'default' }) as Record<string, { enemies: { id: number; level: number }[] }>;
const formationPortraits = import.meta.glob('../assets/images/pixel_flowers/*.png', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;
const formationPortraitKey = (id: number): string => 'stage-select-flower-' + id;
type StageData = typeof testData.stages[number];
import { specialText } from '../functions';
import { createBackground } from '../background';
import backgroundImg from '../assets/ui/stageslect_back.png';
import stageIcons from '../assets/ui/stageslect_icon.png';
import confirmPanel from '../assets/ui/training_panel.png';
import confirmButton from '../assets/ui/training_button_wood.png';
import primaryButton from '../assets/ui/training_tab_wood_selected.png';
import arrowButton from '../assets/ui/training_button_wood_square.png';
import confirmCard from '../assets/ui/formation_flower_card.png';

import {
  loadCharacterAnimation,
  createCharacterAnimation,
  createCharacterSprite,
  playPlayerMovement
} from '../animation/animation';
import { characterAnimations } from '../animation/animationData';
import { getMenuButtonDimensions } from '../display/MenuButtonLayout';
import { getTextStyle, getBodyTextStyle, createImageButton, applySmoothDisplay, smoothText } from '../utils/ui';

//debug機能
import { SCENE_KEYS } from './sceneKeys';

//--------------------------------------------------------------

interface SelectStageSceneData {
  areaId?: number;
  areaName?: string;
  clearReward?: number;
  page?: number;
}

const STAGES_PER_PAGE = 6;

const getSavedPageKey = (areaId: number): string => `stageSelectPage:${areaId}`;
const getSavedStageIndexKey = (areaId: number, page: number): string => `stageSelectStage:${areaId}:${page}`;

export class SelectStageScene extends Phaser.Scene {
  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : 状態・能力値・操作対象を保持する
   * ================================== */
  private readonly stageRouteOffsetY = 40;
  private stagePositions: StagePosition[] = [];
  private stages: StageData[] = [];
  private stageProgress: StageProgress = { completedStageIds: [], completedStorySceneIds: [], coins: 0, heroExperience: 0 };
  private stageButtons: Array<{
    index: number;
    button: Phaser.GameObjects.Image;
    lockLabel: Phaser.GameObjects.Text;
  }> = [];
  // プレイヤー
  private player!: Phaser.GameObjects.Sprite;
  private currentChapter = 1;
  private currentStageIndex = 0;
  private isMoving = false;
  private routeTween?: Phaser.Tweens.Tween;
  private routeTarget?: number;
  private nextRouteIndex?: number;
  private routeFromIndex?: number;
  private isStageInfoOpen = false;
  private currentPage = 0;
  private pageCount = 1;

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 初期状態と画面キーを設定する
   * ================================== */
  constructor() {
    super(SCENE_KEYS.SELECT_STAGE);
  }

  // ========================================
  // preload
  // ========================================
  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : 使用する画像・音声を読み込む
   * ================================== */
  preload(): void {
    preloadAudio(this);
    for (const { flower } of getContractPool('1-1')) {
      if (!this.textures.exists(flower.key)) this.load.image(flower.key, flower.url);
    }
    for (const flower of testData.characters) {
      const url = formationPortraits['../assets/images/pixel_flowers/' + flower.code + '.png'];
      const key = formationPortraitKey(flower.id);
      if (url && !this.textures.exists(key)) this.load.image(key, url);
    }
    this.load.image('stage-confirm-panel', confirmPanel);
    this.load.image('stage-confirm-button', confirmButton);
    this.load.image('stage-confirm-primary', primaryButton);
    this.load.image('stage-page-arrow', arrowButton);
    this.load.image('stage-confirm-card', confirmCard);
    // 背景
    this.load.image('background', backgroundImg);
    // アイコン
    this.load.image('stage-icons', stageIcons);

    // Playerのアニメーションデータ
    const playerData = characterAnimations.player;

    // 画像読み込み
    loadCharacterAnimation(this, 'select-player-run', playerData.run);
    loadCharacterAnimation(this, 'select-player-idle', playerData.idle);
  }

  // ========================================
  // create
  // ========================================
  create(data: SelectStageSceneData = {}): void {
    enableSceneUiLayout(this);
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 選択エリアと保存済みの位置からステージ一覧を準備する
     * ================================== */
    this.currentChapter = AREA_STAGE_LAYOUTS[data.areaId ?? 1] ? (data.areaId ?? 1) : 1;
    this.stagePositions = AREA_STAGE_LAYOUTS[this.currentChapter];
    this.stageProgress = getCachedStageProgress();
    this.stageButtons = [];
    this.pageCount = Math.ceil(this.stagePositions.length / STAGES_PER_PAGE);
    const savedPage = this.registry.get(getSavedPageKey(this.currentChapter)) as number | undefined;
    const initialPage = data.page ?? savedPage ?? 0;
    const lastUnlockedIndex = this.getLastUnlockedStageIndex();
    const lastUnlockedPage = Math.floor(lastUnlockedIndex / STAGES_PER_PAGE);
    this.currentPage = Phaser.Math.Clamp(initialPage, 0, Math.min(this.pageCount - 1, lastUnlockedPage));
    const pageStart = this.currentPage * STAGES_PER_PAGE;
    const pageEnd = Math.min(pageStart + STAGES_PER_PAGE, this.stagePositions.length);
    const savedStageIndex = this.registry.get(getSavedStageIndexKey(this.currentChapter, this.currentPage)) as number | undefined;
    const initialStageIndex = savedStageIndex ?? pageStart;
    this.currentStageIndex = initialStageIndex >= pageStart && initialStageIndex < pageEnd && this.isStageUnlocked(initialStageIndex)
      ? initialStageIndex
      : Math.min(pageStart, this.getLastUnlockedStageIndex());
    this.saveStageSelectProgress();
    let storyCount = 0;
    let battleCount = 0;
    this.stages = this.stagePositions.map(position => {
      const prototype = testData.stages.find(stage => stage.id === position.id);
      if (!prototype) throw new Error('Missing prototype stage: ' + position.id);
      const name = position.type === 'story'
        ? `${this.currentChapter}-${++storyCount}-a`
        : `${this.currentChapter}-${++battleCount}`;
      return { ...prototype, name };
    });
    this.isMoving = false;
    this.routeTween = undefined;
    this.routeTarget = undefined;
    this.nextRouteIndex = undefined;
    this.routeFromIndex = undefined;
    this.isStageInfoOpen = false;
    this.prepareStageTextures();
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : クリア報酬の通知を一時表示する
     * ================================== */
    if (data.clearReward !== undefined) {
      const message = data.clearReward > 0 ? 'クリア報酬  +' + data.clearReward + ' コイン' : 'ステージクリア';
      const notice = this.add.text(this.scale.width / 2, 100, message, getTextStyle(20, {
        color: '#fff1d7', backgroundColor: '#172a39',
      })).setOrigin(0.5).setDepth(4000).setScrollFactor(0);
      this.time.delayedCall(3200, () => notice.destroy());
    }



    // ----------------------------------------
    // 背景
    // ----------------------------------------
    createBackground(this, 'background');

    // ----------------------------------------
    // タイトル
    // ----------------------------------------

    // ----------------------------------------
    // 戻るボタン
    // ----------------------------------------
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 戻る操作と画面内のステージ配置・道を用意する
     * ================================== */
    const backDimensions = getMenuButtonDimensions(176, 44);
    const back = this.add.container(123, 48)
      .setDepth(10).setScrollFactor(0);
    const backParts = createImageButton(this, {
      parent: back, x: 0, y: 0, width: backDimensions.width, height: backDimensions.height,
      imageWidth: backDimensions.width + 8, imageHeight: backDimensions.height + 6,
      texture: 'stage-confirm-button', frame: 'wood', label: '‹ もどる',
      layoutId: `${this.sys.settings.key}.back`, hitTarget: 'parent',
      textStyle: getBodyTextStyle(22 * backDimensions.fontScale, {
        color: '#fff3d5', shadow: { offsetX: 0, offsetY: 1, color: '#000000', blur: 2, fill: true },
      }),
      hoverTint: 0xffe4b5,
      onClick: () => transitionWithLoading(this, SCENE_KEYS.AREA_SELECT),
    });
    smoothText(backParts.label);


    // ----------------------------------------
    // ステージ作成
    // ----------------------------------------
    for (let index = pageStart; index < pageEnd; index++) {
      const position = this.stagePositions[index];
      const stage = this.stages[index];
      const nextPosition = this.stagePositions[index + 1];

      if (!position || !stage) continue;

      if (index + 1 < pageEnd && nextPosition) {
        this.createLine(nextPosition.x, nextPosition.y, position.x, position.y);
      }

      this.createActionCircle(position.x, position.y, 110, index);
    }
    this.refreshStageAvailability();

    // ----------------------------------------
    // Playerアニメーション作成
    // ----------------------------------------
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 主人公の移動アニメーションとステージ移動の準備を行う
     * ================================== */
    const playerData = characterAnimations.player;

    // Run
    createCharacterAnimation(this, 'select-player-run', 'select-player-run', playerData.run.frameCount, playerData.run.frameRate);
    // Idle
    createCharacterAnimation(this, 'select-player-idle', 'select-player-idle', Math.min(playerData.idle.frameCount, this.textures.get('select-player-idle').frameTotal - 1), playerData.idle.frameRate);

    // ----------------------------------------
    // Player作成
    // ----------------------------------------
    this.player = createCharacterSprite(
      this,
      this.stagePositions[this.currentStageIndex].x,
      this.stagePositions[this.currentStageIndex].y + this.stageRouteOffsetY - 50,
      'select-player-idle',
      'select-player-idle'
    );
    this.player.setScale(1.5).setDepth(2);
    this.createPageControls();

    void loadStageProgress().then(progress => {
      if (!this.scene.isActive(SCENE_KEYS.SELECT_STAGE)) return;
      this.stageProgress = progress;
      const unlockedIndex = this.getLastUnlockedStageIndex();
      const unlockedPage = Math.floor(unlockedIndex / STAGES_PER_PAGE);
      if (this.currentPage > unlockedPage) {
        this.scene.restart({ areaId: this.currentChapter, page: unlockedPage });
        return;
      }
      if (!this.isStageUnlocked(this.currentStageIndex)) {
        this.currentStageIndex = unlockedIndex;
        const position = this.stagePositions[unlockedIndex];
        this.player.setPosition(position.x, position.y + this.stageRouteOffsetY - 50);
        this.saveStageSelectProgress();
      }
      this.refreshStageAvailability();
    });
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : ステージ選択位置を保存する
   * ================================== */
  private saveStageSelectProgress(): void {
    this.registry.set(getSavedPageKey(this.currentChapter), this.currentPage);
    this.registry.set(getSavedStageIndexKey(this.currentChapter, this.currentPage), this.currentStageIndex);
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : ページ切り替え操作を作る
   * ================================== */
  private createPageControls(): void {
    if (this.pageCount < 2) return;

    const width = this.scale.width;
    const height = this.scale.height;
    const createArrow = (x: number, direction: -1 | 1, enabled: boolean): void => {
      const arrow = this.add.image(x, height / 2, 'stage-page-arrow', 'wood')
        .setDisplaySize(68, 68)
        .setAlpha(enabled ? 1 : 0.45)
        .setDepth(10)
        .setScrollFactor(0);
      const label = this.add.text(x, height / 2 - 2, direction < 0 ? '‹' : '›', getTextStyle(44, {
        color: '#fff8df',
        fontStyle: 'bold',
        padding: { left: 0, right: 0, top: 0, bottom: 0 },
      })).setOrigin(0.5).setAlpha(enabled ? 1 : 0.45).setDepth(11).setScrollFactor(0);
      smoothText(label);

      if (!enabled) return;
      arrow.setInteractive({ useHandCursor: true });
      keyboardAction(this, arrow, direction < 0 ? '前のページ' : '次のページ', () => this.scene.restart({ areaId: this.currentChapter, page: this.currentPage + direction }), () => !this.isMoving && !this.isStageInfoOpen);
      arrow.on('pointerover', () => arrow.setTint(0xffe4b5));
      arrow.on('pointerout', () => arrow.clearTint());
      arrow.on('pointerup', () => {
        if (this.isMoving || this.isStageInfoOpen) return;
        this.scene.restart({ areaId: this.currentChapter, page: this.currentPage + direction });
      });
    };

    createArrow(58, -1, this.currentPage > 0);
    createArrow(width - 58, 1, this.currentPage < this.pageCount - 1);
    this.add.text(width / 2, height - 24, `${this.currentPage + 1} / ${this.pageCount}`, getTextStyle(17, {
      color: '#fff8df',
      backgroundColor: '#49301c',
      padding: { left: 12, right: 12, top: 4, bottom: 4 },
    })).setOrigin(0.5).setDepth(10).setScrollFactor(0);
  }

  // ========================================
  // 戻るボタン
  // ========================================
  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 表示に使う画像・アニメーションを用意する
   * ================================== */
  private prepareStageTextures(): void {
    const texture = this.textures.get('stage-icons');
    const frames: Record<string, [number, number, number, number]> = {
      battle: [528, 318, 480, 255], story: [1020, 318, 480, 255], route: [75, 897, 1390, 55]
    };
    Object.entries(frames).forEach(([name, [x, y, width, height]]) => {
      if (!texture.has(name)) texture.add(name, 0, x, y, width, height);
    });
    // 透明な余白を除いた部分を使い、表示サイズと押せる範囲をそろえる。
    const buttonFrames: Array<[string, number, number, number, number]> = [
      ['stage-confirm-button', 25, 122, 2122, 459],
      ['stage-confirm-primary', 9, 102, 2154, 492],
      ['stage-page-arrow', 74, 81, 1106, 1098],
    ];
    for (const [key, x, y, width, height] of buttonFrames) {
      const buttonTexture = this.textures.get(key);
      if (!buttonTexture.has('wood')) buttonTexture.add('wood', 0, x, y, width, height);
    }
    applySmoothDisplay(this, ['stage-icons', 'background', ...buttonFrames.map(([key]) => key)]);
  }

  private isStageCompleted(index: number): boolean {
    const position = this.stagePositions[index];
    if (!position) return false;
    return position.type === 'battle'
      ? this.stageProgress.completedStageIds.includes(position.id)
      : this.stageProgress.completedStorySceneIds.includes(`${this.currentChapter}:${position.id}`);
  }

  private getLastUnlockedStageIndex(): number {
    let index = 0;
    while (index < this.stagePositions.length - 1 && this.isStageCompleted(index)) index++;
    return index;
  }

  private isStageUnlocked(index: number): boolean {
    return index >= 0 && index <= this.getLastUnlockedStageIndex();
  }

  private refreshStageAvailability(): void {
    this.stageButtons.forEach(({ index, button, lockLabel }) => {
      const unlocked = this.isStageUnlocked(index);
      button.setAlpha(unlocked ? 1 : 0.4);
      if (unlocked) {
        button.clearTint().setInteractive({ useHandCursor: true });
      } else {
        button.setTint(0x555555).disableInteractive();
      }
      lockLabel.setVisible(!unlocked);
    });
  }

  // ========================================
  // ステージ情報 (文字＆ポップアップ拡大版)
  // ========================================
  private createFormationPreview(scene: Phaser.Scene, x: number, y: number, width: number): Phaser.GameObjects.Container {
    const preview = scene.add.container(x, y).setName('stage-formation-preview');
    preview.add(scene.add.rectangle(0, 0, width, 108, 0x72512d, .08)
      .setOrigin(0).setStrokeStyle(1, 0xb59a63, .5));
    preview.add(scene.add.text(12, 9, '出撃編成', getTextStyle(17, {
      color: '#51391f', fontStyle: 'bold', padding: {},
    })));

    const status = scene.add.text(12, 48, '所持花を確認中…', getTextStyle(16, {
      color: '#51391f', padding: {},
    }));
    preview.add(status);

    const renderSlots = (owned: ReadonlySet<number>): void => {
      const slots = loadFormation(owned);
      const gap = 8;
      const slotWidth = (width - 24 - gap * (slots.length - 1)) / slots.length;
      slots.forEach((id, index) => {
        const left = 12 + index * (slotWidth + gap);
        const flower = testData.characters.find(character => character.id === id);
        preview.add(scene.add.image(left, 34, 'stage-confirm-card')
          .setOrigin(0).setDisplaySize(slotWidth, 62).setAlpha(flower ? 1 : .6));
        preview.add(scene.add.text(left + 6, 39, String(index + 1), getTextStyle(12, {
          color: '#7b674b', padding: {},
        })));

        const key = id === null ? null : formationPortraitKey(id);
        const hasPortrait = key !== null && scene.textures.exists(key);
        if (hasPortrait) {
          const portrait = scene.add.image(left + 36, 65, key);
          portrait.texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
          portrait.setScale(38 / Math.max(portrait.width, portrait.height));
          preview.add(portrait);
        }

        const name = scene.add.text(left + (hasPortrait ? 61 : 25), 65, flower?.name ?? '空き', getTextStyle(16, {
          color: flower ? '#493620' : '#89765a', padding: {},
        })).setOrigin(0, .5);
        const availableWidth = slotWidth - (hasPortrait ? 68 : 32);
        if (name.width > availableWidth) name.setScale(availableWidth / name.width);
        preview.add(name);
      });
    };

    const request = new AbortController();
    const abort = () => request.abort();
    preview.once(Phaser.GameObjects.Events.DESTROY, abort);
    void (async () => {
      try {
        const result = await requestOwnedFlowers(request.signal);
        if (!preview.scene) return;
        status.destroy();
        renderSlots(new Set<number>(result.flowerIds));
      } catch {
        if (status.scene) status.setText('所持花を確認できませんでした。開き直してください。');
      } finally {
        preview.off(Phaser.GameObjects.Events.DESTROY, abort);
      }
    })();
    return preview;
  }

  // 契約候補の見出しを固定し、花の一覧だけを枠の中でスクロールする。
  private createContractList(
    x: number, y: number, width: number, height: number,
    pool: ReturnType<typeof getContractPool>, canScroll: () => boolean
  ): Phaser.GameObjects.Container {
    const list = this.add.container(x, y).setName('stage-contract-list');
    if (pool.length === 0) return list;

    list.add(this.add.rectangle(0, 0, width, height, 0x72512d, .07)
      .setOrigin(0).setStrokeStyle(1, 0xb59a63, .5));
    list.add(this.add.text(12, 10, '契約可能な花', getTextStyle(20, {
      color: '#674725', fontStyle: 'bold',
    })));
    list.add(this.add.text(width - 12, 16, '1体抽選・出現率順', getTextStyle(13, {
      color: '#7b674b',
    })).setOrigin(1, 0));

    const viewportHeight = height - 57;
    const contentHeight = Math.ceil(pool.length / 2) * 45 - 5;
    const maxScroll = Math.max(0, contentHeight - viewportHeight);
    const viewportWidth = width - 24 - (maxScroll > 0 ? 14 : 0);
    const tileWidth = (viewportWidth - 12) / 2;
    const body = this.add.container(12, 45).setName('stage-contract-body');
    list.add(body);
    pool.forEach(({ flower, chance }, index) => {
      const tileX = (index % 2) * (tileWidth + 12);
      const tileY = Math.floor(index / 2) * 45;
      body.add(this.add.rectangle(tileX, tileY, tileWidth, 40, 0xfff6dc, .65)
        .setOrigin(0).setStrokeStyle(1, 0xb59a63, .4));
      const icon = this.add.image(tileX + 22, tileY + 20, flower.key);
      icon.setScale(32 / Math.max(icon.width, icon.height));
      body.add(icon);
      body.add(this.add.text(tileX + 43, tileY + 20, flower.name, getTextStyle(14, {
        color: '#493620',
      })).setOrigin(0, .5));
      body.add(this.add.text(tileX + tileWidth - 9, tileY + 20, chance.toFixed(1) + '%', getTextStyle(14, {
        color: '#674725', fontStyle: 'bold',
      })).setOrigin(1, .5));
    });

    // 切り抜き範囲もポップアップの拡大・縮小に合わせて更新する。
    const clip = this.make.graphics({}, false);
    const mask = clip.createGeometryMask();
    body.setMask(mask);
    const updateClip = (): void => {
      const matrix = list.getWorldTransformMatrix();
      const topLeft = matrix.transformPoint(12, 45);
      const bottomRight = matrix.transformPoint(12 + viewportWidth, 45 + viewportHeight);
      clip.clear().fillStyle(0xffffff).fillRect(topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y);
    };
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, updateClip);

    // はみ出す場合だけスクロールバーと入力を用意する。
    let thumb: Phaser.GameObjects.Rectangle | undefined;
    const thumbHeight = Math.max(24, viewportHeight * viewportHeight / contentHeight);
    let scroll = 0;
    const setScroll = (value: number): void => {
      scroll = Phaser.Math.Clamp(value, 0, maxScroll);
      body.setY(45 - scroll);
      thumb?.setY(45 + (viewportHeight - thumbHeight) * scroll / maxScroll);
    };
    const localPoint = (pointer: Phaser.Input.Pointer): Phaser.Math.Vector2 => {
      const world = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
      return list.getWorldTransformMatrix().applyInverse(world.x, world.y, new Phaser.Math.Vector2());
    };
    const contains = (point: Phaser.Math.Vector2): boolean =>
      point.x >= 12 && point.x <= width - 3 && point.y >= 45 && point.y <= 45 + viewportHeight;
    let gesture: { pointerId: number; y: number; scroll: number; scrollbar: boolean } | undefined;
    const down = (pointer: Phaser.Input.Pointer): void => {
      if (!canScroll() || gesture) return;
      const point = localPoint(pointer);
      if (!contains(point)) return;
      const scrollbar = point.x >= 12 + viewportWidth;
      if (scrollbar && thumb && (point.y < thumb.y || point.y > thumb.y + thumbHeight)) {
        setScroll((point.y - 45 - thumbHeight / 2) * maxScroll / (viewportHeight - thumbHeight));
      }
      gesture = { pointerId: pointer.id, y: point.y, scroll, scrollbar };
      list.setData('dragging', true);
    };
    const move = (pointer: Phaser.Input.Pointer): void => {
      if (!gesture || gesture.pointerId !== pointer.id || !canScroll()) return;
      const distance = localPoint(pointer).y - gesture.y;
      setScroll(gesture.scroll + (gesture.scrollbar ? distance * maxScroll / (viewportHeight - thumbHeight) : -distance));
    };
    const release = (pointer?: Phaser.Input.Pointer): void => {
      if (pointer?.id !== undefined && gesture && pointer.id !== gesture.pointerId) return;
      gesture = undefined;
      list.setData('dragging', false);
    };
    const wheel = (pointer: Phaser.Input.Pointer, _objects: Phaser.GameObjects.GameObject[], _dx: number, dy: number): void => {
      if (canScroll() && !gesture && contains(localPoint(pointer))) setScroll(scroll + dy * .6);
    };
    if (maxScroll > 0) {
      list.add(this.add.rectangle(width - 9, 45, 5, viewportHeight, 0xb59a63, .25).setOrigin(.5, 0));
      thumb = this.add.rectangle(width - 9, 45, 5, thumbHeight, 0x9b7335).setOrigin(.5, 0);
      list.add(thumb);
      const hit = this.add.zone(12, 45, width - 15, viewportHeight).setOrigin(0).setInteractive();
      list.add(hit);
      hit.on('pointerdown', down);
      this.input.on('pointermove', move).on('pointerup', release).on('pointerupoutside', release)
        .on('gameout', release).on('wheel', wheel);
      this.events.on(Phaser.Scenes.Events.SLEEP, release);
    }

    // 閉じる・出撃・画面終了のどの場合も、入力とマスクを片付ける。
    let disposed = false;
    const cleanup = (): void => {
      if (disposed) return;
      disposed = true;
      this.input.off('pointermove', move).off('pointerup', release).off('pointerupoutside', release)
        .off('gameout', release).off('wheel', wheel);
      this.events.off(Phaser.Scenes.Events.PRE_RENDER, updateClip);
      this.events.off(Phaser.Scenes.Events.SLEEP, release);
      this.events.off(Phaser.Scenes.Events.SHUTDOWN, cleanup);
      body.clearMask();
      mask.destroy();
      clip.destroy();
    };
    list.once(Phaser.GameObjects.Events.DESTROY, cleanup);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    return list;
  }

  private openStageInfo(
    scene: Phaser.Scene,
    stageLabel: string | StageData
  ): void {
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 詳細画面の重複表示を防ぎ、背後を暗くする
     * ================================== */
    if (this.isStageInfoOpen) return;

    const width = this.scale.width;
    const height = this.scale.height;

    const darkBackground = scene.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0)
      .setDepth(2999)
      .setInteractive();

    scene.tweens.add({
      targets: darkBackground,
      fillAlpha: 0.55,
      duration: 100 
    });

    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 指定ステージを検索し、詳細表示のコンテナを作る
     * ================================== */
    const container = scene.add.container(width / 2, height / 2).setDepth(3000);

    const stage = typeof stageLabel === 'string'
      ? this.stages.find(stage => stage.name === stageLabel)
      : stageLabel;
      
    if (!stage) {
      console.error(`ステージが見つかりません: ${stageLabel}`);
      darkBackground.destroy();
      return;
    }
    const stageIndex = this.stages.indexOf(stage);
    if (stageIndex < 0 || !this.isStageUnlocked(stageIndex)) {
      darkBackground.destroy();
      return;
    }

    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 戦闘・会話データと契約候補を取得し、詳細枠の大きさを決める
     * ================================== */
    this.isStageInfoOpen = true;

    const isBattleStage = this.stagePositions[stageIndex]?.type === 'battle';
    const story = !isBattleStage ? storyData.find(chapter => chapter.chapter === this.currentChapter)?.stages.find(entry => entry.stage === stage.id) : undefined;
    const battle = this.currentChapter === 1 && isBattleStage ? battleData['../../php/stage/stage' + stage.id + '.json'] : undefined;
    const pool = isBattleStage
      ? getContractPool(stage.name).sort((a, b) => b.chance - a.chance || a.flower.id - b.flower.id)
      : [];
    const hasContracts = pool.length > 0;
    const popupW = Math.min(width * 0.9, hasContracts ? 880 : 640);
    const popupH = Math.min(height * 0.9, isBattleStage ? (hasContracts ? 600 : 520) : 210);

    // Absorb clicks inside the panel before they reach the backdrop.
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 詳細枠の操作領域・影・背景を描く
     * ================================== */
    const dialogHitArea = scene.add.zone(0, 0, popupW, popupH).setInteractive();
    const dialogGfx = scene.add.graphics();
    
    const left = -popupW / 2;
    const top = -popupH / 2;
    // 下部の編成・出撃ボタンは固定し、その上の情報をまとめて下げる。
    const contentOffsetY = 12;
    dialogGfx.fillStyle(0x20170e, .4);
    dialogGfx.fillRect(left + 5, top + 7, popupW, popupH);
    const paper = scene.add.image(0, 0, 'stage-confirm-panel').setDisplaySize(popupW, popupH);

    const titleText = scene.add.text(0, top + 48 + contentOffsetY, isBattleStage ? '出撃準備  ―  ' + stage.name : story?.title ?? 'ストーリー', {
      ...getTextStyle(28),
      color: '#51391f',
      fontStyle: 'bold',
      padding: { top: 0, bottom: 0, left: 0, right: 0 }
    }).setOrigin(0.5);

    // ✕ボタン大きく (22 → 26)
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 詳細画面を閉じるボタンとマウス反応を作る
     * ================================== */
    const closePlate = scene.add.circle(popupW / 2 - 32, -popupH / 2 + 32, 17, 0x4b321d).setStrokeStyle(2, 0xc6a35d);
    const closeButton = scene.add.text(popupW / 2 - 32, -popupH / 2 + 32, '✕', {
      ...getTextStyle(26),
      color: '#fff1cd',
      fontStyle: 'bold',
      padding: { top: 0, bottom: 0, left: 0, right: 0 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    registerButton(scene, 'SelectStageScene.close', [closeButton]);

    closeButton.on('pointerover', () => closeButton.setColor('#ffd27b'));
    closeButton.on('pointerout', () => closeButton.setColor('#fff1cd'));

    // カードの高さ拡大 (160 → 210)
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 敵情報カードと敵・ボスの一覧文を作る
     * ================================== */
    const enemyCardGfx = scene.add.graphics();
    const cardW = hasContracts ? 264 : popupW - 60;
    const cardX = -popupW / 2 + 30;
    const cardH = hasContracts ? 285 : 210;
    const cardY = top + 73 + cardH / 2 + contentOffsetY;

    enemyCardGfx.fillStyle(0x72512d, .07);
    enemyCardGfx.fillRect(cardX, cardY - cardH / 2, cardW, cardH);
    enemyCardGfx.lineStyle(1, 0xb59a63, .5);
    enemyCardGfx.strokeRect(cardX, cardY - cardH / 2, cardW, cardH);

    const enemyLines = stage.enemies.map(e => `・ 敵ID: ${e.id} 数量: ${e.num}体 Lv.${e.level}`).join('\n');
    const bossLine = `・ [BOSS] 敵ID: ${stage.boss.id} 数量: ${stage.boss.num}体 Lv.${stage.boss.level}`;

    const stageRule = STAGE_PROGRESSION.find(rule => rule.id === stage.id);
    const enemyNames: Record<number, string> = { 1: 'シーカー', 2: 'コケモリ', 3: 'ツキノコ' };
    const enemySummary = battle
      ? battle.enemies.map(enemy => '・ ' + (enemyNames[enemy.id] ?? '影') + ' Lv.' + enemy.level).join('\n')
      : [enemyLines, bossLine].filter(Boolean).join('\n');

    // サブタイトル大きく (18 → 22)
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 敵情報と契約候補の画像・名前・出現率を表示する
     * ================================== */
    const enemyTitle = scene.add.text(cardX + 20, cardY - cardH / 2 + 20, stageRule ? '推奨Lv.' + stageRule.recommendedLevel + '\n初回 ' + stageRule.reward + ' / 周回 ' + stageRule.repeatReward + ' G' : '出現する敵', {
      ...getTextStyle(16),
      color: '#51391f',
      fontStyle: 'bold',
      padding: { top: 0, bottom: 0, left: 0, right: 0 }
    });

    let closing = false;
    const contractList = this.createContractList(
      cardX + cardW + 16, cardY - cardH / 2, popupW - cardW - 76, cardH, pool,
      () => !closing && scene.sys.isActive() && scene.input.enabled
    );
    const enemyDetails = scene.add.text(cardX + 20, cardY - cardH / 2 + (stageRule ? 80 : 60), enemySummary, {
      ...getTextStyle(pool.length ? 14 : 20),
      color: '#655039',
      padding: { top: 0, bottom: 0, left: 0, right: 0 }
    });
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 注意書きを表示し、詳細画面を閉じる演出を用意する
     * ================================== */
    enemyDetails.setLineSpacing(12);

    const formationPreview = isBattleStage
      ? this.createFormationPreview(scene, cardX, cardY + cardH / 2 + 12, popupW - 60)
      : null;

    const closePopup = (onComplete?: () => void) => {
      if (closing) return;
      closing = true;
      scene.tweens.add({
        targets: darkBackground,
        alpha: 0,
        duration: 100 
      });
      scene.tweens.add({
        targets: container,
        scale: 0.9,
        alpha: 0,
        duration: 100, 
        ease: 'Power2',
        onComplete: () => {
          darkBackground.destroy();
          container.destroy();
          this.isStageInfoOpen = false;
          if (onComplete) onComplete();
        }
      });
    };

    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : クリック・キー操作と終了時の後片付けを設定する
     * ================================== */
    const createDialogButton = (
      x: number, y: number, btnW: number, btnH: number, text: string,
      bgColor: number, hoverColor: number, onClick: () => void, primary = false
    ) => {
      const btnContainer = scene.add.container(x, y);
      const bg = scene.add.image(0, 0, primary ? 'stage-confirm-primary' : 'stage-confirm-button', 'wood')
        .setDisplaySize(btnW, btnH);
      const drawBtn = (c: number) => bg.setTint(c);
      drawBtn(bgColor);

      // ボタンの文字も大きく (20 → 22)
      const label = scene.add.text(0, 0, text, {
        ...getTextStyle(22),
        color: '#ffffff',
        fontStyle: 'bold',
        padding: { top: 0, bottom: 0, left: 0, right: 0 }
      }).setOrigin(0.5);

      smoothText(label);
      btnContainer.add([bg, label]);
      btnContainer.setSize(btnW, btnH);
      btnContainer.setInteractive({ useHandCursor: true });

      btnContainer.on('pointerover', () => {
        drawBtn(hoverColor);
        scene.tweens.add({ targets: btnContainer, scale: 1.02, duration: 50 }); 
      });
      btnContainer.on('pointerout', () => {
        drawBtn(bgColor);
        scene.tweens.add({ targets: btnContainer, scale: 1.0, duration: 50 }); 
      });
      btnContainer.on('pointerdown', () => btnContainer.setScale(0.98)); 
      btnContainer.on('pointerup', () => {
        btnContainer.setScale(1.0);
        if (closing || contractList.getData('dragging')) return;
        onClick();
      });

      keyboardAction(scene, btnContainer, text, onClick, () => !closing && !contractList.getData('dragging'));
      registerButton(scene, `SelectStageScene.${text}`, [btnContainer]);
      return btnContainer;
    };

    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : ボタン操作に応じて画面を切り替える
     * ================================== */
    const inventoryBtn = isBattleStage ? createDialogButton(
      cardX + cardW / 2, cardY + cardH / 2 - 34,
      Math.min(220, cardW - 40), 44, '所持品を見る', 0xffffff, 0xffe4b5, () => {
        if (scene.scene.isActive(SCENE_KEYS.INVENTORY)) return;
        openSceneWithLoading(scene, SCENE_KEYS.INVENTORY, { returnScene: scene.scene.key });
      }
    ) : null;
    // Reserve space only when the inventory button is shown.
    if (isBattleStage) enemyDetails.setCrop(0, 0, cardW - 40, Math.max(0, cardH - (stageRule ? 154 : 134)));

    // ボタンのサイズも少し大きく (150x48 → 160x56)
    const formationBtn = createDialogButton(-120, popupH / 2 - 60, 160, 56, '編成を変更', 0xffffff, 0xffe4b5, () => {
      closePopup(() => {
        openSceneWithLoading(scene, SCENE_KEYS.FORM, { returnToStage: true }, 'sleep');
      });
    });

    const startBtn = createDialogButton(120, popupH / 2 - 60, 160, 56, isBattleStage ? '出撃' : '読む', 0xffffff, 0xffe4a8, () => {
      closePopup(() => {
        console.log(`ステージID: ${stage.id} で StageScene に遷移`);
        const stageIndex = this.stages.findIndex(item => item.id === stage.id);
        const stageType = this.stagePositions[stageIndex]?.type;
        if(stageType === 'battle') {
          transitionWithLoading(scene, SCENE_KEYS.STAGE, { stageId: stage.id, stageNumber: stage.name });
        } else if(stageType === 'story') {
          transitionWithLoading(scene, SCENE_KEYS.STORY, {
            chapter: this.currentChapter,
            stage: stage.id
          });
        }
      });
    }, true);

    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 閉じる操作を接続し、詳細画面の表示部品をまとめる
     * ================================== */
    // 一覧をスワイプした指がボタン上で離れても、そのボタンは押さない。
    const canActivateDialog = (): boolean => !closing && !contractList.getData('dragging');
    closeButton.on('pointerup', () => { if (canActivateDialog()) closePopup(); });
    keyboardAction(scene, closeButton, 'ステージ詳細を閉じる', () => closePopup(), canActivateDialog);
    darkBackground.on('pointerdown', () => { if (canActivateDialog()) closePopup(); });

    container.add([
      dialogHitArea, dialogGfx, paper, titleText, closePlate, closeButton, enemyCardGfx, enemyTitle,
      enemyDetails, formationBtn, startBtn
    ]);

    if (!isBattleStage) {
      for (const element of [enemyCardGfx, enemyTitle, enemyDetails, formationBtn]) element.setVisible(false);
      startBtn.setX(0);
    }
    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 詳細画面を拡大しながら表示する
     * ================================== */
    if (inventoryBtn) container.add(inventoryBtn);
    if (formationPreview) container.add(formationPreview);
    container.add(contractList);
    container.setScale(0.85);
    container.setAlpha(0);
    scene.tweens.add({
      targets: container,
      scale: 1,
      alpha: 1,
      duration: 150, 
      ease: 'Back.out'
    });
  }

  // ========================================
  // ステージボタン
  // ========================================
  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : ステージの台座と選択操作を配置する
   * ================================== */
  private createActionCircle(x: number, y: number, diameter: number, targetIndex: number): void {
    const position = this.stagePositions[targetIndex];
    const button = this.add.image(x, y + this.stageRouteOffsetY, 'stage-icons', position.type)
      .setDisplaySize(diameter, diameter * 255 / 480).setDepth(1).setInteractive({ useHandCursor: true });
    const lockLabel = this.add.text(x, y + this.stageRouteOffsetY + 13, 'LOCK', getTextStyle(13, {
      color: '#ffffff',
      backgroundColor: '#603f33',
      padding: { left: 7, right: 7, top: 3, bottom: 3 },
    })).setOrigin(0.5).setDepth(3);
    this.stageButtons.push({ index: targetIndex, button, lockLabel });
    if (position.type === 'battle') {
      const text = specialText(this, x, y + this.stageRouteOffsetY + 48, 27, 4, this.stages[targetIndex].name, '#ffffff', '#01070b')
        .setDepth(1);
      smoothText(text);
    }
    keyboardAction(this, button, this.stages[targetIndex].name, () => this.movePlayerToStage(targetIndex), () => !this.isStageInfoOpen && this.isStageUnlocked(targetIndex));
    button.on('pointerover', () => button.setTint(0xffe4b5));
    button.on('pointerout', () => button.clearTint());
    button.on('pointerup', () => {
      if (this.isStageInfoOpen || !this.isStageUnlocked(targetIndex)) return;
      this.movePlayerToStage(targetIndex);
    });
  }

  // ========================================
  // ステージ間の線
  // ========================================
  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : ステージの台座どうしを道の画像でつなぐ
   * ================================== */
  private createLine(x1: number, y1: number, x2: number, y2: number): void {
    this.add.image((x1 + x2) / 2, (y1 + y2) / 2 + this.stageRouteOffsetY + 5, 'stage-icons', 'route')
      .setDisplaySize(Phaser.Math.Distance.Between(x1, y1, x2, y2), 20)
      .setRotation(Phaser.Math.Angle.Between(x1, y1, x2, y2)).setDepth(0.5);
  }

  private movePlayerToStage(targetIndex: number): void {
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 選択したステージへ主人公を移動する
     * ================================== */
    const pageStart = this.currentPage * STAGES_PER_PAGE;
    const pageEnd = Math.min(pageStart + STAGES_PER_PAGE, this.stagePositions.length);
    if (targetIndex < pageStart || targetIndex >= pageEnd || !this.stagePositions[targetIndex] || !this.stages[targetIndex]) {
      console.error(`無効なステージインデックス: ${targetIndex}`);
      return;
    }
    if (!this.isStageUnlocked(targetIndex)) return;

    if (targetIndex === this.routeTarget) return;
    this.routeTarget = targetIndex;
    if (this.routeTween && this.nextRouteIndex !== undefined) {
      const direction = Math.sign(this.nextRouteIndex - this.currentStageIndex);
      const desired = Math.sign(targetIndex - this.currentStageIndex);
      if (direction === desired && direction !== 0) return;
      if (direction === 0 && desired !== Math.sign(this.routeFromIndex! - this.currentStageIndex)) return;
      const interruptedIndex = this.nextRouteIndex;
      this.routeTween.stop();
      this.routeTween = undefined;
      const next = direction === 0 ? this.currentStageIndex + desired : this.currentStageIndex;
      this.runRouteSegment(next, interruptedIndex);
      return;
    }
    this.continueRoute();
  }

  private continueRoute(): void {
    const target = this.routeTarget;
    if (target === undefined) return;
    if (target !== this.currentStageIndex) {
      this.runRouteSegment(this.currentStageIndex + Math.sign(target - this.currentStageIndex), this.currentStageIndex);
      return;
    }
    this.isMoving = false;
    this.routeTarget = undefined;
    playPlayerMovement(this.player, 'select-player-', 'idle');
    this.openStageInfo(this, this.stages[target]);
  }

  private runRouteSegment(nextIndex: number, previousIndex: number): void {
    const position = this.stagePositions[nextIndex];
    const previous = this.stagePositions[previousIndex];
    const y = position.y + this.stageRouteOffsetY - 50;
    const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, position.x, y);
    const fullDistance = Phaser.Math.Distance.Between(previous.x, previous.y, position.x, position.y);
    this.isMoving = true;
    this.nextRouteIndex = nextIndex;
    this.routeFromIndex = previousIndex;
    this.player.setFlipX(position.x < this.player.x);
    playPlayerMovement(this.player, 'select-player-', 'run');
    this.routeTween = this.tweens.add({
      targets: this.player,
      x: position.x,
      y,
      duration: fullDistance ? Math.max(1, 1200 * distance / fullDistance) : 1200,
      ease: 'Power1',
      onComplete: () => {
        this.routeTween = undefined;
        this.nextRouteIndex = undefined;
        this.currentStageIndex = nextIndex;
        this.saveStageSelectProgress();
        this.continueRoute();
      },
    });
  }
}
