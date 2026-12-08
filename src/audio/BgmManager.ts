/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250056、250116
 * 氏名：斎藤永聖、中村伊安
 * ================================== */
import { DEFAULT_AUDIO_SETTINGS } from './AudioDefaults'
import titleBgm from '../assets/audio/screens/Peritune_Zephyr_Fields_loop.mp3'
import homeBgm from '../assets/audio/PathOfAdventure/PeriTune_Harbor_Morning_loop.mp3'
import houseBgm from '../assets/audio/PathOfAdventure/auau.mp3'
import stageBgm from '../assets/audio/PathOfAdventure/Peritune_Ancient_Gust_loop.mp3'
import shopBgm from '../assets/audio/PathOfAdventure/PerituneMaterial_Harvest6_loop.mp3'
import encyclopediaBgm from '../assets/audio/PathOfAdventure/PerituneMaterial_Glimmering_Woods_loop.mp3'
import formationBgm from '../assets/audio/screens/Peritune_Gentle_Brew_loop.mp3'
import trainingBgm from '../assets/audio/screens/Peritune_Hanadoki.mp3'
import areaSelectBgm from '../assets/audio/screens/Peritune_Winds_Embrace_loop.mp3'
import stageSelectBgm from '../assets/audio/screens/PeriTune_Emerald_Hill_loop.mp3'
import streetsBgm from '../assets/audio/screens/Peritune_Sunlit_Cafe_loop.mp3'
import clickSe from '../assets/audio/PathOfAdventure/NoLoop/line.wav'
// CC0: artisticdude (Swishes Sound Pack).
import playerSwordSwing from '../assets/audio/player-sword-swing.wav'
import playerSwordHit from '../assets/audio/player-sword-hit.wav'
// げーむのおと「Energy Fade」 https://game-no-oto.com/category/fantasy
import enemyVanishSe from '../assets/audio/enemy-vanish-energy.mp3'
import playerDamage from '../assets/audio/player-damage.wav'
import gameOverSe from '../assets/audio/game-over.wav'
// CC0: Fupi (Win Jingle, winfretless.ogg).
import flowerContractDeclineSe from '../assets/audio/flower-contract-decline.mp3'
import flowerContractConfirmSe from '../assets/audio/flower-contract-confirm.mp3'
import stageClearSe from '../assets/audio/stage-clear.ogg'
// CC0: artisticdude (RPG Sound Pack, lighter cloth).
import playerJumpSe from '../assets/audio/player-jump.wav'
// Sound Effect Lab: grass running footsteps.
import playerRunStep1 from '../assets/audio/player-run-step-1.wav'
import playerRunStep2 from '../assets/audio/player-run-step-2.wav'
import playerRunStep3 from '../assets/audio/player-run-step-3.wav'
// CC0: StarNinjas (10 Impact/Shield Blocks, impact.2.ogg).
import playerGuardHitSe from '../assets/audio/player-guard-hit.ogg'
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 音声共通を定義する
 * ================================== */
const seAssets = import.meta.glob<string>('../assets/audio/se-lab/*.{mp3,wav}', { eager: true, query: '?url', import: 'default' })
export type UiSe = 'confirm' | 'select' | 'cancel' | 'open' | 'purchase' | 'error' | 'recover' | 'confirm-wood' | 'save-success' | 'load-complete' | 'page-turn' | 'house-door-open'
// Use ?se-confirm=wood to compare the wooden confirmation sound.
const lastUiSound = new WeakMap<Phaser.Game, number>()
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 操作に応じた効果音を再生する
 * ================================== */
export function playUiSe(scene: Phaser.Scene, kind: UiSe, volumeScale = 1): void {
  lastUiSound.set(scene.game, performance.now())
  resumeAudioFromGesture(scene)
  const selected = kind === 'confirm' && new URLSearchParams(location.search).get('se-confirm') === 'wood' ? 'confirm-wood' : kind
  playSe(scene, `ui-${selected}`, volumeScale)
}


/* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
 * 処理内容 : 音声共通を定義する
 * ================================== */
export const BGM_KEYS = {
  title: 'bgmTitle',
  home: 'bgmHome',
  house: 'bgmHouse',
  streets: 'bgmStreets',
  stage: 'bgmStage',
  shop: 'bgmShop',
  encyclopedia: 'bgmEncyclopedia',
  formation: 'bgmFormation',
  training: 'bgmTraining',
  areaSelect: 'bgmAreaSelect',
  stageSelect: 'bgmStageSelect'
} as const

