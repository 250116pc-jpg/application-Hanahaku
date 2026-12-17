import { mobileTouch } from '../display/MobileViewport';
import { preloadAudio } from '../audio/BgmManager';
import bedImage from '../assets/stage/town/atelier-bed.png'
import { townSceneryAssets } from './HomeScene/townScenery'
import { getCachedStageProgress, heroLevel, loadStageProgress, STAGE_PROGRESSION } from './stage/StageProgress'
import { createTownAtmosphere, createTownDestinationMarker } from './HomeScene/townAtmosphere'
import { createTownEvents, preloadTownEvents } from './HomeScene/townEvents'
import { homeAdventureObjective } from '../utils/ui/adventure-guide'
import { VirtualPad } from './stage/VirtualPad'
import { registerGui } from '../utils/ui/layout'
import { TOWN_ZOOM } from './HomeScene/townScale'
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import { createSceneFade } from '../utils/ui/scene-fade'
import Phaser from 'phaser'

import { loadCharacterAnimation, createCharacterSprite, playPlayerMovement } from '../animation/animation'
import { homeAnimationData, homeAttackCombos, homeAnimationNames, homeClickActions, type HomeAttackName } from '../animation/homeAnimationData'

import { createButton, createHomeButtonImage } from './HomeScene/buttons'
import { applySmoothDisplay, smoothText } from '../utils/ui/display-quality'
import { createVillage, setupVillageScroll } from './HomeScene/village'
import { getTownArea, townAreas, townArrivalX, type TownAreaId, type TownMapDestination, type VillageStop, type TownExit } from './HomeScene/townAreas'
import { createTownMap, preloadTownMap } from './HomeScene/townMap'
//debug機能
import { showDebugSceneName } from '../debug';

//--------------------------------------------------------------



export class HomeScene extends Phaser.Scene {
  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : 状態・能力値・操作対象を保持する
   * ================================== */
  private townPad?: VirtualPad
  private navigate!: (destination: string) => void


  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 初期状態と画面キーを設定する
   * ================================== */
  constructor() {
    super('HomeScene')
  }

  /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
   * 処理内容 : 使用する画像・音声を読み込む
   * ================================== */
  preload(): void {
    preloadAudio(this);
    preloadTownMap(this)
    preloadTownEvents(this)
    this.load.image('town-bed', bedImage)
    Object.entries(townSceneryAssets).forEach(([id, url]) => this.load.image('town-scenery-' + id, url))

    // ホーム専用データに登録された画像を読み込む（共通の戦闘データは変更しない）。
    homeAnimationNames.forEach(action => {
      loadCharacterAnimation(this, 'home-player-' + action, homeAnimationData[action])
    })

  }

