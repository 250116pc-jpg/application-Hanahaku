import { GAME_VERSION } from '../GameVersion';
import { applyLiveDisplayQuality, applyLiveFrameRate } from '../display/LiveDisplayQuality';
import { openBattleButtonEditor } from '../display/BattleButtonEditor';
import { createFittedContainer, createImageButton } from '../utils/ui';
import { enableSceneUiLayout } from '../utils/ui/layout';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import { transitionWithLoading, returnWithLoading } from '../utils/ui/scene-loading';
import Phaser from 'phaser';
import { DEFAULT_AUDIO_SETTINGS } from '../audio/AudioDefaults';
import { loadAudioSettings, saveAudioSettings, resumeAudioFromGesture, type AudioSettings } from '../audio/BgmManager';
import { preloadSettingsVoice, SettingsVoice } from '../audio/SettingsVoice';
import { loadDisplaySettings, saveDisplaySettings, type DisplaySettings } from '../display/DisplaySettings';
import { logout } from '../auth/Session';
import { applySmoothDisplay, smoothText, BACK_BUTTON_POSITION } from '../utils/ui';
import background from '../assets/ui/settings_background.png';
import panel from '../assets/ui/settings_panel.png';
import button from '../assets/ui/training_button_wood.png';
import tabButton from '../assets/ui/training_tab_wood_selected.png';

/* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
 * 処理内容 : 設定タブ・音量・画質・アカウント操作を定義する
 * ================================== */
const reactionImages = import.meta.glob('../assets/setting/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const reactionFiles = {
  bgmUp: 'BGM音量上げずんだ.png', bgmDown: 'BGM下げずんだ.png',
  seUp: 'SE上げずんだ.png', seDown: 'SE下げずんだ.png',
  voiceUp: '音声音量上げずんだ.png', voiceDown: '音声音量下げずんだ.png',
  undo: '取り消しずんだ.png', reset: '初期値ずんだ.png', mute: 'ミュートずんだ.png', unmute: 'ミュート解除ずんだ.png',
} as const;
type Tab = 'sound' | 'display' | 'guide' | 'credits' | 'account';
const TABS: Array<[Tab, string, string]> = [
  ['sound', 'サウンド', '♫'], ['display', '画面設定', '▣'], ['guide', '操作ガイド', '✥'],
  ['credits', 'クレジット', '▤'], ['account', 'アカウント', '♙'],
];
const INK = '#17243d';
const SETTINGS_CONTENT_OFFSET_Y = 30;
const SCROLL_VIEWPORT = { x: 410, y: 240, width: 710, height: 335 };
const DISPLAY_CONTENT_BOTTOM = 1144;

export class SettingsScene extends Phaser.Scene {
  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 状態・能力値・操作対象を保持する
   * ================================== */
  private returnScene = 'HomeScene';
  private resumeOnClose = false;
  private audio!: AudioSettings;
  private audioOnOpen!: AudioSettings;
  private display!: DisplaySettings;
  private voice!: SettingsVoice;
  private layout!: Phaser.GameObjects.Container;
  private body!: Phaser.GameObjects.Container;
  private message!: Phaser.GameObjects.Text;
  private tabs: Phaser.GameObjects.Image[] = [];
  private character?: Phaser.GameObjects.Image;
  private popupShade?: Phaser.GameObjects.Rectangle;
  private leaving = false;
  private applyingQuality = false;
  private active = false;
  private drag?: { move: (pointer: Phaser.Input.Pointer) => void; end: () => void };
  // 画面設定とクレジットの右側だけをスクロールする。設定変更後も同じ位置を保つ。
  private scrollContent?: Phaser.GameObjects.Container;
  private scrollClip?: Phaser.GameObjects.Graphics;
  private scrollMask?: Phaser.Display.Masks.GeometryMask;
  private scrollThumb?: Phaser.GameObjects.Rectangle;
  private scrollOffset = 0;
  private scrollContentBottom = 0;
  private scrollGesture?: { pointerId: number; startY: number; scroll: number; moved: boolean; scrollbar: boolean };

  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 初期状態と画面キーを設定する
   * ================================== */
  constructor() { super('SettingsScene'); }
  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 呼び出し元と表示対象を受け取る
   * ================================== */
  init(data: { returnScene?: string; resumeOnClose?: boolean } = {}): void {
    this.returnScene = data.returnScene ?? 'HomeScene';
    this.resumeOnClose = data.resumeOnClose ?? false;
  }
  /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
   * 処理内容 : 使用する画像・音声を読み込む
   * ================================== */
  preload(): void {
    preloadSettingsVoice(this);
    this.load.image('settings-background', background);
    this.load.image('settings-panel', panel);
    this.load.image('settings-button', button);
    this.load.image('settings-tab', tabButton);
    for (const [reaction, file] of Object.entries(reactionFiles)) {
      const url = reactionImages[`../assets/setting/${file}`];
      if (url && !this.textures.exists(`settings-${reaction}`)) this.load.image(`settings-${reaction}`, url);
    }
  }

