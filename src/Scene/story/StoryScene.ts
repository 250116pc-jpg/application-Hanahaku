import { enableSceneUiLayout, registerButton } from '../../utils/ui/layout';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250116
 * 氏名：武田優人、中村伊安
 * ================================== */
import { transitionWithLoading } from '../../utils/ui/scene-loading';
import Phaser from 'phaser';

import protagonistArt from '../../assets/characters/1001/1001_1.png';
import zinniaArt from '../../assets/images/pixel_flowers/zinia.png';
import backImg from '../../assets/images/background/story/1.jpg?inline';
import fireplaceAudio from '../../assets/audio/story-fireplace.mp3';
import { loadAudioSettings } from '../../audio/BgmManager';
import story_data from "../../scenario_data/story_data.json"
import { createBackground } from '../../background';
import { getTextStyle } from '../../utils/ui';
//debug機能
import { showDebugSceneName } from '../../debug';
import { SCENE_KEYS } from '../sceneKeys';
import { completeStoryScene } from '../stage/StageProgress';

//--------------------------------------------------------------

// 1つのセリフの型
/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 受け渡すデータの型と共通設定を定義する
 * ================================== */
interface Dialogue {
  name: string;
  text: string;
  bg: string;
  bgm: string;
  effect: string;
}

interface StoryStage {
  stage: number;
  title: string;
  scenario: Dialogue[];
}

interface StoryChapter {
  chapter: number;
  title: string;
  stages: StoryStage[];
}

export interface TownStoryEvent {
  name: string;
  text: string;
  portrait?: string;
  portraitHeight?: number;
  action?: { label: string; run: () => void };
  onClose: () => void;
}
interface StorySceneData {
  townEvent?: TownStoryEvent;
  chapter: number;
  stage: number;
}


export class StoryScene extends Phaser.Scene {
  // 現在のセリフ番号
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 状態・能力値・操作対象を保持する
   * ================================== */
  private townEvent?: TownStoryEvent;
  private townPortrait?: Phaser.GameObjects.Image;
  private townChoice?: Phaser.GameObjects.Text;
  private popupOpen = false;
  private protagonist?: Phaser.GameObjects.Image;
  private zinnia?: Phaser.GameObjects.Image;
  private currentIndex: number = 0;
  // AUTO再生中か
  private isAuto: boolean = false;
  // AUTOのタイマー
  private autoTimer?: Phaser.Time.TimerEvent;

  // セリフ表示
  private nameText!: Phaser.GameObjects.Text;
  private scenarioText!: Phaser.GameObjects.Text;

  // 会話ログ
  private log: Dialogue[] = [];

  // シナリオ
  private storyData: StoryChapter[] = story_data as StoryChapter[];
  private scenario: Dialogue[] = [];
  private currentChapter = 1;
  private currentStoryStage = 1;
  private isFinishing = false;

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 初期状態と画面キーを設定する
   * ================================== */
  constructor() {
    super(SCENE_KEYS.STORY);
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 使用する画像・音声を読み込む
   * ================================== */
  preload(): void {
    if (!this.textures.exists('story-background')) {
      this.load.image('story-background', backImg);
    }
    this.load.audio('story-fireplace', fireplaceAudio);
    this.load.image('story-protagonist', protagonistArt);
    this.load.image('story-zinnia', zinniaArt);
  }

  create(data: StorySceneData = { chapter: 1, stage: 1 }): void {
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 指定章の会話・ログ・自動送り状態を初期化する
     * ================================== */
    showDebugSceneName(this);
    this.townEvent = data.townEvent;
    this.townPortrait = undefined;
    this.townChoice = undefined;
    this.popupOpen = false;
    this.currentChapter = data.chapter;
    this.currentStoryStage = data.stage;
    this.isFinishing = false;
    this.currentIndex = 0;
    this.isAuto = false;
    this.autoTimer = undefined;
    this.log = [];

    const chapterData = this.storyData.find((chapter) => chapter.chapter === data.chapter);
    const stageData = chapterData?.stages.find((stage) => stage.stage === data.stage);

    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : ボタン操作に応じて画面を切り替える
     * ================================== */
    if (!stageData && !this.townEvent) {
      console.error(`シナリオが見つかりません: chapter=${data.chapter}, stage=${data.stage}`);
      transitionWithLoading(this, SCENE_KEYS.SELECT_STAGE, { areaId: data.chapter });
      return;
    }

    this.scenario = stageData?.scenario ?? [];

    const width = this.scale.width;
    const height = this.scale.height;

    // 背景とカメラ設定
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 会話の背景・話者名・セリフ枠を配置する
     * ================================== */
    if (this.townEvent) {
      this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
      this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.25).setDepth(-2).setInteractive();
    } else createBackground(this, 'story-background');
    enableSceneUiLayout(this, object => object.type === 'Rectangle' && (object as Phaser.GameObjects.Rectangle).width >= this.scale.width);
    // 第1章のストーリーで暖炉の環境音を流す。
    if (!this.townEvent && data.chapter === 1) {
      const fire = this.sound.add('story-fireplace', { loop: true, volume: loadAudioSettings(this).seVolume * 0.25 });
      fire.play();
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { fire.stop(); fire.destroy(); });
    }
    if (!this.townEvent) this.cameras.main.setBackgroundColor('#cfe3f5');