  create(): void {
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 入力を有効にし、町の現在エリアと位置の保存先を取得する
     * ================================== */
    this.input.enabled = true
    // 画像のドット用フィルターは保ち、縮小表示される文字を読みやすくする。
    applySmoothDisplay(this, [])
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextDisplay, this)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextDisplay, this)
    })
    this.navigate = createSceneFade(this)
    showDebugSceneName(this);

    const area = getTownArea(this.registry.get('home-town-area'))
    this.registry.set('home-town-area', area.id)
    this.registry.set('home-town-map-open', false)
    const positionKey = 'home-town-x-' + area.id
    let mapOpen = false
    let eventOpen = false
    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 画面サイズから配置の拡大率を計算する
     * ================================== */
    const width = this.scale.width
    const height = this.scale.height
    const scaleX = width / 1280
    const scaleY = height / 720
    const townScaleX = scaleX * TOWN_ZOOM

    createTownAtmosphere(this, area.id)

    // UI用のコンテナ
    const ui = this.add.container(0, 0).setScrollFactor(0).setDepth(40)

    // 町での次の行き先を常に示す。街マップを開いている間は隠す。
    const goalPanel = this.add.container(24 * scaleX, 20 * scaleY).setName('home-objective').setScrollFactor(0).setDepth(45)
    const goalBg = this.add.rectangle(0, 0, 400, 72, 0x14253a, .98).setOrigin(0).setStrokeStyle(2, 0xd8b878)
    const goalTitle = this.add.text(16, 8, '次の目標', { fontFamily: '"Yu Gothic", "Meiryo", sans-serif', fontSize: '16px', color: '#f4d595', fontStyle: 'bold' })
    const expTrack = this.add.rectangle(16, 64, 368, 10, 0x31465a).setOrigin(0)
    const expFill = this.add.rectangle(16, 64, 368, 10, 0x82d9aa).setOrigin(0).setName('hero-exp-fill')
    const expText = this.add.text(384, 38, '', {
      fontFamily: '"Yu Gothic", "Meiryo", sans-serif', fontSize: '16px', color: '#eef9f1', fontStyle: 'bold',
    }).setOrigin(1, 0)
    const areaTitle = this.add.text(16, 8, area.name, {
      fontFamily: '"Yu Gothic", "Meiryo", sans-serif', fontSize: '18px', color: '#fff8e8', fontStyle: 'bold',
    })
    goalTitle.setY(38)
    const goalText = this.add.text(16, 87, homeAdventureObjective(area.id), {
      fontFamily: '"Yu Gothic", "Meiryo", sans-serif', fontSize: '18px', color: '#fff8e8', fontStyle: 'bold', wordWrap: { width: 368 },
    })
    goalPanel.add([goalBg, areaTitle, goalTitle, expText, expTrack, expFill, goalText])
    goalPanel.setScale(Math.min(scaleX, scaleY))
    registerGui(this, goalPanel)
    const updateHeroLevel = (): void => {
      const { heroExperience: exp, heroExperienceTotal } = getCachedStageProgress()
      const total = Math.max(heroLevel(exp) * 100, heroExperienceTotal ?? STAGE_PROGRESSION.length * 100)
      goalTitle.setText('主人公 Lv.' + heroLevel(exp))
      expText.setText(`累計 ${exp} / ${total} EXP`)
      expFill.setScale(Phaser.Math.Clamp(exp / total, 0, 1), 1).setVisible(exp > 0)
    }
    updateHeroLevel()
    window.addEventListener('hanahaku-progress-sync', updateHeroLevel)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener('hanahaku-progress-sync', updateHeroLevel))
    void loadStageProgress()
    const updateGoal = (): void => {
      const text = homeAdventureObjective(area.id)
      if (goalText.text !== text) goalText.setText(text)
      goalBg.setSize(400, Math.ceil(goalText.y + goalText.height + 12))
    }
    updateGoal()
    this.events.on(Phaser.Scenes.Events.UPDATE, updateGoal)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.UPDATE, updateGoal))

    // 2. 左側の主人公。速度と繰り返し回数はhomeAnimationData.tsで設定する。
    /* === [ 担当 : 250082 武田優人 ] ===
     * 処理内容 : ホーム専用の主人公アニメーションを登録する
     * ================================== */
    homeAnimationNames.forEach(action => {
      const key = 'home-player-' + action
      const data = homeAnimationData[action]
      // 共通定義に余分なコマ数があっても、実画像の範囲内に収める。
      const frameCount = Math.min(data.frameCount, this.textures.get(key).frameTotal - 1)
      if (!this.anims.exists(key)) {
        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers(key, { start: 0, end: frameCount - 1 }),
          frameRate: data.frameRate,
          repeat: data.repeat,
          yoyo: 'yoyo' in data && data.yoyo === true
        })
      }
    })
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 保存位置に主人公を配置し、タッチ範囲と待機動作を設定する
     * ================================== */
    const savedX = Phaser.Math.Clamp(this.registry.get(positionKey) ?? area.spawn, area.walkBounds?.min ?? 32, area.walkBounds?.max ?? area.width - 32)
    const player = createCharacterSprite(this, savedX * townScaleX, 568 * scaleY, 'home-player-idle', 'home-player-idle')
    player.setName('town-player')
    const characterScale = area.id === 'atelier' ? 1.46 : 1.3
    player.setOrigin(.5, 1).setScale(characterScale * Math.min(scaleX, scaleY) * TOWN_ZOOM * (mobileTouch() ? 1.18 : 1)).setDepth(10)
    // 主人公は建物と道より手前に描画する。
    // スプライトシートの余白が、建物や看板のタッチを遮らないようにする。
    player.setInteractive({
      hitArea: new Phaser.Geom.Rectangle(player.width / 2 - 31, 27, 62, 101),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true,
    })
    // 動作中は連打を受け付けず、完了後に位置・向き・待機を復元する。
    let isActing = false
    let travelling = false
    // 何も押されていない待機が8〜15秒続いたらピースする。クリック動作中は割り込まない。
    let nextPeaceAt = 0
    const resetIdleTime = (): void => {
      nextPeaceAt = this.time.now + Phaser.Math.Between(8000, 15000)
    }
    resetIdleTime()
    // 移動を優先する。中断した演出の着地・コンボ・位置復元を後から実行させない。
    const cancelEmote = (): void => {
      if (!isActing) return
      this.tweens.killTweensOf(player)
      homeAnimationNames.forEach(action => player.removeAllListeners(Phaser.Animations.Events.ANIMATION_COMPLETE_KEY + 'home-player-' + action))
      player.anims.stop()
      player.anims.timeScale = 1
      player.setY(568 * scaleY)
      isActing = false
      playPlayerMovement(player, 'home-player-', 'idle')
      resetIdleTime()
    }
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 無操作時のピース動作と入力による待機時間リセットを設定する
     * ================================== */
    this.input.on('pointerdown', resetIdleTime)
    const peaceTimer = this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        if (eventOpen || mapOpen || travelling || isActing || document.hidden || this.time.now < nextPeaceAt) return
        if (player.anims.currentAnim?.key !== 'home-player-idle') return
        isActing = true
        const originalFlipX = player.flipX
        player.setFlipX(false)
        player.once(Phaser.Animations.Events.ANIMATION_COMPLETE_KEY + 'home-player-win', () => {
          player.setFlipX(originalFlipX).play('home-player-idle')
          isActing = false
          resetIdleTime()
        })
        player.play('home-player-win')
      }
    })
    // ホームを離れたらタイマーと入力監視を解除する。
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 主人公タッチ時の移動・ジャンプ・攻撃演出と後片付けを設定する
     * ================================== */
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      peaceTimer.remove(false)
      this.input.off('pointerdown', resetIdleTime)
    })
    player.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (eventOpen || mapOpen || travelling || isActing || pointer.getDistance() >= 10) return
      isActing = true
      const action = Phaser.Utils.Array.GetRandom([...homeClickActions])
      const startX = player.x
      const startY = player.y
      const startFlipX = player.flipX
      const finish = (): void => {
        player.setPosition(startX, startY).setFlipX(startFlipX)
        playPlayerMovement(player, 'home-player-', 'idle')
        isActing = false
        resetIdleTime()
      }
      if (action.kind === 'move') {
        player.setFlipX(false)
        playPlayerMovement(player, 'home-player-', 'run')
        this.tweens.add({
          targets: player, x: startX + 120, duration: 900, ease: 'Linear', yoyo: true,
          onYoyo: () => player.setFlipX(true), onComplete: finish
        })
      } else if (action.kind === 'jump') {
        player.play('home-player-jump')
        this.tweens.add({
          targets: player, y: startY - 80, duration: 400, ease: 'Quad.easeOut',
          onComplete: () => {
            player.play('home-player-fall')
            this.tweens.add({
              targets: player, y: startY, duration: 400, ease: 'Quad.easeIn',
              onComplete: () => {
                player.once(Phaser.Animations.Events.ANIMATION_COMPLETE_KEY + 'home-player-land', finish)
                player.play('home-player-land')
              }
            })
          }
        })
      } else {
        if (action.kind === 'attack') {
          this.playHomeAttack(player, action.attack, finish)
        } else {
          // 回転攻撃の着地を待ってから、コンボの次の攻撃へ進む。
          const combo = homeAttackCombos.find(item => item.key === action.comboKey)!
          let step = 0
          const playNext = (): void => {
            if (step >= combo.attacks.length) {
              finish()
              return
            }
            this.playHomeAttack(player, combo.attacks[step++], playNext, combo.frameRate)
          }
          playNext()
        }
      }
    })

    // 自由移動と建物への移動を同じ更新処理で扱う。キー操作で目的地を変更できる。
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 移動先と到着先の施設を保持し、目的地の表示を解除できるようにする
     * ================================== */
    let padAxis = 0
    let targetX: number | null = null
    let destination: VillageStop | null = null
    let entering = false
    let marker: Phaser.GameObjects.Container | undefined
    const clampX = (x: number): number => Phaser.Math.Clamp(x, (area.walkBounds?.min ?? 32) * townScaleX, (area.walkBounds?.max ?? area.width - 32) * townScaleX)
    const clearTarget = (): void => {
      targetX = null
      destination = null
      marker?.destroy()
      marker = undefined
    }
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 移動先を設定して施設への移動開始と案内を更新する
     * ================================== */
    const moveTo = (x: number, stop: VillageStop | null = null): void => {
      if (eventOpen || mapOpen || entering) return
      cancelEmote()
      clearTarget()
      targetX = clampX(x)
      destination = stop
      travelling = true
      resetIdleTime()
      status.setText(stop ? stop.label + 'へ移動中…（パッド・方向キーで中断）' : '')
      marker = createTownDestinationMarker(this, targetX, 572 * scaleY)
    }
    const { status, openDoor } = createVillage(this, area, (stop: VillageStop) => {
      if (eventOpen || mapOpen || entering) return
      moveTo(stop.door * townScaleX, stop)
    }, () => player.x)
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 方向キー・地面タッチによる自由移動を受け付ける
     * ================================== */
    status.setText('').setVisible(false)
    this.townPad = new VirtualPad(this, {
      setMoveDirection: (direction: number): void => {
        padAxis = direction
        if (direction) {
          cancelEmote()
          clearTarget()
          status.setText('')
          resetIdleTime()
        }
      },
    }, { y: height * .80, depth: 80,
      canUse: () => !eventOpen && !mapOpen && !entering && this.input.enabled && !document.hidden,
    })
    this.townPad.container.setName('town-virtual-pad')
    registerGui(this, this.townPad.container)

    const keys = this.input.keyboard?.addKeys({
      left: Phaser.Input.Keyboard.KeyCodes.LEFT, right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      a: Phaser.Input.Keyboard.KeyCodes.A, d: Phaser.Input.Keyboard.KeyCodes.D,
    }) as Record<'left' | 'right' | 'a' | 'd', Phaser.Input.Keyboard.Key> | undefined
    const groundTap = (pointer: Phaser.Input.Pointer, objects: Phaser.GameObjects.GameObject[]): void => {
      if (this.townPad?.isPadGesture(pointer) || eventOpen || mapOpen || objects.length || pointer.getDistance() >= 10 || pointer.y < 558 * scaleY || pointer.y > 640 * scaleY) return
      moveTo(this.cameras.main.getWorldPoint(pointer.x, pointer.y).x)
    }
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 主人公を目的地へ移動し、到着・向き・歩行表示と位置保存を更新する
     * ================================== */
    const movePlayer = (_time: number, delta: number): void => {
      const showPad = !eventOpen && !mapOpen && !entering && this.input.enabled && !document.hidden
      this.townPad?.setEnabled(showPad)
      if (!showPad) return
      const keyboardDirection = Number(!!(keys?.right.isDown || keys?.d.isDown)) - Number(!!(keys?.left.isDown || keys?.a.isDown))
      const direction = keyboardDirection || padAxis
      if (direction) cancelEmote()
      if (isActing) return
      const step = 310 * townScaleX * Math.min(delta, 50) / 1000
      const oldX = player.x
      if (direction) {
        clearTarget()
        status.setText('')
        player.x = clampX(player.x + direction * step)
      } else if (targetX !== null) {
        const distance = targetX - player.x
        player.x += Math.sign(distance) * Math.min(Math.abs(distance), step)
        if (Math.abs(targetX - player.x) < .01) {
          const arrived = destination
          clearTarget()
          if (arrived?.action === 'save') {
            townEvents.openSavePoint()
          } else if (arrived?.label === 'クエスト掲示板') {
            townEvents.openBoard()
          } else if (arrived?.notice) {
            status.setText(arrived.notice)
          } else if (arrived) {
            entering = true
            status.setText(arrived.label + 'に到着しました')
            const enter = (): void => {
              if (arrived.area) visitArea(arrived.area, area.id)
              else if (arrived.scene) this.navigate(arrived.scene)
            }
            if (openDoor && arrived.area === 'plaza') openDoor(enter)
            else this.time.delayedCall(180, enter)
          }
        }
      }
      travelling = player.x !== oldX || targetX !== null || entering
      if (player.x !== oldX) {
        player.setFlipX(player.x < oldX)
        if (!entering) playPlayerMovement(player, 'home-player-', 'run')
        this.registry.set(positionKey, player.x / townScaleX)
        resetIdleTime()
      }
      if (!travelling || entering) playPlayerMovement(player, 'home-player-', 'idle')
    }
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 画面外へフォーカスが移ったときに移動を中断する
     * ================================== */
    const blur = (): void => {
      if (entering || isActing) return
      clearTarget()
      travelling = false
      Object.values(keys ?? {}).forEach(key => key.reset())
      playPlayerMovement(player, 'home-player-', 'idle')
    }
    this.input.on('pointerup', groundTap)
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 移動更新と入力監視を登録し、終了時に解除する
     * ================================== */
    const softenRunPose = (_time: number, delta: number): void => {
      // A slight counter-rotation around the feet softens the running lean.
      const running = player.anims.currentAnim?.key === 'home-player-run'
      const target = running ? (player.flipX ? 4 : -4) : 0
      player.setAngle(Phaser.Math.Linear(player.angle, target, 1 - Math.exp(-delta / 65)))
    }
    this.events.on(Phaser.Scenes.Events.UPDATE, movePlayer)
    this.events.on(Phaser.Scenes.Events.UPDATE, softenRunPose)
    this.game.events.on(Phaser.Core.Events.BLUR, blur)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerup', groundTap)
      this.events.off(Phaser.Scenes.Events.UPDATE, movePlayer)
      this.events.off(Phaser.Scenes.Events.UPDATE, softenRunPose)
      this.game.events.off(Phaser.Core.Events.BLUR, blur)
      Object.values(keys ?? {}).forEach(key => this.input.keyboard?.removeKey(key, true))
    })
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 移動先エリアと出現位置を保存し、主人公を配置・画面を切り替える
     * ================================== */
    const visitArea = (id: TownAreaId, fromArea?: TownAreaId, position?: number): void => {
      const spawnX = Phaser.Math.Clamp(position ?? townArrivalX(id, fromArea), 32, townAreas[id].width - 32)
      this.registry.set('home-town-area', id)
      this.registry.set('home-town-x-' + id, spawnX)
      if (id === area.id) {
        player.setPosition(spawnX * townScaleX, 568 * scaleY).play('home-player-idle', true)
        this.cameras.main.scrollX = Phaser.Math.Clamp(
          player.x - width / 2,
          0,
          Math.max(0, area.width * townScaleX - width)
        )
        return
      }
      this.navigate('HomeScene')
    }
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 町マップで選んだエリア・施設へ移動する
     * ================================== */
    const visitMapDestination = (id: TownAreaId, destination: TownMapDestination): void => {
      if (destination.area) visitArea(destination.area, id, destination.x)
      else if (destination.scene) {
        this.registry.set('home-town-x-' + id, destination.x ?? townAreas[id].spawn)
        this.registry.set('home-town-area', id)
        this.navigate(destination.scene)
      }
    }
    // Edge travel is explicit: reaching an edge reveals a button; it never warps automatically.
    let edgeExit: TownExit | undefined
    const edgePanel = this.add.container(width / 2, 610 * scaleY).setName('town-edge-prompt').setScrollFactor(0).setVisible(false)
    const edgeButton = createHomeButtonImage(this, 0, 0, 350 * scaleX, 72 * scaleY)
      .setInteractive({ useHandCursor: true }).setName('town-edge-travel').setScrollFactor(0)
    edgeButton.on('pointerover', () => edgeButton.setTint(0xffe4b5))
    edgeButton.on('pointerout', () => edgeButton.clearTint())
    const edgeCaption = this.add.text(0, 0, '', { fontFamily: '"Yu Gothic", sans-serif', fontSize: '23px', color: '#fff2d2' }).setOrigin(.5).setScrollFactor(0)
    edgePanel.add([edgeButton, edgeCaption])
    ui.add(edgePanel)
    const takeExit = (): void => {
      if (!edgeExit || !edgePanel.visible || mapOpen || entering || isActing || !this.input.enabled) return
      const exit = edgeExit
      if (openDoor && exit.area === 'plaza' && area.walkBounds) {
        Object.values(keys ?? {}).forEach(key => key.reset())
        const x = area.walkBounds.max
        moveTo(x * townScaleX, { ...exit, x, door: x, key: '', width: 140 })
        return
      }
      entering = true
      clearTarget()
      travelling = false
      Object.values(keys ?? {}).forEach(key => key.reset())
      edgePanel.setVisible(false)
      if (exit.area) visitArea(exit.area, area.id)
      else if (exit.scene) this.navigate(exit.scene)
    }
    edgeButton.on('pointerup', (pointer: Phaser.Input.Pointer) => { if (pointer.getDistance() < 10) takeExit() })
    const confirmExit = (event: KeyboardEvent): void => { if (!event.repeat) takeExit() }
    this.input.keyboard?.on('keydown-E', confirmExit)
    const updateExit = (): void => {
      const side = player.x <= 110 * townScaleX ? 'left' : player.x >= (area.walkBounds ? area.walkBounds.max - 55 : area.width - 110) * townScaleX ? 'right' : area.exits.branch && Math.abs(player.x - area.width / 2 * townScaleX) <= 85 * townScaleX ? 'branch' : undefined
      edgeExit = side ? area.exits[side] : undefined
      const visible = !!edgeExit && !eventOpen && !mapOpen && !entering && !isActing && this.input.enabled
      edgePanel.setVisible(visible)
      edgeButton.input!.enabled = visible
      if (visible) {
        const caption = (side === 'left' ? '← ' : '') + edgeExit!.label + (side === 'right' ? ' →' : side === 'branch' ? ' ↑' : '') + '  [E]'
        if (edgeCaption.text !== caption) {
          edgeCaption.setText(caption)
          smoothText(edgeCaption)
        }
      }
    }
    this.events.on(Phaser.Scenes.Events.UPDATE, updateExit)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.UPDATE, updateExit)
      this.input.keyboard?.off('keydown-E', confirmExit)
    })
    let closeMap: (() => void) | undefined
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : 主人公の動作を中断して町マップを開閉する
     * ================================== */
    const toggleMap = (): void => {
      if (mapOpen) { closeMap?.(); return }
      if (eventOpen || entering || !this.input.enabled) return
      clearTarget()
      travelling = false
      cancelEmote()
      playPlayerMovement(player, 'home-player-', 'idle')
      Object.values(keys ?? {}).forEach(key => key.reset())
      mapOpen = true
      this.registry.set('home-town-map-open', true)
      goalPanel.setVisible(false)
      this.townPad?.setEnabled(false)
      edgePanel.setVisible(false)
      closeMap = createTownMap(this, area.id, visitMapDestination, () => {
        mapOpen = false
        this.registry.set('home-town-map-open', false)
        goalPanel.setVisible(true)
        this.townPad?.setEnabled(true)
        closeMap = undefined
        Object.values(keys ?? {}).forEach(key => key.reset())
        resetIdleTime()
        status.setText('')
      })
    }
    /* === [ 担当 : 250082 武田優人 / 250116 中村伊安 ] ===
     * 処理内容 : M・Escキーと町マップボタンを接続する
     * ================================== */
    const escapeMap = (): void => { if (mapOpen) closeMap?.() }
    const mapKey = (event: KeyboardEvent): void => { if (!event.repeat) toggleMap() }
    this.input.keyboard?.on('keydown-M', mapKey)
    this.input.keyboard?.on('keydown-ESC', escapeMap)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown-M', mapKey)
      this.input.keyboard?.off('keydown-ESC', escapeMap)
      this.registry.set('home-town-map-open', false)
    })
    const townEvents = createTownEvents(this, area.id, () => player.x, () => !eventOpen && !mapOpen && !entering && !isActing && this.input.enabled, open => {
      eventOpen = open
      ui.setVisible(!open)
      status.parentContainer?.setVisible(!open)
      goalPanel.setVisible(!open)
      edgePanel.setVisible(false)
      clearTarget()
      travelling = false
      padAxis = 0
      Object.values(keys ?? {}).forEach(key => key.reset())
      playPlayerMovement(player, 'home-player-', 'idle')
      this.townPad?.setEnabled(!open)
      resetIdleTime()
    })
    ui.add(createButton(this, 790 * scaleX, 65 * scaleY, 175, '街の手帳', townEvents.openJournal))
    setupVillageScroll(this, player, () => travelling, area.width, () => eventOpen || mapOpen || entering)
    /* === [ 担当 : 250116 中村伊安 ] ===
     * 処理内容 : 街マップ・設定のボタンを配置し、指定時に街マップを開く
     * ================================== */
    ui.add(createButton(this, 990 * scaleX, 65 * scaleY, 175, '街マップ', toggleMap))
    ui.add(createButton(this, 1180 * scaleX, 65 * scaleY, 140, '設定', () => {
      if (eventOpen || mapOpen || entering || this.scene.isActive('SettingsScene')) return
      blur()
      this.input.keyboard?.resetKeys()
      this.scene.launch('SettingsScene', { returnScene: 'HomeScene', resumeOnClose: true })
      this.scene.bringToTop('SettingsScene')
      this.scene.pause()
    }))
    ui.list.forEach(child => (child as Phaser.GameObjects.Container).setScrollFactor(0))
    if (this.registry.get('home-open-town-map') === true) {
      this.registry.set('home-open-town-map', false)
      toggleMap()
    }
  }

  // 街マップやNPC名も含め、ホーム内の文字だけを滑らかにする。
  private refreshTextDisplay(): void {
    // 画質を切り替えて戻った後も、文字の縮小補間を保つ。
    const canvas = this.game.canvas
    if (canvas.style.imageRendering !== 'auto') canvas.style.imageRendering = 'auto'
    const renderer = this.game.renderer
    const resolution = Math.max(2, window.devicePixelRatio || 1)
    const visit = (object: Phaser.GameObjects.GameObject): void => {
      if (object instanceof Phaser.GameObjects.Text) {
        const source = object.texture.source[0]
        const nearest = renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer
          ? source.glTexture && source.glTexture.magFilter !== renderer.gl.LINEAR
          : source.scaleMode !== Phaser.Textures.FilterMode.LINEAR
        // setText・setColorで描き直された文字も、描画前にフィルターを戻す。
        if (object.style.resolution < resolution || nearest) smoothText(object)
      } else if (object instanceof Phaser.GameObjects.Container) object.list.forEach(visit)
    }
    this.children.list.forEach(visit)
  }

  // 単発・コンボ共通。回転攻撃だけ上昇→落下→着地を追加する。
  /* === [ 担当 : 250082 武田優人 ] ===
   * 処理内容 : ホーム専用の攻撃アニメーションを再生する
   * ================================== */
  private playHomeAttack(
    player: Phaser.GameObjects.Sprite,
    attack: HomeAttackName,
    onComplete: () => void,
    frameRate = homeAnimationData[attack].frameRate
  ): void {
    const key = 'home-player-' + attack
    player.anims.timeScale = frameRate / homeAnimationData[attack].frameRate
    if (attack !== 'spinAttack') {
      player.once(Phaser.Animations.Events.ANIMATION_COMPLETE_KEY + key, () => {
        player.anims.timeScale = 1
        onComplete()
      })
      player.play(key)
      return
    }
    const groundY = player.y
    const spinHeight = 60 // 回転中に上がる高さ（px）
    const fallDuration = 700 // 回転後にゆっくり落ちる時間（ms）
    const frames = Math.min(homeAnimationData.spinAttack.frameCount, this.textures.get(key).frameTotal - 1)
    const rise = this.tweens.add({
      targets: player, y: groundY - spinHeight,
      duration: frames / frameRate * 1000, ease: 'Sine.easeOut'
    })
    player.once(Phaser.Animations.Events.ANIMATION_COMPLETE_KEY + key, () => {
      rise.stop()
      player.setY(groundY - spinHeight)
      player.anims.timeScale = 1
      player.play('home-player-fall')
      this.tweens.add({
        targets: player, y: groundY, duration: fallDuration, ease: 'Quad.easeIn',
        onComplete: () => {
          player.setY(groundY)
          player.once(Phaser.Animations.Events.ANIMATION_COMPLETE_KEY + 'home-player-land', onComplete)
          player.play('home-player-land')
        }
      })
    })
    player.play(key)
  }

}