const playerRunSteps = [playerRunStep1, playerRunStep2, playerRunStep3]
export const PLAYER_RUN_STEP_KEYS = playerRunSteps.map((_, index) => 'player-run-step-' + (index + 1))

const CLICK_SE_KEY = 'seClick'
const STORAGE_KEY = 'hanahakuAudioSettings'
const BGM_NORMALIZATION_PEAK = 0.95

export interface AudioSettings {
  bgmVolume: number
  seVolume: number
  voiceVolume: number
  isMuted: boolean
}

type AdjustableSound = Phaser.Sound.BaseSound & {
  setVolume: (value: number) => Phaser.Sound.BaseSound
}

type AudioState = {
  settings: AudioSettings
  currentKey: string | null
  currentSound: AdjustableSound | null
  currentNormalization: number
  bgmNormalizations: Map<string, number> | null
  pendingKey: string | null
  pendingClick: boolean
  unlockHooked: boolean
  installed: boolean
  voiceDucking: boolean
}

const states = new WeakMap<Phaser.Game, AudioState>()

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 音量を0〜1の範囲へ収め、不正な値は既定値に置き換える
 * ================================== */
function validVolume(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Phaser.Math.Clamp(value, 0, 1)
    : fallback
}

function stateFor(scene: Phaser.Scene): AudioState {
  /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
   * 処理内容 : 画面間で共有する音声状態を取得する
   * ================================== */
  const existing = states.get(scene.game)
  if (existing) return existing

  let saved: Partial<AudioSettings> = {}
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    saved = parsed && typeof parsed === 'object' ? parsed as Partial<AudioSettings> : {}
  } catch {
    // 保存領域を使えないブラウザでも既定値で続行する。
  }

  const state: AudioState = {
    settings: {
      bgmVolume: validVolume(saved.bgmVolume, DEFAULT_AUDIO_SETTINGS.bgmVolume),
      seVolume: validVolume(saved.seVolume, DEFAULT_AUDIO_SETTINGS.seVolume),
      voiceVolume: validVolume(saved.voiceVolume, DEFAULT_AUDIO_SETTINGS.voiceVolume),
      isMuted: typeof saved.isMuted === 'boolean' ? saved.isMuted : false
    },
    currentKey: null,
    currentSound: null,
    currentNormalization: 1,
    bgmNormalizations: null,
    pendingKey: null,
    pendingClick: false,
    unlockHooked: false,
    installed: false,
    voiceDucking: false
  }
  states.set(scene.game, state)
  scene.sound.mute = state.settings.isMuted
  return state
}

