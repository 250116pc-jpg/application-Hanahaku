import { heroLevel, STAGE_PROGRESSION } from './StageProgress';
import { keyboardAction } from '../../utils/ui/keyboard-action';
import { enableSceneUiLayout, registerButton } from '../../utils/ui/layout';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import { transitionWithLoading } from '../../utils/ui/scene-loading';
import Phaser from 'phaser';
import { SCENE_KEYS } from '../sceneKeys';
import { getTextStyle } from '../../utils/ui';
import { showDebugSceneName } from '../../debug';
import { playSe, stopBgm } from '../../audio/BgmManager';
import { navigateToTownOutdoor } from '../HomeScene/townMapNavigation';
import { getSelectedPlayerCharacter } from '../../animation/playerCharacter';
import { loadFormation } from '../../form/formationStorage';
import formationData from '../../../php/flower/formation.json';
import malePortrait from '../../assets/characters/1001/1001_1.png';
import femalePortrait from '../../assets/characters/player/player.png';
import resultBackground from '../../assets/stage/flower_ruins/sanctuary-twilight.png';

const resultFlowerPortraits = import.meta.glob('../../assets/images/pixel_flowers/*.png', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;
const flowerNames = new Map(formationData.characters.map(flower => [flower.id, flower.name]));
const flowerCodes = new Map(formationData.characters.map(flower => [flower.id, flower.code]));

/* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
 * 処理内容 : 受け渡すデータの型と共通設定を定義する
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
  fromContract?: boolean;
  formation?: Array<number | null>;
}

export class StageResultScene extends Phaser.Scene {
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 初期状態と画面キーを設定する
   * ================================== */
  constructor() { super(SCENE_KEYS.RESULT); }

  preload(): void {
    this.load.image('stage-result-background', resultBackground);
    this.load.image('stage-result-player-male', malePortrait);
    this.load.image('stage-result-player-female', femalePortrait);
    for (const [id, code] of flowerCodes) {
      const url = resultFlowerPortraits[`../../assets/images/pixel_flowers/${code}.png`];
      if (url) this.load.image(`stage-result-flower-${id}`, url);
    }
  }

  create(data: StageResultData): void {
    enableSceneUiLayout(this);
    /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 画面のBGM・効果音と音声設定を準備する
     * ================================== */
    showDebugSceneName(this);
    stopBgm(this);
    if (!data.fromContract) {
      const resultSound = data.victory ? 'stage-clear' : 'game-over';
      playSe(this, resultSound, data.victory ? 0.75 : 0.5);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.sound.stopByKey(resultSound));
    }
    const { width, height } = this.scale;
    const accent = data.victory ? 0xeacb7b : 0x9aa9b6;
    this.add.image(width / 2, height / 2, 'stage-result-background').setDisplaySize(width, height);
    this.add.rectangle(width / 2, height / 2, width, height, 0x09121d, data.victory ? 0.28 : 0.48);
    this.add.rectangle(width / 2, height / 2, width - 70, height - 70, 0x102032, data.victory ? 0.82 : 0.88)
      .setStrokeStyle(3, accent);

    const playerKey = getSelectedPlayerCharacter() === 'female'
      ? 'stage-result-player-female'
      : 'stage-result-player-male';
    const portrait = this.add.image(145, 445, playerKey);
    portrait.setScale(Math.min(300 / portrait.width, 390 / portrait.height)).setDepth(2);

    this.add.text(420, 145, data.victory ? 'ステージクリア！' : 'ゲームオーバー', getTextStyle(42, {
      color: data.victory ? '#ffe59c' : '#d9e1e8', fontStyle: 'bold', align: 'center',
    })).setOrigin(0.5);
    this.add.text(420, 225, `ステージ ${data.stageNumber ?? `1-${data.stageId}`}`, getTextStyle(24, { color: '#ffffff', align: 'center' })).setOrigin(0.5);

    const rewardPanelX = 810;
    const rewardPanelY = 304;
    const panelHeight = data.victory ? 224 : 190;
    const rewardPanel = this.add.rectangle(rewardPanelX, rewardPanelY - panelHeight / 2, 410, panelHeight, 0x172a39, 0.96)
      .setOrigin(0.5, 0).setStrokeStyle(2, accent);
    this.add.text(rewardPanelX - 175, rewardPanelY - (data.victory ? 101 : 78), 'リザルト', getTextStyle(16, {
      color: '#d8e2ea', fontStyle: 'bold', padding: {},
    }));
    this.add.text(rewardPanelX - 175, rewardPanelY - (data.victory ? 73 : 42),
      data.victory ? data.persisted !== 'server' ? 'クリア報酬　同期後に確定' : `クリア報酬　+${data.reward} コイン` : '今回の報酬はありません',
      getTextStyle(24, { color: data.victory ? '#ffe59c' : '#d9e1e8', fontStyle: 'bold', padding: {}, wordWrap: { width: 350 } }));
    if (data.victory) {
      const left = rewardPanelX - 175;
      const right = rewardPanelX + 175;
      const experience = data.heroExperience ?? 0;
      const total = Math.max(heroLevel(experience) * 100, data.heroExperienceTotal ?? STAGE_PROGRESSION.length * 100);
      const award = data.persisted === 'server' ? (data.experienceAward ?? 0) : 0;
      this.add.text(left, rewardPanelY - 39, `所持コイン ${data.coins}`, getTextStyle(15, { color: '#ffffff', padding: {} }));
      this.add.text(left, rewardPanelY - 13, `主人公 Lv.${heroLevel(experience)}`, getTextStyle(17, {
        color: '#ffffff', fontStyle: 'bold', padding: {},
      }));
      this.add.text(right, rewardPanelY - 13, data.persisted === 'server' ? `獲得 +${award} EXP` : '獲得EXPは同期後に確定', getTextStyle(16, {
        color: '#a9e6c1', fontStyle: 'bold', padding: {},
      })).setOrigin(1, 0);

      const barWidth = right - left;
      const barY = rewardPanelY + 15;
      this.add.rectangle(left, barY, barWidth, 11, 0x31465a).setOrigin(0);
      if (experience > 0) {
        this.add.rectangle(left, barY, barWidth * experience / total, 11, 0x82d9aa).setOrigin(0);
        if (award > 0) {
          const previous = Math.max(0, experience - award);
          this.add.rectangle(left + barWidth * previous / total, barY, barWidth * (experience - previous) / total, 11, 0xf2d486).setOrigin(0);
        }
      }
      this.add.text(right, rewardPanelY + 30, `累計 ${experience} / ${total} EXP`, getTextStyle(13, {
        color: '#d8e2ea', padding: {},
      })).setOrigin(1, 0);
    }
    const saveStatus = this.add.text(rewardPanelX - 175, rewardPanelY + (data.victory ? 54 : 26),
      data.victory
        ? data.persisted === 'server' ? '進行状況を保存しました' : data.persisted === 'device' ? '端末に保存済み・報酬は再同期後に確定' : '未保存・画面を閉じずに再同期してください'
        : 'ステージ選択画面から再挑戦できます',
      getTextStyle(14, { color: data.victory ? data.persisted === 'server' ? '#a9e6c1' : '#ffd79a' : '#d9e1e8', padding: {}, wordWrap: { width: 350 } }));

    const saveError = data.persisted !== 'server' ? data.saveError : undefined;
    const detail = saveError ?? data.contractMessage;
    if (detail) {
      const detailText = this.add.text(saveStatus.x, saveStatus.y + saveStatus.height + 8, detail, getTextStyle(saveError ? 12 : 16, {
        color: saveError ? '#f2c6b8' : '#ffe59c', fontStyle: saveError ? 'normal' : 'bold', padding: {}, wordWrap: { width: 350 },
      }));
      rewardPanel.setSize(410, Math.max(panelHeight, detailText.y + detailText.height + 12 - rewardPanel.y));
    }

    const formation = data.formation ?? loadFormation();
    const cardY = 510;
    const cardW = 180;
    const cardGap = 12;
    const cardStart = 590;
    this.add.text(cardStart, cardY - 78, '編成した花', getTextStyle(16, {
      color: '#e8eef3', fontStyle: 'bold',
    })).setOrigin(0.5);
    for (let i = 0; i < 4; i++) {
      const flowerId = formation[i];
      const x = cardStart + (i - 1.5) * (cardW + cardGap);
      this.add.rectangle(x, cardY, cardW, 116, 0x1b3142, 0.94).setStrokeStyle(2, accent);
      if (flowerId === null || flowerId === undefined) {
        this.add.text(x, cardY, '＋ 空き枠', getTextStyle(16, { color: '#aab8c4', align: 'center' })).setOrigin(0.5);
        continue;
      }
      const flowerKey = `stage-result-flower-${flowerId}`;
      if (this.textures.exists(flowerKey)) {
        const flower = this.add.image(x - 52, cardY - 2, flowerKey);
        flower.setScale(Math.min(74 / flower.width, 82 / flower.height));
      }
      this.add.text(x + 43, cardY - 25, String(i + 1), getTextStyle(12, {
        color: '#d6e0e7', fontStyle: 'bold',
      })).setOrigin(0.5);
      this.add.text(x + 43, cardY + 5, flowerNames.get(flowerId) ?? `花${flowerId}`, getTextStyle(15, {
        color: '#ffffff', fontStyle: 'bold', align: 'center', wordWrap: { width: 82 },
      })).setOrigin(0.5);
    }
    const buttonY = height - 105;
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : ボタン操作に応じて画面を切り替える
     * ================================== */
    if (data.victory) {
      this.createButton(width / 2, buttonY, '‹ ステージ選択へ', 0x586f84, () => {
        transitionWithLoading(this, SCENE_KEYS.SELECT_STAGE, { areaId: 1 });
      });
    } else {
      this.createButton(width / 2 - 220, buttonY, 'もう一度', 0x527c63, () => {
        transitionWithLoading(this, SCENE_KEYS.STAGE, { stageId: data.stageId, stageNumber: data.stageNumber });
      });
      this.createButton(width / 2, buttonY, '‹ ステージ選択へ', 0x586f84, () => {
        transitionWithLoading(this, SCENE_KEYS.SELECT_STAGE, { areaId: 1 });
      });
      this.createButton(width / 2 + 220, buttonY, '町の外へ', 0x80683e, () => {
        navigateToTownOutdoor(this, 'gate', 1120);
      });
    }
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 結果画面のボタンと選択時の処理を作る
   * ================================== */
  private createButton(x: number, y: number, label: string, color: number, onClick: () => void): void {
    const button = this.add.container(x, y);
    const bg = this.add.rectangle(0, 0, 190, 58, color, 1).setStrokeStyle(2, 0xf0d891);
    const text = this.add.text(0, 0, label, getTextStyle(20, { color: '#ffffff', fontStyle: 'bold' })).setOrigin(0.5);
    button.add([bg, text]).setSize(190, 58).setInteractive({ useHandCursor: true });
    button.on('pointerover', () => button.setScale(1.04));
    button.on('pointerout', () => button.setScale(1));
    button.on('pointerup', onClick);
    keyboardAction(this, button, label, onClick);
    registerButton(this, `StageResultScene.${label}`, [button]);
  }
}
