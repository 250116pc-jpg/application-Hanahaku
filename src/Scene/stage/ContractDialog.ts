import { enableSceneUiLayout, registerButton } from '../../utils/ui/layout';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import { transitionWithLoading, trackSceneLoading } from '../../utils/ui/scene-loading';
import Phaser from 'phaser';
import { playSe, stopBgm } from '../../audio/BgmManager';
import type { PrototypeFlower } from '../encyclopedia/contractPreview';

import { SCENE_KEYS } from '../sceneKeys';
import { requestShop } from '../shop/ShopApi';
import { getShopItemImageUrl } from '../shop/assets';
import { completeStage } from './StageProgress';
import { prepareFlowerContract, readFlowerContracts } from './flowerContracts';
import contractBackground from '../../assets/images/background/auth-meadow.png';
import { loadFormation } from '../../form/formationStorage';

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 契約操作・消費・結果遷移を定義する
 * ================================== */
const potionId = 12;
const potionTexture = 'contract-treatment-potion';

interface ContractSceneData {
  flower: PrototypeFlower;
  stageId: number;
  stageNumber?: string;
}

export class ContractScene extends Phaser.Scene {
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 初期状態と画面キーを設定する
   * ================================== */
  constructor() { super(SCENE_KEYS.CONTRACT); }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 使用する画像・音声を読み込む
   * ================================== */
  preload(): void {
    if (!this.textures.exists(potionTexture)) this.load.image(potionTexture, getShopItemImageUrl(potionId));
    if (!this.textures.exists('contract-background')) this.load.image('contract-background', contractBackground);
  }

  create(data: ContractSceneData): void {
    enableSceneUiLayout(this);
    /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 救出した花・契約状況・素材所持数の状態を準備する
     * ================================== */
    const scene = this;
    stopBgm(scene);
    playSe(scene, 'stage-clear', 0.75);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.sound.stopByKey('stage-clear'));
    const { flower, stageId, stageNumber } = data;
    const owned = Boolean(readFlowerContracts()[flower.id]);
    let count: number | undefined;
    let contractMessage: string | undefined;
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 契約画面を覆う背景と表示部品の生成処理を作る
     * ================================== */
    const dialog = scene.add.container().setDepth(5000);
     const { width, height } = scene.scale;
     dialog.add(scene.add.image(width / 2, height / 2, 'contract-background').setDisplaySize(width, height));
     dialog.add(scene.add.rectangle(width / 2, height / 2, width, height, 0x08111e, 0.48).setInteractive());

    const panel = (x: number, y: number, width: number, height: number, fill = 0x142235) => {
      const frame = scene.add.graphics({ x, y });
      frame.fillStyle(fill, 0.96).fillRoundedRect(0, 0, width, height, 10);
      frame.lineStyle(2, 0xe0bd7e).strokeRoundedRect(0, 0, width, height, 10);
      frame.lineStyle(1, 0x997947).strokeRoundedRect(5, 5, width - 10, height - 10, 6);
      for (const [cx, cy] of [[8, 8], [width - 8, 8], [8, height - 8], [width - 8, height - 8]]) {
        frame.fillStyle(0xe0bd7e).fillPoints([
          { x: cx, y: cy - 5 }, { x: cx + 5, y: cy },
          { x: cx, y: cy + 5 }, { x: cx - 5, y: cy },
        ], true);
      }
      dialog.add(frame);
      return frame;
    };

