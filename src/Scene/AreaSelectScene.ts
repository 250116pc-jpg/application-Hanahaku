import { preloadAudio } from '../audio/BgmManager';
import { areaUnlockKey, cachedAreaUnlocks, syncAreaUnlocks, unlockArea } from './AreaUnlockProgress';
import { playAreaUnlockEffect } from './AreaUnlockEffect';
import areaUnlockSe from '../assets/audio/se-lab/area-unlock.wav';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250116
 * 氏名：武田優人、中村伊安
 * ================================== */
import Phaser from 'phaser';
import { keyboardAction } from '../utils/ui/keyboard-action';
import { createFittedContainer, createImageButton, applySmoothDisplay, smoothText, getHeadingTextStyle, FONT_FAMILY } from '../utils/ui';
import { enableSceneUiLayout } from '../utils/ui/layout';
import { transitionWithLoading } from '../utils/ui/scene-loading';
import { getMenuButtonDimensions } from '../display/MenuButtonLayout';
import { SCENE_KEYS } from './sceneKeys';
import { navigateToTownOutdoor } from './HomeScene/townMapNavigation';
import backgroundImage from '../assets/ui/training_background.png';
import cardImage from '../assets/ui/area_select_card.png';
import mapImage from '../assets/ui/area_select_map.png';
import markerImage from '../assets/ui/eria_btn.png';
import woodButtonImage from '../assets/ui/training_button_wood.png';
import amberButtonImage from '../assets/ui/training_tab_wood_selected.png';
import ornamentImage from '../assets/ui/training_title_ornament.png';

/* === [ 担当 : 250082 武田優人 ] ===
 * 処理内容 : エリア情報と地図の表示範囲を定義する
 * ================================== */
type AreaInfo = { id: number; name: string; description: string; x: number; y: number; unlocked: boolean; difficulty: string };

// 番号画像は既存のスプライトを使用し、解放済みとロック中を切り替える。
const MARKER_FRAMES: Record<string, [number, number, number, number]> = {
  'open-1': [80, 40, 245, 240], 'open-2': [355, 40, 245, 240],
  'open-3': [630, 40, 245, 240], 'open-4': [905, 40, 245, 240],
  'open-5': [1180, 40, 245, 240], 'open-6': [1450, 40, 245, 240],
  'locked-1': [80, 285, 245, 240], 'locked-2': [355, 285, 245, 240],
  'locked-3': [630, 285, 245, 240], 'locked-4': [905, 285, 245, 240],
  'locked-5': [1180, 285, 245, 240], 'locked-6': [1450, 285, 245, 240],
};
const MAP = { x: 65, y: 164, width: 744, height: 480 };
const INK = '#17243d';
const GOLD = 0xb78b3f;

