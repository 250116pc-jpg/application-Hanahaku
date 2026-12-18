import { readPhpResponse } from '../auth/PhpResponse';
import maleAttack2 from '../assets/characters/1001/sprites/combo-2-distinct.png';
import maleAttack3 from '../assets/characters/1001/sprites/combo-3-distinct.png';
import maleAttack from '../assets/characters/1001/sprites/attack-heavy-down.png';
import maleDashAttack from '../assets/characters/1001/sprites/dashAttack-polished.png';
import maleDeath from '../assets/characters/1001/sprites/death-polished.png';
import maleDefend from '../assets/characters/1001/sprites/defend-polished.png';
import maleDownwardAttack from '../assets/characters/1001/sprites/downwardAttack-polished.png';
import maleDrink from '../assets/characters/1001/sprites/drink-polished.png';
import maleDuckingAttack from '../assets/characters/1001/sprites/duckingAttack-polished.png';
import maleFall from '../assets/characters/1001/sprites/fall-polished.png';
import maleHurt from '../assets/characters/1001/sprites/hurt-polished.png';
import maleIdle from '../assets/characters/1001/sprites/idle-polished.png';
import maleJump from '../assets/characters/1001/sprites/jump-polished.png';
import maleLand from '../assets/characters/1001/sprites/land-polished.png';
import maleRun from '../assets/characters/1001/sprites/run-polished.png';
import maleSkill from '../assets/characters/1001/sprites/skill-polished.png';
import maleWin from '../assets/characters/1001/sprites/win-polished.png';
import femaleIdle from '../assets/characters/player/heroine/portrait-grounded/idle.png';
import femaleRun from '../assets/characters/player/heroine/portrait-grounded/run-stride.png';
import femaleJump from '../assets/characters/player/heroine/portrait-grounded/jump.png';
import femaleFall from '../assets/characters/player/heroine/portrait-grounded/fall.png';
import femaleLand from '../assets/characters/player/heroine/portrait-grounded/land.png';
import femaleAttack from '../assets/characters/player/heroine/portrait-grounded/attack.png';
import femaleAttack2 from '../assets/characters/player/heroine/portrait-grounded/attack2.png';
import femaleAttack3 from '../assets/characters/player/heroine/portrait-grounded/attack3.png';
import femaleSkill from '../assets/characters/player/heroine/portrait-grounded/skill.png';
import femaleDefend from '../assets/characters/player/heroine/portrait-grounded/defend.png';
import femaleDeath from '../assets/characters/player/heroine/portrait-grounded/death.png';
import femaleDrink from '../assets/characters/player/heroine/portrait-grounded/drink.png';
import femaleHurt from '../assets/characters/player/heroine/portrait-grounded/hurt.png';
import femaleWin from '../assets/characters/player/heroine/portrait-grounded/win.png';
import femaleDashAttack from '../assets/characters/player/heroine/portrait-grounded/dashAttack.png';
import femaleDuckingAttack from '../assets/characters/player/heroine/portrait-grounded/duckingAttack.png';
import femaleDownwardAttack from '../assets/characters/player/heroine/portrait-grounded/downwardAttack.png';
import { getPhpBaseUrl } from '../auth/PhpBaseUrl';

export type PlayerCharacter = 'male' | 'female';
export type PlayerAnimationName =
  | 'idle' | 'run' | 'jump' | 'fall' | 'land' | 'attack' | 'skill'
  | 'defend' | 'death' | 'drink' | 'hurt' | 'win' | 'attack2'
  | 'airAttack' | 'attack3' | 'dashAttack' | 'downwardAttack' | 'duckingAttack';

export interface PlayerAnimationData {
  readonly image: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly frameCount: number;
  readonly frameRate: number;
}

type PlayerAnimationSet = Record<PlayerAnimationName, PlayerAnimationData>;