    this.protagonist = undefined;
    this.zinnia = undefined;
    if (!this.townEvent && data.chapter === 1 && (data.stage === 1 || data.stage === 3)) {
      this.protagonist = this.add.image(width * 0.32, height - 35, 'story-protagonist').setOrigin(0.5, 1);
      this.protagonist.setScale(height * 0.79 / this.protagonist.height);
      this.zinnia = this.add.image(width * 0.68, height - 125, 'story-zinnia').setOrigin(0.5, 1);
      const size = height * 0.36 / Math.max(this.zinnia.width, this.zinnia.height);
      this.zinnia.setScale(size);
    }

    // =========================
    // 会話ウィンドウ
    // =========================
    this.add.rectangle(width / 2, height - 140, width - 100, 190, 0x000000, 0.7)
      .setStrokeStyle(2, 0xffffff, 0.8);

    // キャラクター名の背景
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 画像・文字・パネルを配置する
     * ================================== */
    this.add.rectangle(120, height - 225, 180, 45, 0x536878, 0.95);

    // キャラクター名テキスト
    this.nameText = this.add.text(120, height - 225, '', getTextStyle(22, {
      color: '#ffffff',
      padding: { top: 0, bottom: 0, left: 0, right: 0 }
    })).setOrigin(0.5);

    // セリフテキスト
    this.scenarioText = this.add.text(100, height - 170, '', getTextStyle(24, {
      color: '#ffffff',
      wordWrap: { width: width - 200, useAdvancedWrap: true },
      lineSpacing: 10,
      padding: { top: 0, bottom: 0, left: 0, right: 0 }
    }));

    // =========================
    // 右上メニュー
    // =========================
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : スキップ・自動送り・終了のメニューボタンを配置する
     * ================================== */
    const skipButton = this.createMenuButton(width - 300, 45, 'SKIP');
    const logButton = this.createMenuButton(width - 210, 45, 'LOG');
    const autoButton = this.createMenuButton(width - 120, 45, 'AUTO');
    const exitButton = this.createMenuButton(width - 120, 95, 'EXIT');

    // ボタン処理
    skipButton.on('pointerdown', () => this.openSkipPopup());
    logButton.on('pointerdown', () => this.openLogPopup());
    autoButton.on('pointerdown', () => this.toggleAuto());
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 会話送り・ログ表示・終了操作のイベントを接続する
     * ================================== */
    exitButton.on('pointerdown', () => this.openExitPopup());