export class AreaSelectScene extends Phaser.Scene {
  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : エリアの選択・解放状態と画面の部品を保持する
   * ================================== */
  // 座標は従来の1672×941画面の値を保ち、表示時に新しい地図へ合わせる。
  // 解放状態はユーザーごとのDB・端末記録から復元する。
  private readonly areas: AreaInfo[] = [
    { id: 1, name: 'Village 1', description: '開けた花畑の入り口。', x: 303, y: 333, unlocked: false, difficulty: 'Easy' },
    { id: 2, name: 'Village 2', description: '小さな広場と整備された道。', x: 575, y: 330, unlocked: false, difficulty: 'Easy' },
    { id: 3, name: 'Village 3', description: '南側の静かなエリア。', x: 451, y: 450, unlocked: false, difficulty: 'Normal' },
    { id: 4, name: 'Village 4', description: '森の中の連戦区域。', x: 735, y: 442, unlocked: false, difficulty: 'Normal' },
    { id: 5, name: 'Village 5', description: '奥地に広がる危険域。', x: 763, y: 714, unlocked: false, difficulty: 'Hard' },
    { id: 6, name: 'Village 6', description: '最終防衛地点。', x: 976, y: 680, unlocked: false, difficulty: 'Hard' },
  ];
  private selectedAreaId = 1;
  private layout!: Phaser.GameObjects.Container;
  private areaNameText!: Phaser.GameObjects.Text;
  private areaDescText!: Phaser.GameObjects.Text;
  private difficultyText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private statusBackground!: Phaser.GameObjects.Graphics;
  private selectionRing!: Phaser.GameObjects.Arc;
  private markers: Phaser.GameObjects.Image[] = [];
  private confirmButton!: Phaser.GameObjects.Image;

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : エリア選択画面のキーを設定する
   * ================================== */
  constructor() { super(SCENE_KEYS.AREA_SELECT); }

  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : カード・地図・ボタンの画像を読み込む
   * ================================== */
  preload(): void {
    preloadAudio(this);
    if (!this.cache.audio.exists('ui-area-unlock')) this.load.audio('ui-area-unlock', areaUnlockSe);
    this.load.image('area-desk', backgroundImage);
    this.load.image('area-card', cardImage);
    this.load.image('area-map', mapImage);
    this.load.image('area-buttons', markerImage);
    this.load.image('area-wood', woodButtonImage);
    this.load.image('area-amber', amberButtonImage);
    this.load.image('area-ornament', ornamentImage);
  }

  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : 左右のカードに地図・エリア詳細・画面移動のボタンを配置する
   * ================================== */
  create(): void {
    const account = areaUnlockKey();
    const cached = cachedAreaUnlocks();
    this.areas.forEach(area => { area.unlocked = cached.includes(area.id); });
    enableSceneUiLayout(this);
    this.prepareTextures();
    this.cameras.main.setScroll(0, 0).setRoundPixels(false);
    // 育成・編成画面と同じ1280×720を基準にし、画面全体を縦横比を保って収める。
    this.layout = createFittedContainer(this);
    this.layout.add(this.add.image(640, 360, 'area-desk').setDisplaySize(1280, 720));
    this.layout.add(this.add.rectangle(640, 360, 1280, 720, 0x20120a, 0.14));
    this.addCard(24, 100, 808, 588);
    this.addCard(848, 100, 408, 588);
    this.createHeader();

    // 地図と説明は画像に焼き込まずに分け、番号ボタンをその上に重ねる。
    this.addLabel(440, 135, '花の咲く場所を訪れて、エリアを解放しよう。', 24);
    this.addDivider(432, 158, 740);
    this.layout.add(this.add.image(MAP.x, MAP.y, 'area-map').setOrigin(0).setDisplaySize(MAP.width, MAP.height));
    this.selectionRing = this.add.circle(0, 0, 33, 0xffdb70, 0).setStrokeStyle(3, 0xffd66b);
    this.layout.add(this.selectionRing);
    this.markers = this.areas.map(area => {
      const position = this.markerPosition(area);
      const marker = this.add.image(position.x, position.y, 'area-buttons', `locked-${area.id}`)
        .setDisplaySize(60, 60).setInteractive({ useHandCursor: true });
      marker.on('pointerdown', () => this.selectArea(area.id));
      keyboardAction(this, marker, 'エリア ' + area.id, () => this.selectArea(area.id));
      this.layout.add(marker);
      return marker;
    });
    this.createMapFooter();
    this.createAreaDetails();
    this.selectArea(this.selectedAreaId);
    const saveStatus = this.addLabel(437, 627, '解放状態を読み込み中…', 15, INK, 680).setFontFamily(FONT_FAMILY)
      .setBackgroundColor('#fff4df').setPadding(6,3);
    const refreshUnlocks = async (): Promise<void> => {
      const state = await syncAreaUnlocks();
      if (!this.sys.isActive() || areaUnlockKey() !== account || !saveStatus.scene) return;
      this.areas.forEach(area => { area.unlocked = state.unlocked.includes(area.id); });
      this.selectArea(this.selectedAreaId);
      saveStatus.setText(state.message);
    };
    this.events.on('area-unlock-saved', refreshUnlocks);
    window.addEventListener('online', refreshUnlocks);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off('area-unlock-saved', refreshUnlocks);
      window.removeEventListener('online', refreshUnlocks);
    });
    void refreshUnlocks();
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 画像の切り出し範囲と滑らかな描画を設定する
   * ================================== */
  private prepareTextures(): void {
    const markers = this.textures.get('area-buttons');
    Object.entries(MARKER_FRAMES).forEach(([name, [x, y, width, height]]) => {
      if (!markers.has(name)) markers.add(name, 0, x, y, width, height);
    });
    const frames: Array<[string, number, number, number, number]> = [
      ['area-wood', 25, 122, 2122, 459],
      ['area-amber', 9, 102, 2154, 492],
      ['area-ornament', 0, 260, 2172, 200],
    ];
    frames.forEach(([key, x, y, width, height]) => {
      const texture = this.textures.get(key);
      if (!texture.has('ui')) texture.add('ui', 0, x, y, width, height);
    });
    // 9分割表示用のテクスチャを用意し、カードを伸ばしても枠と花飾りの大きさを保つ。
    if (!this.textures.exists('area-card-ui')) {
      const card = this.textures.createCanvas('area-card-ui', 384, 256);
      if (card) {
        card.context.drawImage(this.textures.get('area-card').getSourceImage() as HTMLImageElement, 0, 0, 384, 256);
        card.refresh();
      }
    }
    applySmoothDisplay(this, ['area-desk', 'area-card', 'area-card-ui', 'area-map', 'area-buttons', 'area-wood', 'area-amber', 'area-ornament']);
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 枠と花飾りを保ったまま指定サイズのカードを表示する
   * ================================== */
  private addCard(x: number, y: number, width: number, height: number): void {
    this.layout.add(this.add.nineslice(x + width / 2, y + height / 2, 'area-card-ui', undefined, width, height, 64, 64, 64, 64));
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 見出しとホーム・現在地確認のボタンを表示する
   * ================================== */
  private createHeader(): void {
    this.addLabel(640, 39, 'エリア選択', 43, '#fff4d8');
    this.layout.add(this.add.image(640, 78, 'area-ornament', 'ui').setDisplaySize(426, 23));
    this.addImageButton('back', 123, 48, 176, 44, '‹ ホームへ', () => navigateToTownOutdoor(this, 'gate', 1120));
    this.addImageButton('location', 1052, 58, 268, 48, '⌖ 現在地を確認', () => this.checkCurrentLocation());
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 地図の注記と解放状態の凡例を表示する
   * ================================== */
  private createMapFooter(): void {
    const note = this.add.graphics().fillStyle(0xfff4df, 0.72).lineStyle(1, GOLD, 0.65);
    note.fillRoundedRect(64, 645, 430, 30, 5).strokeRoundedRect(64, 645, 430, 30, 5);
    this.layout.add(note);
    this.addLabel(279, 660, '✿ 未解放のエリアは、現地を訪れると解放されます。', 15).setFontFamily(FONT_FAMILY);
    this.layout.add(this.add.circle(595, 660, 13, 0x087e86).setStrokeStyle(2, 0xc7a25b));
    this.addLabel(645, 660, '解放済み', 16).setFontFamily(FONT_FAMILY);
    this.layout.add(this.add.circle(721, 660, 13, 0x4c4b43).setStrokeStyle(2, 0xc7a25b));
    this.addLabel(771, 660, '未解放', 16).setFontFamily(FONT_FAMILY);
  }

  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : 選択エリアの詳細とステージ選択へのボタンを表示する
   * ================================== */
  private createAreaDetails(): void {
    this.addLabel(1051, 151, '選択中のエリア', 27);
    this.addDivider(1051, 185, 294);
    this.areaNameText = this.addLabel(1051, 250, '', 50);
    this.statusBackground = this.add.graphics();
    this.layout.add(this.statusBackground);
    this.statusText = this.addLabel(1051, 307, '', 24, '#fff5df');
    this.addDivider(1051, 366, 304);
    this.addLabel(1051, 366, '✿', 26, '#b78b3f');
    this.areaDescText = this.addLabel(1051, 423, '', 23, INK, 290).setFontFamily(FONT_FAMILY);
    const difficulty = this.add.graphics().fillStyle(0xfff4df, 0.55).lineStyle(1, GOLD, 0.55);
    difficulty.fillRoundedRect(900, 486, 302, 45, 5).strokeRoundedRect(900, 486, 302, 45, 5);
    difficulty.lineBetween(1058, 495, 1058, 522);
    this.layout.add(difficulty);
    this.addLabel(980, 509, '❀ 難易度', 21).setFontFamily(FONT_FAMILY);
    this.difficultyText = this.addLabel(1130, 509, '', 23).setFontFamily(FONT_FAMILY);
    this.confirmButton = this.addImageButton('confirm', 1051, 593, 316, 68, 'ステージ選択へ', () => {
      const area = this.areas.find(item => item.id === this.selectedAreaId);
      if (area?.unlocked) transitionWithLoading(this, SCENE_KEYS.SELECT_STAGE, { areaId: area.id, areaName: area.name });
    });
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 従来のエリア座標を新しい地図の表示座標に変換する
   * ================================== */
  private markerPosition(area: AreaInfo): { x: number; y: number } {
    return { x: MAP.x + (area.x - 114) * MAP.width / 974, y: MAP.y + (area.y - 168) * MAP.height / 618 };
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : カードに使う文字と金色の区切り線を表示する
   * ================================== */
  private addLabel(x: number, y: number, text: string, size: number, color = INK, wrapWidth?: number): Phaser.GameObjects.Text {
    const label = smoothText(this.add.text(x, y, text, getHeadingTextStyle(size, {
      color, resolution: 2, wordWrap: wrapWidth ? { width: wrapWidth, useAdvancedWrap: true } : undefined,
    })).setOrigin(0.5));
    this.layout.add(label);
    return label;
  }

  private addDivider(x: number, y: number, width: number): void {
    this.layout.add(this.add.rectangle(x, y, width, 1, GOLD, 0.75));
    this.layout.add(this.add.rectangle(x - width / 2, y, 5, 5, GOLD).setAngle(45));
    this.layout.add(this.add.rectangle(x + width / 2, y, 5, 5, GOLD).setAngle(45));
  }

  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : 共通UIのボタンを使い、クリック・キーボード・表示設定に対応する
   * ================================== */
  private addImageButton(key: string, x: number, y: number, width: number, height: number, label: string, onClick: () => void): Phaser.GameObjects.Image {
    const dimensions = getMenuButtonDimensions(width, height);
    const button = createImageButton(this, {
      parent: this.layout, x, y, width: dimensions.width, height: dimensions.height,
      texture: key === 'confirm' ? 'area-amber' : 'area-wood', frame: 'ui', label,
      layoutId: key === 'back' ? 'AreaSelectScene.back' : `AreaSelectScene.${key}`,
      imageWidth: dimensions.width + 8, imageHeight: dimensions.height + 6,
      textStyle: { fontSize: (key === 'confirm' ? 27 : 22) * dimensions.fontScale, fontFamily: FONT_FAMILY, resolution: 2 },
      hitTarget: 'image', trigger: 'pointerdown', hoverTint: 0xffe6ba,
      canActivate: () => key !== 'confirm' || this.areas.some(area => area.id === this.selectedAreaId && area.unlocked),
      onClick,
    });
    button.image.setName(`area-${key}`);
    return button.image;
  }

  // 【現在地確認】位置情報判定を追加する入口。
  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : エリアの解放操作を処理する
   * ================================== */
  private checkCurrentLocation(): void {
    const area = this.areas.find(item => item.id === this.selectedAreaId);
    if (!area) return;
    // TODO: ここで位置情報を取得し、選択中エリアの座標・許容距離と照合する。
    // 現地にいると判定できた場合だけ以下を実行する。現在は確認用の仮解放。
    const newlyUnlocked = !area.unlocked;
    if (!newlyUnlocked) return;
    const account = areaUnlockKey();
    const saved = unlockArea(area.id);
    area.unlocked = true;
    this.selectArea(area.id);
    if (newlyUnlocked) {
      const position = this.markerPosition(area);
      playAreaUnlockEffect(this, this.layout, position.x, position.y, area.id);
    }
    void saved.then(() => {
      if (this.sys.isActive() && areaUnlockKey() === account) this.events.emit('area-unlock-saved');
    }).catch(() => { /* 保存・取得エラーは状態欄へ表示する。 */ });
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 詳細・解放状態・遷移可否・番号画像をまとめて更新する
   * ================================== */
  private selectArea(id: number): void {
    const area = this.areas.find(item => item.id === id);
    if (!area) return;
    this.selectedAreaId = id;
    this.areaNameText.setText(`エリア ${id}`);
    this.areaDescText.setText(area.description);
    this.difficultyText.setText(area.difficulty);
    this.statusText.setText(area.unlocked ? '解放済み' : '未解放');
    // 選択状態は金の輪、解放状態は番号画像とリボンの色で区別する。
    this.statusBackground.clear().fillStyle(area.unlocked ? 0x1b665b : 0x55564b).lineStyle(2, GOLD);
    const ribbon = [{ x: 943, y: 289 }, { x: 1159, y: 289 }, { x: 1177, y: 307 }, { x: 1159, y: 325 }, { x: 943, y: 325 }, { x: 925, y: 307 }];
    this.statusBackground.fillPoints(ribbon, true).strokePoints(ribbon, true);
    this.confirmButton.clearTint().setAlpha(area.unlocked ? 1 : 0.45);
    this.confirmButton.getData('label').setAlpha(area.unlocked ? 1 : 0.6);
    if (area.unlocked) this.confirmButton.setInteractive({ useHandCursor: true });
    else this.confirmButton.disableInteractive();
    const position = this.markerPosition(area);
    this.selectionRing.setPosition(position.x, position.y);
    this.markers.forEach((marker, index) => {
      const item = this.areas[index];
      marker.setFrame(`${item.unlocked ? 'open' : 'locked'}-${item.id}`).setAlpha(item.id !== id ? 0.85 : 1);
    });
  }
}