    const text = (x: number, y: number, value: string, size: number, wrap?: number) => {
      const label = scene.add.text(x, y, value, {
        fontFamily: '"Yu Mincho", "Meiryo", serif', fontSize: size,
        color: '#fff1d7', wordWrap: wrap ? { width: wrap, useAdvancedWrap: true } : undefined,
      });
      dialog.add(label);
      return label;
    };

    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 契約画面の見出しと救出した花の画像を配置する
     * ================================== */
    panel(30, 29, 350, 64);
    text(55, 43, '✿  花と契約する', 30);
    const glow = scene.add.graphics({ x: 450, y: 407 });
    glow.fillStyle(0xffce97, 0.12).fillEllipse(0, 0, 240, 38);
    glow.lineStyle(2, 0xffdfac, 0.8).strokeEllipse(0, 0, 174, 26);
    glow.lineStyle(1, 0xffdfac, 0.45).strokeEllipse(0, 0, 216, 34);
    const flowerArt = scene.add.image(450, 394, flower.key).setOrigin(0.5, 1);
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 花の全身画像と詳細欄の肖像画像を表示枠へ配置する
     * ================================== */
    flowerArt.setScale(190 / Math.max(flowerArt.width, flowerArt.height));
    dialog.add([glow, flowerArt]);

    panel(800, 112, 447, 354);
    panel(822, 134, 112, 112, 0x1c3047);
    const portrait = scene.add.image(878, 190, flower.key);
    portrait.setScale(88 / Math.max(portrait.width, portrait.height));
    dialog.add(portrait);
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 花の名前・説明・スキル情報を表示する
     * ================================== */
    text(951, 136, flower.name, 28);
    text(951, 181, `${flower.season}の花　${flower.element ?? '属性未設定'}`, 17);
    text(951, 212, owned ? '契約済み' : '新しい出会い', 16).setColor('#d9bb82');
    const divider = scene.add.graphics();
    divider.lineStyle(1, 0xd9bb82).lineBetween(822, 263, 1224, 263);
    dialog.add(divider);
    text(824, 277, '契約で得られる力', 20);
    const skill = flower.skill;
    // スキル名の改行数に合わせて説明を流し、長文でも文字サイズを保つ。
    const skillInfo = document.createElement('section');
    skillInfo.setAttribute('aria-label', '契約で得られる力');
    skillInfo.tabIndex = 0;
    Object.assign(skillInfo.style, {
      width: '397px', height: '136px', boxSizing: 'border-box',
      overflowY: 'auto', overflowX: 'hidden', scrollbarGutter: 'stable',
      paddingRight: '10px', color: '#fff1d7',
      fontFamily: '"Yu Mincho", "Meiryo", serif',
      overflowWrap: 'anywhere', wordBreak: 'normal',
      touchAction: 'pan-y', overscrollBehavior: 'contain', pointerEvents: 'auto',
    });
    const skillName = document.createElement('div');
    skillName.textContent = skill ? `${skill.name}　〔${skill.category}〕` : 'スキル情報なし';
    Object.assign(skillName.style, { fontSize: '19px', lineHeight: '1.5', fontWeight: 'bold', whiteSpace: 'pre-wrap' });
    skillInfo.append(skillName);
    if (skill) {
      const description = document.createElement('p');
      description.textContent = skill.descriptionLevel1 ?? skill.description;
      Object.assign(description.style, { margin: '10px 0 0', fontSize: '16px', lineHeight: '1.65', whiteSpace: 'pre-wrap' });
      skillInfo.append(description);
    }
    const skillDetails = scene.add.dom(824, 312, skillInfo).setOrigin(0);
    dialog.add(skillDetails);