export function preloadAudio(scene: Phaser.Scene): void {
  // Trial audio from Lentikula, StarNinjas, artisticdude, and Sound Effect Lab.
  /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
   * 処理内容 : BGMと効果音を読み込む
   * ================================== */
  const skillAudio = import.meta.glob<string>('../assets/audio/skill-preview/*.{wav,ogg,mp3}', {
    eager: true, query: '?url', import: 'default',
  })
  for (const [path, url] of Object.entries(skillAudio)) {
    scene.load.audio(path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.')), url)
  }
  scene.load.audio(BGM_KEYS.title, titleBgm)
  scene.load.audio(BGM_KEYS.home, homeBgm)
  scene.load.audio(BGM_KEYS.house, houseBgm)
  scene.load.audio(BGM_KEYS.streets, streetsBgm)
  scene.load.audio(BGM_KEYS.stage, stageBgm)
  scene.load.audio(BGM_KEYS.shop, shopBgm)
  scene.load.audio(BGM_KEYS.encyclopedia, encyclopediaBgm)
  scene.load.audio(BGM_KEYS.formation, formationBgm)
  scene.load.audio(BGM_KEYS.training, trainingBgm)
  scene.load.audio(BGM_KEYS.areaSelect, areaSelectBgm)
  scene.load.audio(BGM_KEYS.stageSelect, stageSelectBgm)
  scene.load.audio(CLICK_SE_KEY, clickSe)
  scene.load.audio('player-sword-swing', playerSwordSwing)
  scene.load.audio('player-sword-hit', playerSwordHit)
  scene.load.audio('enemy-vanish', enemyVanishSe)
  scene.load.audio('player-damage', playerDamage)
  scene.load.audio('game-over', gameOverSe)
  scene.load.audio('stage-clear', stageClearSe)
  scene.load.audio('flower-contract-confirm', flowerContractConfirmSe)
  scene.load.audio('flower-contract-decline', flowerContractDeclineSe)
  scene.load.audio('player-jump', playerJumpSe)
  playerRunSteps.forEach((url, index) => scene.load.audio(PLAYER_RUN_STEP_KEYS[index], url))
  scene.load.audio('player-crouch', playerJumpSe)
  scene.load.audio('player-guard-hit', playerGuardHitSe)
  for (const [path, url] of Object.entries(seAssets)) {
    const name = path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.'))
    scene.load.audio(`ui-${name}`, url)
  }
}

/* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
 * 処理内容 : 現在の画面に対応するBGMキーを返す
 * ================================== */
function sceneBgmKey(scene: Phaser.Scene): string | null {
  if (scene.scene.key === 'TitleScene' || scene.scene.key === 'LoginScene') return BGM_KEYS.title
  if (scene.scene.key === 'StoryScene') return null
  // Overlays keep the BGM of the scene underneath, including paused battles.
  if (scene.scene.key === 'SettingsScene' || scene.scene.key === 'InventoryScene') return null
  // Contract and result scenes manage their own jingles.
  if (scene.scene.key === 'ContractScene' || scene.scene.key === 'StageResultScene') return null
  // 花の詳細は編成・育成・図鑑のどこから開いたかを保つ。
  if (scene.scene.key === 'CharacterDetailScene') return null
  if (scene.scene.key === 'FormScene') return BGM_KEYS.formation
  if (scene.scene.key === 'TrainingScene') return BGM_KEYS.training
  if (scene.scene.key === 'AreaSelectScene') return BGM_KEYS.areaSelect
  if (scene.scene.key === 'SelectStageScene') return BGM_KEYS.stageSelect
  if (scene.scene.key === 'StageScene') return BGM_KEYS.stage
  if (scene.scene.key === 'ShopScene') return BGM_KEYS.shop
  if (scene.scene.key === 'EncyclopediaScene') return BGM_KEYS.encyclopedia
  if (scene.scene.key === 'HomeScene' && scene.registry.get('home-town-area') === 'atelier') return BGM_KEYS.house
  if (scene.scene.key === 'HomeScene' && ['plaza', 'market', 'avenue', 'gate'].includes(scene.registry.get('home-town-area'))) return BGM_KEYS.streets
  return BGM_KEYS.home
}

// TitleSceneのcreateから一度だけ呼ぶ。ゲーム処理のSceneには変更を加えない。
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 音声設定と再生準備を初期化する
 * ================================== */
export function initializeAudio(scene: Phaser.Scene): void {
  const state = stateFor(scene)
  if (state.installed) return
  state.installed = true

  // DOM overlays do not emit Phaser input events. Resume inside a real gesture,
  // including the first tap after Safari has interrupted the audio context.
  const resumeOnGesture = (event: Event): void => {
    if (event.isTrusted) resumeAudioFromGesture(scene)
  }
  for (const event of ['pointerup', 'touchend', 'keydown']) {
    document.addEventListener(event, resumeOnGesture, { capture: true, passive: true })
  }
  scene.game.events.once(Phaser.Core.Events.DESTROY, () => {
    for (const event of ['pointerup', 'touchend', 'keydown']) {
      document.removeEventListener(event, resumeOnGesture, true)
    }
  })

  for (const target of scene.game.scene.scenes) {
    const restoreBgm = (): void => {
      const key = sceneBgmKey(target)
      if (target.scene.key === 'StoryScene') stopBgm(target)
      else if (key) playBgm(target, key)
    }
    // 編成から出撃選択へ戻るなど、再生成せずに起こす画面でも曲を戻す。
    target.events.on(Phaser.Scenes.Events.WAKE, restoreBgm)
    target.events.on(Phaser.Scenes.Events.RESUME, restoreBgm)
    target.events.on(Phaser.Scenes.Events.CREATE, () => {
      restoreBgm()

      target.input.on(Phaser.Input.Events.GAMEOBJECT_DOWN, (_pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.GameObject) => {
        const webAudio = target.sound as Phaser.Sound.WebAudioSoundManager
        const wasSuspended = !!webAudio.context && webAudio.context.state !== 'running'
        resumeAudioFromGesture(target)
        if (object.name === 'stage-attack' || object.name === 'stage-jump' || object.name === 'stage-guard' || object.name === 'stage-skill' || object.name === 'flower-contract-confirm' || object.name === 'flower-contract-decline') return
        if (target.sound.locked || wasSuspended) {
          state.pendingClick = true
          waitForUnlock(target, state)
        } else {
          // Scene handlers may play a more specific sound in this same gesture.
          queueMicrotask(() => {
            if (performance.now() - (lastUiSound.get(target.game) ?? -Infinity) > 50) playSe(target, CLICK_SE_KEY)
          })
        }
      })
    })
  }
}

// Only the playing level is reduced; the user's stored BGM percentage is unchanged.
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 設定音量と案内音声中の補正からBGM音量を求める
 * ================================== */
function bgmLevel(state: AudioState): number {
  return state.settings.bgmVolume * (state.voiceDucking ? 0.15 : 1)
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : BGM音源の音量を測定する
 * ================================== */
function measureBgmLevel(buffer: AudioBuffer): { rms: number; peak: number } {
  const stride = Math.max(1, Math.floor(buffer.sampleRate / 1000))
  let sumSquares = 0
  let sampleCount = 0
  let peak = 0

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel)
    for (let index = 0; index < samples.length; index++) {
      const sample = samples[index]
      peak = Math.max(peak, Math.abs(sample))
      if (index % stride === 0) {
        sumSquares += sample * sample
        sampleCount++
      }
    }
  }

  return { rms: Math.sqrt(sumSquares / sampleCount), peak }
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : BGMの音量補正値を計算する
 * ================================== */
function getBgmNormalization(scene: Phaser.Scene, state: AudioState, key: string): number {
  if (!state.bgmNormalizations) {
    const levels: { key: string; rms: number; peak: number }[] = []
    for (const bgmKey of Object.values(BGM_KEYS)) {
      if (!scene.cache.audio.exists(bgmKey)) return 1
      const sound = scene.sound.add(bgmKey)
      if (!(sound instanceof Phaser.Sound.WebAudioSound)) {
        sound.destroy()
        return 1
      }
      const level = measureBgmLevel(sound.audioBuffer)
      sound.destroy()
      if (!Number.isFinite(level.rms) || level.rms <= 0 || !Number.isFinite(level.peak) || level.peak <= 0) return 1
      levels.push({ key: bgmKey, ...level })
    }

    const targetRms = Math.min(...levels.map(({ rms, peak }) => rms * BGM_NORMALIZATION_PEAK / peak))
    state.bgmNormalizations = new Map(levels.map(({ key: bgmKey, rms }) => [bgmKey, targetRms / rms]))
  }
  return state.bgmNormalizations.get(key) ?? 1
}

/* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
 * 処理内容 : 案内音声に合わせてBGM音量を調整する
 * ================================== */
export function setVoiceDucking(scene: Phaser.Scene, active: boolean): void {
  const state = stateFor(scene)
  state.voiceDucking = active
  state.currentSound?.setVolume(bgmLevel(state) * state.currentNormalization)
}

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 現在の音量・ミュート設定のコピーを返す
 * ================================== */
export function loadAudioSettings(scene: Phaser.Scene): AudioSettings {
  return { ...stateFor(scene).settings }
}

/* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
 * 処理内容 : 音量とミュート設定を適用する
 * ================================== */
export function applyAudioSettings(scene: Phaser.Scene, next: AudioSettings): void {
  const state = stateFor(scene)
  state.settings = {
    bgmVolume: validVolume(next.bgmVolume, DEFAULT_AUDIO_SETTINGS.bgmVolume),
    seVolume: validVolume(next.seVolume, DEFAULT_AUDIO_SETTINGS.seVolume),
    voiceVolume: validVolume(next.voiceVolume, DEFAULT_AUDIO_SETTINGS.voiceVolume),
    isMuted: Boolean(next.isMuted)
  }
  scene.sound.mute = state.settings.isMuted
  state.currentSound?.setVolume(bgmLevel(state) * state.currentNormalization)
  scene.registry.set('bgmVolume', state.settings.bgmVolume)
  scene.registry.set('seVolume', state.settings.seVolume)
  scene.registry.set('voiceVolume', state.settings.voiceVolume)
  scene.registry.set('isMuted', state.settings.isMuted)
}

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 音声設定を適用してブラウザへ保存する
 * ================================== */
export function saveAudioSettings(scene: Phaser.Scene, next: AudioSettings): void {
  applyAudioSettings(scene, next)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stateFor(scene).settings))
  } catch {
    // 保存不可でもゲーム中の音量は維持する。
  }
}

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 再生許可後に待機中のBGMとクリック音を再生する
 * ================================== */