    // =========================
    // 画面クリックで次へ
    // =========================
    const advanceOnClick = (pointer: Phaser.Input.Pointer): void => {
      // メニューボタン付近（yが120未満）をクリックした場合は無視
      if (pointer.y < 120 || this.popupOpen || this.townChoice?.visible) return;
      this.nextScenario();
    };
    this.input.on('pointerdown', advanceOnClick);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.input.off('pointerdown', advanceOnClick));

    // 最初のセリフを表示
    if (this.townEvent) this.presentTownEvent(this.townEvent);
    else this.showScenario();
    const advanceKey = (event: KeyboardEvent): void => { if (!event.repeat && !this.popupOpen) this.nextScenario(); };
    const escapeKey = (): void => { if (this.townEvent && !this.popupOpen) this.finishScenario(); };
    this.input.keyboard?.on('keydown-ENTER', advanceKey);
    this.input.keyboard?.on('keydown-SPACE', advanceKey);
    this.input.keyboard?.on('keydown-ESC', escapeKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.autoTimer?.remove();
      this.input.keyboard?.off('keydown-ENTER', advanceKey);
      this.input.keyboard?.off('keydown-SPACE', advanceKey);
      this.input.keyboard?.off('keydown-ESC', escapeKey);
    });
  }

  /** Town conversations use this scene's actual window, menus and text layout. */
  public presentTownEvent(event: TownStoryEvent): void {
    this.townEvent = event;
    this.currentIndex = 0;
    this.log = [];
    this.isAuto = false;
    this.autoTimer?.remove();
    this.autoTimer = undefined;
    this.townChoice?.destroy();
    this.townChoice = undefined;
    this.townPortrait?.destroy();
    this.townPortrait = undefined;
    if (event.portrait) {
      this.townPortrait = this.add.image(this.scale.width * .32, this.scale.height - 35, event.portrait)
        .setOrigin(.5, 1).setDepth(-1).setName('story-town-portrait');
      this.townPortrait.setScale(this.scale.height * (event.portraitHeight ?? .79) / this.townPortrait.height);
      // Behind the dialogue window, above the dimmed town background.
      this.townPortrait.setDepth(-1);
    }
    const lines = this.scenarioText.getWrappedText(event.text);
    this.scenario = [];
    for (let i = 0; i < lines.length; i += 3) {
      this.scenario.push({ name: event.name, text: lines.slice(i, i + 3).join('\n'), bg: '', bgm: '', effect: '' });
    }
    if (!this.scenario.length) this.scenario.push({ name: event.name, text: '', bg: '', bgm: '', effect: '' });
    this.showScenario();
  }

  // ==================================================
  // メニューボタン作成
  // ==================================================
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 会話画面のメニューボタンを作る
   * ================================== */
  private createMenuButton(x: number, y: number, text: string): Phaser.GameObjects.Text {
    const button = this.add.text(x, y, text, getTextStyle(18, {
      color: '#ffffff',
      backgroundColor: '#333333',
      padding: { left: 18, right: 18, top: 10, bottom: 10 }
    }))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(200)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => { /* 必要に応じて色変更などを追加 */ });
    registerButton(this, `StoryScene.${text}`, [button]);
    return button;
  }

  // ==================================================
  // シナリオ表示
  // ==================================================
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 現在の話者とセリフを表示し、会話ログへ追加する
   * ================================== */
  private showScenario(): void {
    const data = this.scenario[this.currentIndex];

    if (!data) {
      this.finishScenario();
      return;
    }

    this.protagonist?.setVisible(this.currentStoryStage === 3 || this.currentIndex >= 2);
    this.zinnia?.setVisible(this.currentStoryStage === 3 || this.currentIndex >= 3);
    this.protagonist?.setAlpha(data.name === 'ジニア' ? 0.68 : 1);
    this.zinnia?.setAlpha(data.name === '主人公' ? 0.68 : 1);
    this.nameText.setText(data.name);
    this.scenarioText.setText(data.text);

    // ログに追加
    this.log.push(data);
    if (this.townEvent?.action && this.currentIndex === this.scenario.length - 1 && !this.townChoice) {
      this.isAuto = false;
      this.autoTimer?.remove();
      const action = this.townEvent.action;
      this.townChoice = this.add.text(this.scale.width / 2, this.scale.height - 285, action.label, getTextStyle(22, {
        color: '#ffffff', backgroundColor: '#536878', padding: { left: 40, right: 40, top: 15, bottom: 15 }
      })).setOrigin(.5).setDepth(200).setName('story-town-choice').setInteractive({ useHandCursor: true });
      registerButton(this, 'StoryScene.townChoice', [this.townChoice]);
      this.townChoice.on('pointerdown', (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
        event.stopPropagation();
        if (this.popupOpen) return;
        this.townChoice?.disableInteractive();
        action.run();
      });
    }
  }

  // ==================================================
  // 次のセリフ
  // ==================================================
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 次のセリフへ進み、終端なら次の画面へ移る
   * ================================== */
  private nextScenario(): void {
    if (this.isFinishing || this.popupOpen || this.townChoice?.visible) return;
    if (this.currentIndex >= this.scenario.length - 1) {
      this.finishScenario();
      return;
    }

    this.currentIndex++;
    this.showScenario();
  }

  // ==================================================
  // AUTO
  // ==================================================
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 会話の自動送りを切り替える
   * ================================== */
  private toggleAuto(): void {
    if (this.popupOpen || this.townChoice?.visible) return;
    this.isAuto = !this.isAuto;

    if (this.isAuto) {
      this.autoTimer = this.time.addEvent({
        delay: 2500,
        callback: () => this.nextScenario(),
        loop: true
      });
    } else {
      if (this.autoTimer) {
        this.autoTimer.remove();
        this.autoTimer = undefined;
      }
    }
  }

  // ==================================================
  // シナリオ終了
  // ==================================================
  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : 会話を終了して次の画面へ進む
   * ================================== */
  private finishScenario(skipped = false): void {
    if (this.isFinishing) return;
    this.isFinishing = true;
    this.isAuto = false;

    if (this.autoTimer) {
      this.autoTimer.remove();
      this.autoTimer = undefined;
    }

    if (this.townEvent) {
      const close = this.townEvent.onClose;
      this.scene.stop();
      close();
      return;
    }
    void completeStoryScene(this.currentChapter, this.currentStoryStage).then(completion => {
      if (completion.saveError) console.error('シナリオの進行状況をサーバーに保存できませんでした。', completion.saveError);
      if (!skipped && this.currentChapter === 1 && this.currentStoryStage === 1) {
        transitionWithLoading(this, SCENE_KEYS.STAGE, { stageId: 2, stageNumber: '1-1' });
        return;
      }
      transitionWithLoading(this, SCENE_KEYS.SELECT_STAGE, { areaId: this.currentChapter });
    });
  }

  // ==================================================
  // SKIP / EXIT 確認
  // ==================================================
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : ストーリーをスキップするか確認する
   * ================================== */
  private openSkipPopup(): void {
    this.openConfirmPopup('シナリオをスキップしますか？', () => {
      if (this.townEvent) {
        this.currentIndex = this.scenario.length - 1;
        this.showScenario();
      } else this.finishScenario();
    });
  }

  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : ストーリー終了の確認を表示する
   * ================================== */
  private openExitPopup(): void {
    this.openConfirmPopup('シナリオを終了しますか？', () => {
      if (this.townEvent) this.finishScenario();
      else transitionWithLoading(this, SCENE_KEYS.HOME);
    });
  }

  // ==================================================
  // 確認ポップアップ（汎用）
  // ==================================================
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 確認ダイアログを表示する
   * ================================== */
  private openConfirmPopup(message: string, onYes: () => void): void {
    if (this.popupOpen) return;
    this.popupOpen = true;
    const width = this.scale.width;
    const height = this.scale.height;

    const container = this.add.container(0, 0).setDepth(3000).setScrollFactor(0);
    container.once(Phaser.GameObjects.Events.DESTROY, () => { this.popupOpen = false; });

    // 暗い背景
    const darkBackground = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.6)
      .setInteractive();

    // ポップアップ
    const popup = this.add.rectangle(width / 2, height / 2, 600, 300, 0xffffff)
      .setStrokeStyle(3, 0x536878);

    // メッセージ
    const text = this.add.text(width / 2, height / 2 - 50, message, getTextStyle(24, {
      color: '#333333',
      padding: { top: 0, bottom: 0, left: 0, right: 0 }
    })).setOrigin(0.5);

    // YESボタン
    const yesButton = this.add.text(width / 2 - 100, height / 2 + 70, 'はい', getTextStyle(22, {
      color: '#ffffff',
      backgroundColor: '#536878',
      padding: { left: 40, right: 40, top: 15, bottom: 15 }
    }))
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    // NOボタン
    const noButton = this.add.text(width / 2 + 100, height / 2 + 70, 'いいえ', getTextStyle(22, {
      color: '#ffffff',
      backgroundColor: '#888888',
      padding: { left: 30, right: 30, top: 15, bottom: 15 }
    }))
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    container.add([darkBackground, popup, text, yesButton, noButton]);
    registerButton(this, 'StoryScene.yes', [yesButton]);
    registerButton(this, 'StoryScene.no', [noButton]);

    yesButton.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      container.destroy();
      onYes();
    });

    noButton.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      container.destroy();
    });
  }

  // ==================================================
  // LOG ポップアップ
  // ==================================================
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 会話ログを表示する
   * ================================== */
  private openLogPopup(): void {
    if (this.popupOpen) return;
    this.popupOpen = true;
    const width = this.scale.width;
    const height = this.scale.height;

    const container = this.add.container(0, 0).setDepth(3000).setScrollFactor(0);
    container.once(Phaser.GameObjects.Events.DESTROY, () => { this.popupOpen = false; });

    const darkBackground = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.6)
      .setInteractive();

    const popup = this.add.rectangle(width / 2, height / 2, width * 0.75, height * 0.75, 0xffffff)
      .setStrokeStyle(3, 0x536878);

    // ログテキストの生成（配列をまとめて文字列化）
    const logTextStr = this.log.map(data => `${data.name}\n${data.text}\n`).join('\n');

    const log = this.add.text(width * 0.17, height * 0.18, logTextStr, getTextStyle(18, {
      color: '#333333',
      wordWrap: { width: width * 0.65, useAdvancedWrap: true },
      lineSpacing: 8,
      padding: { top: 0, bottom: 0, left: 0, right: 0 }
    }));

    const closeButton = this.add.text(width * 0.82, height * 0.15, '×', {
      fontSize: '36px',
      color: '#666666'
    })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    container.add([darkBackground, popup, log, closeButton]);
    const lines = log.getWrappedText(logTextStr);
    const perPage = Math.max(1, Math.floor((height * .60 - 55) / 28));
    let page = 0;
    const pages = Math.max(1, Math.ceil(lines.length / perPage));
    const pageLabel = this.add.text(width / 2, height * .80, '', getTextStyle(18, { color: '#333333' })).setOrigin(.5);
    const previous = this.add.text(width * .30, height * .80, '← 前へ', getTextStyle(18, { color: '#536878' })).setOrigin(.5).setInteractive({ useHandCursor: true });
    const next = this.add.text(width * .70, height * .80, '次へ →', getTextStyle(18, { color: '#536878' })).setOrigin(.5).setInteractive({ useHandCursor: true });
    const renderPage = (): void => {
      log.setText(lines.slice(page * perPage, (page + 1) * perPage).join('\n'));
      pageLabel.setText((page + 1) + ' / ' + pages);
      previous.setVisible(page > 0); next.setVisible(page + 1 < pages);
    };
    previous.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => { event.stopPropagation(); page = Math.max(0, page - 1); renderPage(); });
    next.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => { event.stopPropagation(); page = Math.min(pages - 1, page + 1); renderPage(); });
    container.add([previous, next, pageLabel]);
    renderPage();

    registerButton(this, 'StoryScene.closeLog', [closeButton]);

    closeButton.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      container.destroy();
    });
  }
}