    panel(30, 491, 743, 150);
    text(55, 514, 'この花と契約を結びますか？', 28);
    const message = text(55, 575, owned
      ? '治療薬を1つ使い、花片を1つ受け取ります。'
      : '治療薬を1つ使い、花と契約します。', 18, 685);

    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : クリック・キー操作と終了時の後片付けを設定する
     * ================================== */
    const button = (y: number, label: string, primary: boolean, action: () => void) => {
      const background = panel(822, y, 403, 60, primary ? 0x244a76 : 0x142235);
      const hit = scene.add.rectangle(1023.5, y + 30, 403, 60, 0xffffff, 0.01)
        .setInteractive({ useHandCursor: true });
      dialog.add(hit);
      const caption = text(1023.5, y + (primary ? 17 : 30), label, primary ? 18 : 23).setOrigin(0.5);
      hit.on('pointerover', () => hit.setAlpha(0.13));
      hit.on('pointerout', () => hit.setAlpha(0.01));
      hit.on('pointerup', action);
      registerButton(scene, `ContractScene.${primary ? "confirm" : "cancel"}`, [background, hit, caption], { x: 1023.5, y: y + 30 });
      return { hit, caption };
    };

    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : ボタン操作に応じて画面を切り替える
     * ================================== */
    let busy = false;
    const finish = async (contracted: boolean) => {
      const completion = await completeStage(stageId);
      if (!contracted) {
        transitionWithLoading(this, SCENE_KEYS.SELECT_STAGE, { areaId: 1, clearReward: completion.reward });
        return;
      }
      this.scene.start(SCENE_KEYS.RESULT, {
        ...completion, stageId, stageNumber, victory: true, contractMessage, fromContract: true,
        formation: loadFormation(),
      });
    };
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 必要なデータを取得して画面へ反映する
     * ================================== */
    const yes = button(491, 'はい ・ 治療薬 ×1', true, async () => {
      if (busy || (contractMessage === undefined && (count ?? 0) < 1)) return;
      busy = true;
      playSe(scene, 'flower-contract-confirm', 0.4);
      message.setText('契約を確認中…').setColor('#fff1d7');
      try {
        if (!contractMessage) {
          const state = await requestShop('contract', potionId, 1, flower.id);
          let localOutcome: 'new' | 'duplicate' = 'new';
          // Keep the existing encyclopedia and duplicate counters in sync after DB success.
          try { localOutcome = prepareFlowerContract(flower.id)(); }
          catch { /* A browser storage failure must not repeat a completed contract. */ }
          const outcome = state.contractOutcome ?? localOutcome;
          count = state.items[String(potionId)] ?? 0;
          contractMessage = outcome === 'new'
            ? `${flower.name}と契約しました`
            : `${flower.name}の花片 ×1 を獲得しました`;
          updateCount();
        }
        await finish(true);
      } catch (error) {
        busy = false;
        message.setText(error instanceof Error ? error.message : '契約できませんでした。').setColor('#ffbeae');
      }
    });
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : クリック・キー操作と終了時の後片付けを設定する
     * ================================== */
    const icon = scene.add.image(855, 521, potionTexture);
    icon.setScale(36 / Math.max(icon.width, icon.height));
    dialog.add(icon);
    const countLabel = text(1023.5, 533, '所持数を確認中…', 15).setOrigin(0.5);
    registerButton(scene, 'ContractScene.confirm', [icon, countLabel], { x: 1023.5, y: 521 });
    const updateCount = () => {
      const canConfirm = (count ?? 0) > 0 || Boolean(contractMessage);
      countLabel.setText(count === undefined ? '所持数を取得できません'
        : contractMessage ? `使用後の所持数　${count}`
        : `所持数　${count} → ${Math.max(0, count - 1)}${count === 0 ? '（不足）' : ''}`);
      yes.caption.setAlpha(canConfirm ? 1 : 0.5);
      if (canConfirm) yes.hit.setInteractive({ useHandCursor: true });
      else yes.hit.disableInteractive();
    };
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 送信中の操作を無効にし、結果画面への移動を処理する
     * ================================== */
    yes.hit.setName('flower-contract-confirm');
    yes.hit.disableInteractive();
    yes.caption.setAlpha(0.5);
    trackSceneLoading(this, requestShop().then(state => {
      if (!this.sys.isActive()) return;
      count = state.items[String(potionId)] ?? 0;
      updateCount();
    }).catch(() => { if (this.sys.isActive()) updateCount(); }));

    const no = button(572, 'いいえ ・ 報酬だけ受け取る', false, async () => {
      if (busy || contractMessage) return;
      busy = true;
      playSe(scene, 'flower-contract-decline', 0.4);
      try {
        await finish(false);
      } catch {
        busy = false;
        message.setText('クリア結果を保存できませんでした。もう一度お試しください。').setColor('#ffbeae');
      }
    });
    no.hit.setName('flower-contract-decline');
  }
}