function playPending(scene: Phaser.Scene, state: AudioState): void {
  if (scene.sound.locked) return
  if (state.pendingKey) playBgm(scene, state.pendingKey)
  if (state.pendingClick) {
    state.pendingClick = false
    playSe(scene, CLICK_SE_KEY)
  }
}

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : ユーザー操作による音声再生の許可を待つ
 * ================================== */
function waitForUnlock(scene: Phaser.Scene, state: AudioState): void {
  if (state.unlockHooked) return
  state.unlockHooked = true
  scene.sound.once('unlocked', () => {
    state.unlockHooked = false
    playPending(scene, state)
  })
}

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : ユーザー操作を受けて音声を再開し、待機中の音を再生する
 * ================================== */
export function resumeAudioFromGesture(scene: Phaser.Scene): void {
  const state = stateFor(scene)
  const webAudio = scene.sound as Phaser.Sound.WebAudioSoundManager
  if (webAudio.context && webAudio.context.state !== 'running' && webAudio.context.state !== 'closed') {
    void webAudio.context.resume().then(() => playPending(scene, state)).catch(() => {
      // 次のタップまたはPhaserのunlockedイベントで再試行する。
    })
  } else {
    playPending(scene, state)
  }
}

/* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
 * 処理内容 : BGMを停止する
 * ================================== */
