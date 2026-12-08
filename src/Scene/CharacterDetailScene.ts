/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import Phaser from 'phaser';
import { deferSceneLoading, transitionWithLoading } from '../utils/ui/scene-loading';
import testData from './test_data';
import type { CharacterData } from './test_data';
import rawSkillDefinitions from '../../php/skill/skills.json?raw';
import flowerImage from '../assets/flower.png';
import { SCENE_KEYS } from './sceneKeys';
import { mountFlowerDetail } from './encyclopedia/FlowerDetailView';
import { prototypeFlowers } from './encyclopedia/contractPreview';
import type { CatalogSkill, PrototypeFlower } from './encyclopedia/contractPreview';

type CharacterDetailSceneData = {
  ownedCharacter?: CharacterData; characterId?: number; returnScene?: string;
  returnLabel?: string; returnData?: { resumeFormation?: boolean };
};
type SkillDefinition = {
  id: number; name: string; description: string; element: string;
  mpCost: number; cooldownSeconds: number; icon?: string; category?: string;
};
const skillDefinitions = (JSON.parse(rawSkillDefinitions) as { skills: SkillDefinition[] }).skills;

/* 編成の詳細も、図鑑・育成と同じ本型の表示を使う。
 * 現在の能力値と戻り先は、編成画面から受け取った値を引き継ぐ。
 */
export class CharacterDetailScene extends Phaser.Scene {
  private ownedCharacter?: CharacterData;
  private characterId = 1;
  private returnScene: string = SCENE_KEYS.TRAINING;
  private returnLabel = '育成画面へ';
  private returnData: { resumeFormation?: boolean } = {};
  private detailCleanup?: () => void;

  constructor() { super(SCENE_KEYS.CHARACTER_DETAIL); }

  init(data: CharacterDetailSceneData = {}): void {
    this.ownedCharacter = data.ownedCharacter;
    this.characterId = data.characterId ?? 1;
    this.returnScene = data.returnScene ?? SCENE_KEYS.TRAINING;
    this.returnLabel = data.returnLabel ?? '育成画面へ';
    this.returnData = data.returnData ?? {};
  }

  create(): void {
    const character = this.ownedCharacter?.id === this.characterId
      ? this.ownedCharacter : testData.characters.find(item => item.id === this.characterId) ?? testData.characters[0];
    const catalog = (character.code ? prototypeFlowers.find(item => item.code === character.code) : undefined)
      ?? prototypeFlowers.find(item => item.id === character.id);
    const flower: PrototypeFlower = catalog ? { ...catalog, name: character.name, element: character.element, season: character.season } : {
      id: character.id, code: character.code ?? '', name: character.name, season: character.season,
      url: flowerImage, key: 'detail-flower', element: character.element, skill: null, hanakotoba: [], features: character.description,
    };
    /* スキルの検索条件と説明は、従来の編成詳細と同じものを使う。
     * 一致する定義がない場合も、花に登録された名前と説明を表示する。
     */
    const skills: CatalogSkill[] = character.skills.map(name => {
      const definition = skillDefinitions.find(skill => skill.name === name) ?? skillDefinitions.find(skill => skill.id === character.id);
      return definition ? {
        name: definition.name, description: definition.description, element: definition.element,
        mp: definition.mpCost, cooldown: definition.cooldownSeconds, icon: definition.icon ?? '', category: definition.category ?? '',
      } : { name, description: character.description, element: character.element, mp: null, cooldown: null, icon: '', category: '' };
    });
    const loaded = deferSceneLoading(this);
    this.detailCleanup = mountFlowerDetail(flower, {
      character, skills, onReady: loaded,
      layoutId: SCENE_KEYS.CHARACTER_DETAIL, owned: true, testMode: false, unknownUrl: flower.url,
      backLabel: `‹ ${this.returnLabel}`,
      onClose: () => transitionWithLoading(this, this.returnScene, this.returnData),
      onContract: () => {},
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.detailCleanup?.();this.detailCleanup = undefined; });
  }
}