const maleAnimations: PlayerAnimationSet = {
  airAttack: { image: maleAttack, frameWidth: 384, frameHeight: 128, frameCount: 10, frameRate: 20 },
  idle: { image: maleIdle, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 8 },
  run: { image: maleRun, frameWidth: 384, frameHeight: 128, frameCount: 8, frameRate: 11 },
  jump: { image: maleJump, frameWidth: 384, frameHeight: 128, frameCount: 4, frameRate: 10 },
  fall: { image: maleFall, frameWidth: 384, frameHeight: 128, frameCount: 2, frameRate: 8 },
  land: { image: maleLand, frameWidth: 384, frameHeight: 128, frameCount: 4, frameRate: 12 },
  attack: { image: maleAttack, frameWidth: 384, frameHeight: 128, frameCount: 10, frameRate: 16 },
  skill: { image: maleSkill, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 12 },
  defend: { image: maleDefend, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 8 },
  death: { image: maleDeath, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 8 },
  drink: { image: maleDrink, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 10 },
  hurt: { image: maleHurt, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 12 },
  win: { image: maleWin, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 8 },
  attack2: { image: maleAttack2, frameWidth: 384, frameHeight: 128, frameCount: 8, frameRate: 16 },
  attack3: { image: maleAttack3, frameWidth: 384, frameHeight: 128, frameCount: 8, frameRate: 14 },
  dashAttack: { image: maleDashAttack, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 12 },
  downwardAttack: { image: maleDownwardAttack, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 12 },
  duckingAttack: { image: maleDuckingAttack, frameWidth: 384, frameHeight: 128, frameCount: 6, frameRate: 12 },
};

const femaleAnimations: PlayerAnimationSet = {
  idle: { ...maleAnimations.idle, image: femaleIdle },
  run: { ...maleAnimations.run, image: femaleRun, frameRate: 13 },
  jump: { ...maleAnimations.jump, image: femaleJump },
  fall: { ...maleAnimations.fall, image: femaleFall },
  land: { ...maleAnimations.land, image: femaleLand },
  attack: { ...maleAnimations.attack, image: femaleAttack },
  attack2: { ...maleAnimations.attack2, image: femaleAttack2 },
  attack3: { ...maleAnimations.attack3, image: femaleAttack3 },
  // Both characters reuse their first ground-swing artwork in the air.
  airAttack: { ...maleAnimations.airAttack, image: femaleAttack },
  skill: { ...maleAnimations.skill, image: femaleSkill },
  defend: { ...maleAnimations.defend, image: femaleDefend },
  death: { ...maleAnimations.death, image: femaleDeath },
  drink: { ...maleAnimations.drink, image: femaleDrink },
  hurt: { ...maleAnimations.hurt, image: femaleHurt },
  win: { ...maleAnimations.win, image: femaleWin },
  dashAttack: { ...maleAnimations.dashAttack, image: femaleDashAttack },
  duckingAttack: { ...maleAnimations.duckingAttack, image: femaleDuckingAttack },
  downwardAttack: { ...maleAnimations.downwardAttack, image: femaleDownwardAttack },
};

let selectedCharacter: PlayerCharacter = 'male';

export function getPlayerAnimation(name: PlayerAnimationName): PlayerAnimationData {
  return (selectedCharacter === 'female' ? femaleAnimations : maleAnimations)[name];
}

export function getPlayerAttackTiming(step = 0): { impactFrame: number; range: number } {
  return { impactFrame: step === 0 ? 7 : 5, range: 160 };
}

export function getSelectedPlayerCharacter(): PlayerCharacter {
  return selectedCharacter;
}

export async function loadGlobalPlayerCharacter(): Promise<void> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${getPhpBaseUrl()}/player-character.php`, { cache: 'no-store', signal: controller.signal });
    const result: unknown = await readPhpResponse<object>(response, 'startup');
    if (!response.ok || !result || typeof result !== 'object') {
      throw new Error('主人公の共通設定を読み込めませんでした。');
    }

    const data = result as { ok?: unknown; character?: unknown; error?: unknown };
    if (data.ok !== true || (data.character !== 'male' && data.character !== 'female')) {
      throw new Error(typeof data.error === 'string' ? data.error : '主人公の設定値が正しくありません。');
    }
    selectedCharacter = data.character;
  } catch (error) {
    console.warn('主人公の共通設定を取得できないため、男主人公を使用します。', error);
  } finally {
    window.clearTimeout(timeout);
  }
}