  create(): void {
    enableSceneUiLayout(this);
    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
     * 処理内容 : タブ・パネル用の画像と描画素材を準備する
     * ================================== */
    // 育成画面と同じ木目ボタンを使い、透明な余白を省いた範囲を登録する。
    const buttonFrames: Array<[string, number, number, number, number]> = [
      ['settings-button', 25, 122, 2122, 459],
      ['settings-tab', 9, 102, 2154, 492],
    ];
    buttonFrames.forEach(([key, x, y, width, height]) => {
      const texture = this.textures.get(key);
      if (!texture.has('rect')) texture.add('rect', 0, x, y, width, height);
    });
    /* === [ 担当 : 250056 斎藤永聖 ] ===
     * 処理内容 : 設定画面の操作フラグと選択タブを初期化する
     * ================================== */
    this.active = true;
    this.leaving = false;
    this.tabs = [];
    this.drag = undefined;
    this.popupShade = undefined;
    this.scrollOffset = 0;
    this.input.enabled = true;
    this.cameras.main.setScroll(0, 0).setRoundPixels(false);
    /* === [ 担当 : 250056 斎藤永聖 ] ===
     * 処理内容 : 音声と画質の保存設定を読み込む
     * ================================== */
    this.voice = new SettingsVoice(this);
    this.audioOnOpen = loadAudioSettings(this);
    this.audio = { ...this.audioOnOpen };
    this.display = loadDisplaySettings();
    // 他の画面と同じ1280×720の座標で組み、縦横比を保って画面に収める。
    this.layout = createFittedContainer(this);
    const battlePopup = this.resumeOnClose && ['StageScene', 'HomeScene'].includes(this.returnScene);
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    if (battlePopup) {
      this.popupShade = this.add.rectangle(this.scale.width / 2, this.scale.height / 2, this.scale.width, this.scale.height, 0x000000, .5)
        .setDepth(-1).setInteractive();
      const scale = this.layout.scaleX * .9;
      this.layout.setScale(scale).setPosition((this.scale.width - 1280 * scale) / 2, (this.scale.height - 720 * scale) / 2);
    } else {
      // 背景は16:9のパネル枠から分離し、横長画面も隙間なく覆う。
      const backdrop = this.add.image(this.scale.width / 2, this.scale.height / 2, 'settings-background').setDepth(-3);
      const tint = this.add.rectangle(this.scale.width / 2, this.scale.height / 2, this.scale.width, this.scale.height, 0x071932, .25).setDepth(-2);
      const fitBackdrop = (): void => {
        const { width, height } = this.scale;
        backdrop.setPosition(width / 2, height / 2).setScale(Math.max(width / backdrop.width, height / backdrop.height));
        tint.setPosition(width / 2, height / 2).setSize(width, height);
      };
      fitBackdrop();
      this.scale.on(Phaser.Scale.Events.RESIZE, fitBackdrop);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, fitBackdrop));
    }
    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
     * 処理内容 : 背景・見出し・戻るボタンを配置する
     * ================================== */
    // 共通の戻るボタンは固定し、設定カード全体に上の余白を設ける。
    const content = this.add.container(0, SETTINGS_CONTENT_OFFSET_Y);
    this.layout.add(content);
    // カードの大きさは全タブ共通。パネル画像の透明な余白を含めて配置する。
    content.add(this.add.image(640, 330, 'settings-panel').setDisplaySize(1100, 610));
    this.text(content, 153, 88, '✿', 32, '#b8883e');
    this.text(content, 201, 85, '設定', 34).setFontFamily('"Yu Mincho", "MS PMincho", serif');
    this.text(content, 1126, 96, `バージョン：Ver. ${GAME_VERSION}`, 22).setOrigin(1, 0.5);
    const lines = this.add.graphics().lineStyle(1, 0xb1803e);
    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 設定タブと本文を区切る線・表示領域を用意する
     * ================================== */
    lines.lineBetween(152, 140, 1126, 140).lineBetween(380, 170, 380, 570);
    content.add(lines);
    TABS.forEach(([tab, label, icon], index) => {
      this.tabs.push(this.artButton(content, 252, 207 + index * 75, 215, 62, `${icon}   ${label}`, () => this.renderTab(tab), 'settings-tab'));
    });
    this.body = this.add.container(0, 0);
    content.add(this.body);
    // リアクションのメッセージは、ずんだもんの頭上に中央揃えで表示する。
    this.message = this.text(content, 1030, 260, '', 16, '#536044')
      .setWordWrapWidth(190).setAlign('center').setOrigin(.5, 1).setLineSpacing(4);
    this.artButton(this.layout, BACK_BUTTON_POSITION.x, BACK_BUTTON_POSITION.y, 180, 48, '‹  もどる', () => this.closeSettings());
    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
     * 処理内容 : 表示状態と操作フラグを初期化する
     * ================================== */
    const down = (pointer: Phaser.Input.Pointer): void => this.beginScrollGesture(pointer);
    const move = (pointer: Phaser.Input.Pointer): void => {
      if (!pointer.isDown) return;
      this.moveScrollGesture(pointer);
      this.drag?.move(pointer);
    };
    const release = (pointer?: Phaser.Input.Pointer): void => {
      if (!pointer || pointer.id === this.scrollGesture?.pointerId) this.scrollGesture = undefined;
      const drag = this.drag; this.drag = undefined; drag?.end();
    };
    const cancel = (): void => { this.scrollGesture = undefined; release(); };
    const wheel = (pointer: Phaser.Input.Pointer, _objects: Phaser.GameObjects.GameObject[], _dx: number, dy: number): void => {
      if (this.input.enabled && !this.leaving && !this.scrollGesture && this.scrollContains(pointer.x, pointer.y))
        this.setScrollOffset(this.scrollOffset + dy * .6);
    };
    const scrollKeys = (event: KeyboardEvent): void => {
      if (!this.scrollContent || !this.active || !this.sys.isActive() || !this.input.enabled || this.leaving || event.ctrlKey || event.altKey || event.metaKey) return;
      const offsets: Record<string, number> = { PageDown: SCROLL_VIEWPORT.height * .8, PageUp: -SCROLL_VIEWPORT.height * .8, Home: -this.scrollContentBottom, End: this.scrollContentBottom };
      if (!(event.key in offsets)) return;
      event.preventDefault();
      this.setScrollOffset(this.scrollOffset + offsets[event.key]);
    };
    this.input.on('pointerdown', down);
    this.input.on('pointermove', move);
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.input.on('gameout', cancel);
    this.input.on('wheel', wheel);
    window.addEventListener('keydown', scrollKeys, true);
    const refreshFullscreen = (): void => {
      if (this.currentTab === 'display') this.renderTab('display');
    };
    document.addEventListener('fullscreenchange', refreshFullscreen);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.active = false;
      this.drag = undefined;
      this.character = undefined;
      this.input.off('pointerdown', down);
      this.input.off('pointermove', move);
      this.input.off('pointerup', release);
      this.input.off('pointerupoutside', release);
      this.input.off('gameout', cancel);
      this.input.off('wheel', wheel);
      window.removeEventListener('keydown', scrollKeys, true);
      this.clearScrollArea();
      this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextFilters, this);
      document.removeEventListener('fullscreenchange', refreshFullscreen);
      this.voice.stop();
    });
    if (battlePopup && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // 呼び出し元を止めたまま、設定を上から表示する。
      const targetY = this.layout.y;
      this.layout.setY(targetY - 48 * this.layout.scaleY).setAlpha(0);
      this.popupShade!.setAlpha(0);
      this.input.enabled = false;
      this.tweens.add({ targets: this.popupShade, alpha: 1, duration: 220 });
      this.tweens.add({
        targets: this.layout, y: targetY, alpha: 1, duration: 220, ease: 'Cubic.Out',
        onComplete: () => { if (this.active && !this.leaving) this.input.enabled = true; },
      });
    }
    this.renderTab('sound');
    applySmoothDisplay(this, ['settings-background', 'settings-panel', 'settings-button', 'settings-tab', ...Object.keys(reactionFiles).map(key => `settings-${key}`).filter(key => this.textures.exists(key))]);
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextFilters, this);
    this.refreshTextFilters();
  }

  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 位置・大きさ・色を指定して文字を生成する
   * ================================== */
  private text(parent: Phaser.GameObjects.Container, x: number, y: number, label: string, size = 22, color = INK): Phaser.GameObjects.Text {
    // 文字の上下に余白を設け、フォントの細い線が描画範囲の端に触れないようにする。
    const text = smoothText(this.add.text(x, y, label, {
      fontFamily: '"Yu Gothic", "Meiryo", sans-serif', fontSize: size, fontStyle: 'bold', color,
      padding: { left: 2, right: 2, top: 4, bottom: 4 },
    }));
    parent.add(text);
    return text;
  }
  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 文字を更新した後も、縮小表示で細い線が欠けないようにする
   * ================================== */
  private refreshTextFilters(): void {
    const renderer = this.game.renderer;
    if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return;
    const visit = (object: Phaser.GameObjects.GameObject): void => {
      if (object instanceof Phaser.GameObjects.Text) {
        // setTextや書体変更でドット絵用のフィルターに戻った文字だけを更新する。
        const texture = object.texture.source[0].glTexture;
        if (texture && texture.magFilter !== renderer.gl.LINEAR)
          object.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      } else if (object instanceof Phaser.GameObjects.Container) object.list.forEach(visit);
    };
    visit(this.layout);
  }

  /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
   * 処理内容 : 画像ボタンと押下時の反応を作る
   * ================================== */
  private artButton(parent: Phaser.GameObjects.Container, x: number, y: number, width: number, height: number, label: string, onClick: () => void, texture = 'settings-button'): Phaser.GameObjects.Image {
    const scrolling = parent === this.scrollContent;
    let image: Phaser.GameObjects.Image | undefined;
    const button = createImageButton(this, {
      parent, x, y, width, height, texture, frame: 'rect',
      label, layoutId: `SettingsScene.${label}`,
      textStyle: {
        fontSize: 21, resolution: Math.max(2, window.devicePixelRatio || 1),
        padding: { left: 2, right: 2, top: 4, bottom: 4 },
      }, hoverAlpha: .85,
      canActivate: () => !this.leaving && (!scrolling || (!this.scrollGesture?.moved && Boolean(image && this.scrollButtonVisible(image)))),
      onClick: () => { resumeAudioFromGesture(this); onClick(); },
    });
    smoothText(button.label);
    image = button.image;
    if (scrolling) {
      // 描画マスクだけでは入力は切れないので、枠の外側に隠れたボタンは押せなくする。
      const hit = button.hit as Phaser.GameObjects.Zone;
      hit.input!.hitAreaCallback = (area: Phaser.Geom.Rectangle, localX: number, localY: number): boolean => {
        const point = hit.getWorldTransformMatrix().transformPoint(localX - hit.displayOriginX, localY - hit.displayOriginY);
        return Phaser.Geom.Rectangle.Contains(area, localX, localY) && this.scrollContains(point.x, point.y);
      };
    }
    return image;
  }
  private currentTab: Tab = 'sound';

  private renderTab(tab: Tab): void {
    if (tab !== this.currentTab) this.scrollOffset = 0;
    this.currentTab = tab;
    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
     * 処理内容 : 選択した設定タブを表示する
     * ================================== */
    if (this.leaving) return;
    this.drag = undefined;
    this.character = undefined;
    this.clearScrollArea();
    this.body.removeAll(true);
    this.message.setText('');
    if (tab === 'display' || tab === 'credits') this.message.setPosition(1120, 214).setOrigin(1, 1).setWordWrapWidth(480).setFontSize(14);
    else this.message.setPosition(1030, 260).setOrigin(.5, 1).setWordWrapWidth(190).setFontSize(16);
    this.tabs.forEach((image, index) => {
      const selected = TABS[index][0] === tab;
      image.setTexture(selected ? 'settings-tab' : 'settings-button', 'rect')
        .setDisplaySize(215, 62).clearTint();
      (image.getData('label') as Phaser.GameObjects.Text).setColor('#fff5df');
    });
    this.text(this.body, 410, 174, TABS.find(item => item[0] === tab)![1], 29).setFontFamily('"Yu Mincho", "MS PMincho", serif');
    const line = this.add.graphics().lineStyle(1, 0xb1803e).lineBetween(410, 222, 1120, 222);
    this.body.add(line);
    if (tab === 'sound') this.renderSound();
    else if (tab === 'display') this.renderDisplay();
    else if (tab === 'guide') this.renderGuide();
    else if (tab === 'credits') this.renderCredits();
    else this.renderAccount();

  }

  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 音量とミュート設定を表示する
   * ================================== */
  private renderSound(): void {
    this.slider('bgmVolume', 'BGM音量', 270, 'bgmUp', 'bgmDown');
    this.slider('seVolume', 'SE音量', 337, 'seUp', 'seDown');
    this.slider('voiceVolume', '音声音量', 404, 'voiceUp', 'voiceDown');
    this.text(this.body, 410, 454, 'ミュート', 23);
    const toggle = this.add.graphics();
    this.body.add(toggle);
    const draw = (): void => {
      toggle.clear().fillStyle(this.audio.isMuted ? 0x086372 : 0xb9ae99).fillRoundedRect(540, 456, 64, 30, 15)
        .lineStyle(1, 0x8a7c68).strokeRoundedRect(540, 456, 64, 30, 15)
        .fillStyle(0xfff9e8).fillCircle(this.audio.isMuted ? 589 : 555, 471, 12);
    };
    draw();
    const label = this.text(this.body, 624, 456, this.audio.isMuted ? 'ON' : 'OFF', 20);
    const hit = this.add.zone(572, 471, 90, 44).setInteractive({ useHandCursor: true });
    this.body.add(hit);
    hit.on('pointerdown', () => {
      this.audio.isMuted = !this.audio.isMuted;
      saveAudioSettings(this, this.audio);
      draw(); label.setText(this.audio.isMuted ? 'ON' : 'OFF');
      this.react(this.audio.isMuted ? 'mute' : 'unmute');
      this.speak(this.audio.isMuted ? '音を消したよ' : '音を戻したよ');
    });
    this.character = this.add.image(1030, 382, `settings-${this.audio.isMuted ? 'mute' : 'unmute'}`);
    this.body.add(this.character);
    this.react(this.audio.isMuted ? 'mute' : 'unmute');
    this.artButton(this.body, 752, 531, 230, 58, '初期値に戻す', () => {
      this.audio = { ...DEFAULT_AUDIO_SETTINGS };
      saveAudioSettings(this, this.audio);
      this.renderTab('sound'); this.react('reset'); this.speak('最初の設定に戻したよ');
    });
    this.artButton(this.body, 1000, 531, 240, 58, '変更を取り消す', () => {
      this.voice.stop();
      this.audio = { ...this.audioOnOpen };
      saveAudioSettings(this, this.audio);
      this.renderTab('sound');
      this.react('undo');
      this.speak('変更を取り消したよ');
    });
  }
  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 音量スライダーと操作反応を設定する
   * ================================== */
  private slider(key: 'bgmVolume' | 'seVolume' | 'voiceVolume', name: string, y: number, up: keyof typeof reactionFiles, down: keyof typeof reactionFiles): void {
    const start = 550, width = 285;
    this.text(this.body, 410, y - 16, name, 23);
    const graphic = this.add.graphics(); this.body.add(graphic);
    const value = this.text(this.body, 908, y, '', 21).setOrigin(1, .5);
    const draw = (): void => {
      graphic.clear().fillStyle(0xe7dbbd).fillRoundedRect(start, y - 7, width, 14, 7)
        .lineStyle(1, 0xa1885b).strokeRoundedRect(start, y - 7, width, 14, 7);
      const fill = width * this.audio[key];
      if (fill > 0) graphic.fillStyle(0x065363).fillRoundedRect(start, y - 6, fill, 12, Math.min(6, fill / 2));
      graphic.fillStyle(0xfff4d7).fillCircle(start + fill, y, 14).lineStyle(2, 0xa97523).strokeCircle(start + fill, y, 14);
      value.setText(`${Math.round(this.audio[key] * 100)}%`);
    };
    draw();
    const hit = this.add.zone(start + width / 2, y, width + 30, 48).setInteractive({ useHandCursor: true });
    this.body.add(hit);
    hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const initial = this.audio[key];
      resumeAudioFromGesture(this);
      if (key === 'voiceVolume') this.voice.stop();
      const move = (p: Phaser.Input.Pointer): void => {
        if (p.id !== pointer.id) return;
        // GUI倍率や位置変更後も、実際の入力領域を基準に音量を求める。
        const local = hit.getWorldTransformMatrix().applyInverse(p.x, p.y);
        const next = Math.round(Phaser.Math.Clamp((local.x + width / 2) / width, 0, 1) * 100) / 100;
        if (next === this.audio[key]) return;
        this.react(next > this.audio[key] ? up : down);
        this.audio[key] = next;
        saveAudioSettings(this, this.audio); draw();
      };
      this.drag = { move, end: () => {
        const lower = this.audio[key] < initial;
        this.speak(key === 'bgmVolume' ? lower ? 'BGMを小さくしたよ' : 'BGMを大きくしたよ'
          : key === 'seVolume' ? lower ? '効果音を小さくしたよ' : '効果音を大きくしたよ' : '音量を変更できるよ');
      } };
      move(pointer);
    });
  }

  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 画質とFPS設定を表示する
   * ================================== */
  private renderDisplay(): void {
    const content = this.createScrollArea();

    this.scrollSection('表示・描画', 250);
    this.text(content, 426, 308, '最大FPS', 22);
    ([30, 60, 120] as const).forEach((fps, index) => {
      this.displayOption(536 + index * 222, 362, 196, `${fps} FPS`, this.display.maxFps === fps, () => {
        this.updateDisplay({ ...this.display, maxFps: fps });
      });
    });
    this.text(content, 426, 416, '画質', 22);
    (['crisp', 'smooth'] as const).forEach((quality, index) => {
      const label = quality === 'crisp' ? 'くっきり' : 'なめらか';
      this.displayOption(594 + index * 344, 470, 308, label, this.display.quality === quality, () => {
        this.updateDisplay({ ...this.display, quality });
      });
    });
    this.text(content, 426, 518, '最大FPSと画質は再読み込み後に反映されます。', 15, '#786449');
    this.scrollDivider(558);

    this.scrollSection('画面サイズ', 590);
    if (document.fullscreenEnabled) {
      const fullscreen = Boolean(document.fullscreenElement);
      this.displayOption(622, 666, 360, fullscreen ? '全画面を解除' : '全画面にする', fullscreen, () => {
        const change = document.fullscreenElement
          ? document.exitFullscreen()
          : document.documentElement.requestFullscreen();
        void change.catch(() => this.message.setText('全画面表示を切り替えられませんでした。'));
      });
    } else {
      this.text(content, 426, 650, 'このブラウザーでは利用できません', 18);
    }
    this.scrollDivider(726);

    this.scrollSection('操作・ボタン', 758);
    this.text(content, 426, 816, 'メニューボタンの大きさ', 22);
    (['standard', 'large'] as const).forEach((size, index) => {
      this.displayOption(594 + index * 344, 872, 308, size === 'large' ? '大きめ' : '標準', this.display.menuButtonSize === size, () => {
        this.updateDisplay({ ...this.display, menuButtonSize: size });
      });
    });
    this.text(content, 426, 928, '移動パッドの大きさ', 22);
    (['small', 'standard', 'large'] as const).forEach((size, index) => {
      const label = size === 'small' ? '小さめ' : size === 'large' ? '大きめ' : '標準';
      this.displayOption(536 + index * 222, 984, 196, label, this.display.virtualPadSize === size, () => {
        this.updateDisplay({ ...this.display, virtualPadSize: size });
      });
    });
    this.text(content, 426, 1038, '戦闘中のボタン配置', 22);
    this.displayOption(622, 1094, 360, '戦闘ボタン調整', false, () => openBattleButtonEditor(this));
    this.message.setText('設定は自動保存されます。');

    this.createScrollBar(DISPLAY_CONTENT_BOTTOM);
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 画面設定とクレジットで共通のスクロール領域を用意する
   * ================================== */
  private createScrollArea(): Phaser.GameObjects.Container {
    this.scrollContent = this.add.container(0, -this.scrollOffset);
    this.body.add(this.scrollContent);
    this.scrollClip = this.make.graphics({}, false);
    this.scrollMask = this.scrollClip.createGeometryMask();
    this.scrollContent.setMask(this.scrollMask);
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.updateScrollClip, this);
    this.updateScrollClip();
    return this.scrollContent;
  }
  private createScrollBar(contentBottom: number): void {
    this.scrollContentBottom = contentBottom;
    // 内容の長さに合わせてつまみの大きさと移動範囲を決める。
    const track = this.add.rectangle(1114, SCROLL_VIEWPORT.y, 6, SCROLL_VIEWPORT.height, 0xd6c7a6).setOrigin(.5, 0);
    this.body.add(track);
    const contentHeight = Math.max(SCROLL_VIEWPORT.height, contentBottom - SCROLL_VIEWPORT.y);
    const thumbHeight = Math.max(50, SCROLL_VIEWPORT.height ** 2 / contentHeight);
    this.scrollThumb = this.add.rectangle(1114, SCROLL_VIEWPORT.y, 8, thumbHeight, 0x9b7335)
      .setOrigin(.5, 0).setInteractive({ useHandCursor: true }).setName('settings-scroll-thumb');
    this.body.add(this.scrollThumb);
    this.setScrollOffset(this.scrollOffset);
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : スクロールする本文を見出しと区切り線で整理する
   * ================================== */
  private scrollSection(title: string, y: number): void {
    this.text(this.scrollContent!, 426, y, title, 23, '#8d632b');
  }
  private scrollDivider(y: number): void {
    this.scrollContent!.add(this.add.rectangle(426, y, 666, 1, 0xb1803e, .6).setOrigin(0, .5));
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 表示枠の実座標を求め、拡大表示やポップアップでも正しく切り抜く
   * ================================== */
  private scrollBounds(): Phaser.Geom.Rectangle {
    const matrix = this.body.getWorldTransformMatrix();
    const topLeft = matrix.transformPoint(SCROLL_VIEWPORT.x, SCROLL_VIEWPORT.y);
    const bottomRight = matrix.transformPoint(SCROLL_VIEWPORT.x + SCROLL_VIEWPORT.width, SCROLL_VIEWPORT.y + SCROLL_VIEWPORT.height);
    return new Phaser.Geom.Rectangle(topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y);
  }
  private updateScrollClip(): void {
    if (!this.scrollClip) return;
    const bounds = this.scrollBounds();
    this.scrollClip.clear().fillStyle(0xffffff).fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
  }
  private scrollContains(x: number, y: number): boolean {
    return Boolean(this.scrollContent) && this.scrollBounds().contains(x, y);
  }
  private scrollButtonVisible(image: Phaser.GameObjects.Image): boolean {
    if (!this.scrollContent) return false;
    const viewport = this.scrollBounds();
    const bounds = image.getBounds();
    // GUI倍率とボタン倍率は別設定なので、横の枠に少しかかっても中心が見えていれば操作できる。
    return bounds.top >= viewport.top && bounds.bottom <= viewport.bottom && viewport.contains(bounds.centerX, bounds.centerY);
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : スクロールを上限内に収め、つまみの位置を更新する
   * ================================== */
  private setScrollOffset(value: number): void {
    if (!this.scrollContent) return;
    const maxScroll = Math.max(0, this.scrollContentBottom - SCROLL_VIEWPORT.y - SCROLL_VIEWPORT.height);
    this.scrollOffset = Phaser.Math.Clamp(value, 0, maxScroll);
    this.scrollContent.setY(-this.scrollOffset);
    if (this.scrollThumb) {
      this.scrollThumb.setY(SCROLL_VIEWPORT.y + (SCROLL_VIEWPORT.height - this.scrollThumb.height) * (maxScroll ? this.scrollOffset / maxScroll : 0));
    }
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 指の動きをスクロールにし、ボタンのタップと区別する
   * ================================== */
  private beginScrollGesture(pointer: Phaser.Input.Pointer): void {
    if (this.scrollGesture || !this.input.enabled || this.leaving || !this.scrollContains(pointer.x, pointer.y)) return;
    const local = this.body.getWorldTransformMatrix().applyInverse(pointer.x, pointer.y);
    const scrollbar = local.x >= 1100;
    if (scrollbar && this.scrollThumb!.height < SCROLL_VIEWPORT.height && !this.scrollThumb!.getBounds().contains(pointer.x, pointer.y)) {
      const maxScroll = Math.max(0, this.scrollContentBottom - SCROLL_VIEWPORT.y - SCROLL_VIEWPORT.height);
      this.setScrollOffset((local.y - SCROLL_VIEWPORT.y - this.scrollThumb!.height / 2) * maxScroll / (SCROLL_VIEWPORT.height - this.scrollThumb!.height));
    }
    this.scrollGesture = { pointerId: pointer.id, startY: local.y, scroll: this.scrollOffset, moved: false, scrollbar };
  }
  private moveScrollGesture(pointer: Phaser.Input.Pointer): void {
    const start = this.scrollGesture;
    if (!start || start.pointerId !== pointer.id || !this.scrollContent) return;
    const local = this.body.getWorldTransformMatrix().applyInverse(pointer.x, pointer.y);
    const distance = local.y - start.startY;
    if (!start.moved && Math.abs(distance) <= 8) return;
    start.moved = true;
    if (start.scrollbar && this.scrollThumb!.height < SCROLL_VIEWPORT.height) {
      const maxScroll = Math.max(0, this.scrollContentBottom - SCROLL_VIEWPORT.y - SCROLL_VIEWPORT.height);
      this.setScrollOffset(start.scroll + distance * maxScroll / (SCROLL_VIEWPORT.height - this.scrollThumb!.height));
    } else this.setScrollOffset(start.scroll - distance);
  }

  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : タブ切り替えと終了時にマスクとスクロール操作を片付ける
   * ================================== */
  private clearScrollArea(): void {
    this.scrollContent?.clearMask();
    this.scrollMask?.destroy();
    this.scrollClip?.destroy();
    this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.updateScrollClip, this);
    this.scrollContent = undefined;
    this.scrollMask = undefined;
    this.scrollClip = undefined;
    this.scrollThumb = undefined;
    this.scrollContentBottom = 0;
    this.scrollGesture = undefined;
  }

  // 選択した項目を保存し、再描画してもスクロール位置は保つ。
  private displayOption(x: number, y: number, width: number, label: string, selected: boolean, onClick: () => void): void {
    const image = this.artButton(this.scrollContent!, x, y, width, 50, label, () => {
      image.clearTint();
      onClick();
    }, selected ? 'settings-tab' : 'settings-button');
    (image.getData('label') as Phaser.GameObjects.Text).setColor('#fff5df');
    image.on('pointerdown', () => image.setTint(0x999999));
    image.on('pointerout', () => image.clearTint());
  }

  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 操作ガイドを表示する
   * ================================== */
  private renderGuide(): void {
    this.text(this.body, 410, 247, '設定画面の使い方', 23);
    this.text(this.body, 410, 293,
      '① 左のタブから設定項目を選びます。\n② 音量はスライダーを左右に動かして調整します。\n③ 設定は変更すると自動で保存されます。\n「変更を取り消す」で開いたときの音量とミュートに戻せます。\n\n画質と最大FPSはその場で反映されます。\n音声：VOICEVOX:ずんだもん', 18).setLineSpacing(13);
    // TODO: キー割り当て・タッチ操作などゲーム全体のガイドをここに追加する。
  }
  /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
   * 処理内容 : 素材・音声などのクレジットを表示する
   * ================================== */
  private renderCredits(): void {
    const content = this.createScrollArea();
    this.text(content, 426, 250, 'フラワーリンク  − Flower link −', 24);
    this.text(content, 426, 302, '制作：チームTARA', 20);
    this.scrollDivider(354);
    const groups = [
      { title: 'サウンド', lines: [
        '音声：VOICEVOX:ずんだもん',
        'BGM：PeriTune',
        '  Harbor Morning / Ancient Gust / Harvest6 / Glimmering Woods',
        '  Gentle Brew / Hanadoki / Winds Embrace — CC BY 4.0',
        '  Daybreak / Sunlit Café — CC BY 4.0',
        '  https://peritune.com/ / https://creativecommons.org/licenses/by/4.0/',
        '  公式ループ版を使用（Hanadoki・Daybreak は通常版）。加工なし。',
        '  Emerald Hill — PeriTune 利用規約',
        '効果音：OtoLogic（CC BY 4.0） / 効果音ラボ',
      ] },
      { title: 'イラスト・制作支援', lines: [
        '一部の立ち絵：三日月アルペジオ（忠藤いづる）',
        '画像・制作支援：ChatGPT / Gemini / AutoSprite',
        '本のアニメーション：Art by Gridwright',
        '人物録の紙素材：Robin/LCSkeleton',
      ] },
      { title: 'UI素材', lines: [
        "UI art: Zanyar's Asset Store",
        'Pixel UI Fantasy Free by heyheythere — CC BY 4.0',
        'https://heyheythere.itch.io/pixel-ui-fantasy-free',
      ] },
      { title: '開発環境', lines: [
        'ゲームエンジン：Phaser',
      ] },
    ];
    let y = 382;
    groups.forEach((group, index) => {
      this.scrollSection(group.title, y);
      y += 48;
      group.lines.forEach(line => {
        const text = this.text(content, 426, y, line, 18).setWordWrapWidth(650, true).setLineSpacing(8);
        // 折り返した行の高さも含め、次の項目との余白を確保する。
        y += text.height + 18;
      });
      if (index < groups.length - 1) {
        this.scrollDivider(y + 10);
        y += 44;
      }
    });
    this.createScrollBar(y + 20);
  }
  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : アカウント情報とログアウト操作を表示する
   * ================================== */
  private renderAccount(): void {
    let user: { name?: unknown; email?: unknown } | null = null;
    try { user = JSON.parse(localStorage.getItem('hanahakuCurrentUser') ?? 'null'); } catch { /* 未ログイン表示 */ }
    this.text(this.body, 410, 250, 'ログイン中のアカウント', 19, '#8d6c37');
    this.text(this.body, 410, 296, typeof user?.name === 'string' ? user.name : '未ログイン', 26).setWordWrapWidth(630);
    this.text(this.body, 410, 348, typeof user?.email === 'string' ? user.email : '', 17).setWordWrapWidth(630);
    this.text(this.body, 410, 399, 'ゲームを終わるとログイン状態を保持してタイトルへ戻ります。\nログアウトするとログイン画面に戻ります。', 17).setLineSpacing(8);
    this.artButton(this.body, 650, 492, 250, 58, 'ゲームを終わる', () => this.confirmEndGame());
    this.artButton(this.body, 996, 492, 240, 58, 'ログアウト', () => { void this.logoutUser(); });
  }
  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 終了前に確認を表示し、進行中の戦闘が終了することを案内する
   * ================================== */
  private confirmEndGame(): void {
    this.body.removeAll(true);
    this.text(this.body, 410, 250, 'タイトルへ戻りますか？', 26);
    const inBattle = this.scene.isActive('StageScene') || this.scene.isPaused('StageScene');
    this.text(this.body, 410, 310, 'ログイン状態は保持されます。\n次回は「スタートする」から再開できます。'
      + (inBattle ? '\n進行中の戦闘は終了します。' : ''), 20).setLineSpacing(12);
    this.artButton(this.body, 650, 492, 250, 58, 'キャンセル', () => this.renderTab('account'));
    this.artButton(this.body, 996, 492, 240, 58, 'タイトルへ戻る', () => this.endGame(), 'settings-tab');
  }

  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : ログイン情報を保持したまま各ゲーム画面を終了し、タイトルへ戻る
   * ================================== */
  private endGame(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.voice.stop();
    for (const scene of this.scene.manager.getScenes(false)) {
      if (scene !== this) this.scene.stop(scene.scene.key);
    }
    transitionWithLoading(this, 'TitleScene');
  }

  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 操作に応じた案内画像へ切り替える
   * ================================== */
  private react(reaction: keyof typeof reactionFiles): void {
    if (!this.character || !this.textures.exists(`settings-${reaction}`)) return;
    this.character.setTexture(`settings-${reaction}`);
    this.character.setScale(Math.min(180 / this.character.width, 270 / this.character.height));
  }
  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 案内文と音声を再生する
   * ================================== */
  private speak(message: string): void { this.message.setText(message); this.voice.speak(message); }
  /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
   * 処理内容 : 設定を反映して元の画面へ戻る
   * ================================== */
  private async updateDisplay(next: DisplaySettings): Promise<void> {
    if (this.applyingQuality) return;
    const qualityChanged = this.display.quality !== next.quality;
    if (!saveDisplaySettings(next)) {
      this.message.setText('画面設定を保存できません。ブラウザの保存設定を確認してください。'); return;
    }
    applyLiveFrameRate(this.game, next.maxFps);
    this.display = next;
    this.renderTab('display');
    if (qualityChanged) {
      this.applyingQuality = true;
      try { await applyLiveDisplayQuality(this, next.quality); }
      catch { if (this.active) this.message.setText('画質を反映できませんでした。もう一度お試しください。'); }
      finally { this.applyingQuality = false; }
    }
  }

  private closeSettings(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.voice.stop();
    if (this.resumeOnClose && ['StageScene', 'HomeScene'].includes(this.returnScene)) {
      const finish = (): void => {
        const source = this.scene.get(this.returnScene);
        source.sys.setVisible(true);
        this.scene.resume(this.returnScene);
        this.scene.bringToTop(this.returnScene);
        this.scene.stop();
      };
      this.input.enabled = false;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        finish();
        return;
      }
      this.tweens.add({ targets: this.popupShade, alpha: 0, duration: 160 });
      this.tweens.add({
        targets: this.layout, y: this.layout.y - 48 * this.layout.scaleY,
        alpha: 0, duration: 160, ease: 'Cubic.In', onComplete: finish,
      });
    } else if (this.resumeOnClose) returnWithLoading(this, this.returnScene);
    else transitionWithLoading(this, this.returnScene);
  }
  /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
   * 処理内容 : ログアウトして認証状態を解除する
   * ================================== */
  private async logoutUser(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    this.input.enabled = false;
    this.message.setText('ログアウトしています…');
    try {
      await logout();
      if (!this.active) return;
      this.voice.stop();
      for (const scene of this.scene.manager.getScenes(false)) if (scene !== this) this.scene.stop(scene.scene.key);
      transitionWithLoading(this, 'LoginScene');
    } catch {
      if (!this.active) return;
      this.leaving = false;
      this.input.enabled = true;
      this.message.setText('ログアウトできません。接続を確認して再度お試しください。');
    }
  }
}