export function stopBgm(scene: Phaser.Scene): void {
  const state = stateFor(scene)
  state.pendingKey = null
  state.currentSound?.stop()
  state.currentSound?.destroy()
  state.currentSound = null
  state.currentKey = null
  state.currentNormalization = 1
}

export function playBgm(scene: Phaser.Scene, key: string): void {
  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 画面に対応するBGMを再生する
   * ================================== */
  const state = stateFor(scene)
  state.pendingKey = key
  if (!scene.cache.audio.exists(key)) {
    console.error(`BGMの読み込みに失敗しました: ${key}`)
    return
  }
  if (state.currentKey === key && state.currentSound?.isPlaying) {
    state.pendingKey = null
    return
  }

  // 旧曲を先に止めて、BGMが重ならないようにする。
  stopBgm(scene)
  state.pendingKey = key

  /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
   * 処理内容 : 画面のBGM・効果音と音声設定を準備する
   * ================================== */
  if (scene.sound.locked) {
    waitForUnlock(scene, state)
    return
  }

  const normalization = getBgmNormalization(scene, state, key)
  const sound = scene.sound.add(key, {
    loop: true,
    volume: bgmLevel(state) * normalization
  }) as AdjustableSound
  if (sound.play()) {
    state.currentSound = sound
    state.currentKey = key
    state.currentNormalization = normalization
    state.pendingKey = null
  } else {
    sound.destroy()
    waitForUnlock(scene, state)
  }
}

// 既存のスタートボタンからの呼び出しを維持する。
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : タイトル画面用のBGMを開始する
 * ================================== */
export function startBgm(scene: Phaser.Scene): void {
  playBgm(scene, BGM_KEYS.title)
}

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 効果音を再生する
 * ================================== */
export function playSe(scene: Phaser.Scene, key: string, volumeScale = 1): void {
  if (!stateFor(scene).settings.isMuted && scene.cache.audio.exists(key)) {
    scene.sound.play(key, { volume: stateFor(scene).settings.seVolume * volumeScale })
  }
}

/** キーボード操作も共通の音量を使い、操作固有の効果音と重ねない。 */
export function playMenuClickIfSilent(scene: Phaser.Scene): void {
  queueMicrotask(() => {
    if (performance.now() - (lastUiSound.get(scene.game) ?? -Infinity) > 50) playSe(scene, CLICK_SE_KEY)
  })
}
