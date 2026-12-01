import { enableSceneUiLayout, syncGuiMask } from '../../utils/ui/layout';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import { trackSceneLoading } from '../../utils/ui/scene-loading';
import { recordShopVisit } from '../../display/PeopleJournal'
import { shopCatalog, requestShop } from './ShopApi'
import { createShopBackground } from './background'
import { createItemDetail } from './itemDetail'
import { createShopItemList, getMaxShopScroll, SHOP_LIST_BOUNDS } from './itemList'
import { enableShopScroll } from './scroll'
import { preloadShopAssets } from './assets'
import type { ShopItem } from './types'
import { PurchaseConfirm } from './PurchaseConfirm'
import { SCENE_KEYS } from '../sceneKeys';
import { BACK_BUTTON_POSITION, createTextButton } from '../../utils/ui'
import { navigateToTownOutdoor } from '../HomeScene/townMapNavigation'

//--------------------------------------------------------------

export class ShopScene extends Phaser.Scene {
  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 初期状態と画面キーを設定する
   * ================================== */
  constructor() {
    super({ key: SCENE_KEYS.SHOP })
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 使用する画像・音声を読み込む
   * ================================== */
  preload(): void {
    preloadShopAssets(this)
  }

  create(): void {
    enableSceneUiLayout(this);
    /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 商品一覧と店員・見出しを準備して訪問を記録する
     * ================================== */
    const shopItems: ShopItem[] = shopCatalog.map(item=>({...item,count:0}))
    const screenWidth = this.scale.width
    const screenHeight = this.scale.height

    createShopBackground(this, screenWidth, screenHeight)
    this.createShopkeeper()
    recordShopVisit()
    this.createHeader()
    this.createBackButton()

    this.createListPanel()
    /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 所持品・購入確認・購入後の表示更新を接続する
     * ================================== */
    const shopContainer = this.add.container(0, 0)
    const countLabels = new Map<number, Phaser.GameObjects.Text>()
    const status=this.add.text(960,30,'所持品を確認中…',{fontSize:'17px',color:'#ffedc0',wordWrap:{width:280}}).setDepth(100)
    let coin = 0
    let confirmation: PurchaseConfirm | null = null
    let ready=false
    let selected: ShopItem | undefined
    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
     * 処理内容 : 必要なデータを取得して画面へ反映する
     * ================================== */
    const applyState=(state: Awaited<ReturnType<typeof requestShop>>) => {
      coin = state.coin
      for(const item of shopItems){item.count=state.items[String(item.id)] ?? 0;countLabels.get(item.id)?.setText(`所持数  ${item.count}`)}
      status.setText(`所持コイン：${state.coin.toLocaleString()} G`)
      if(selected) itemDetail.show(selected)
    }
    const itemDetail = createItemDetail(this, async item => {
      if (!ready) { status.setText('ログイン・所持品の読み込みを確認してください'); return }
      if (confirmation) return
      confirmation = new PurchaseConfirm(this, item, coin, async quantity => {
        const state = await requestShop('buy', item.id, quantity)
        if (this.sys.isActive()) applyState(state)
      }, () => { confirmation = null })
    })
    trackSceneLoading(this, requestShop().then(state=>{if(this.sys.isActive()){ready=true;applyState(state)}}).catch(error=>{if(this.sys.isActive())status.setText(error instanceof Error?error.message:'読み込みに失敗しました')}))
    /* === [ 担当 : 250056 斎藤永聖 / 250116 中村伊安 ] ===
     * 処理内容 : 商品選択と一覧スクロールを接続する
     * ================================== */
    createShopItemList(
      this,
      shopContainer,
      shopItems,
      countLabels,
      item => { selected=item; itemDetail.show(item) }
    )
    this.applyItemListMask(shopContainer)
    const disposeScroll = enableShopScroll(this, shopContainer, getMaxShopScroll(shopItems.length))
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, disposeScroll)
    const firstItem = shopItems[0]
    if (firstItem) { selected=firstItem; itemDetail.show(firstItem) }
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 店員と会話表示を配置する
   * ================================== */
  private createShopkeeper(): void {
    const x = 1120
    const y = 393
    const lines = [
      'いらっしゃいませ！\n花の育成にぴったりの品をそろえています。',
      '気になる道具があれば、商品を選んでみてくださいね。',
      '今日もいい花が咲きますように。おすすめはこちらです！',
      '必要なものがあったら、いつでも声をかけてください。',
      '育て方に迷ったら、道具選びから始めてみましょう！',
    ]
    let lineIndex = Phaser.Math.Between(0, lines.length - 1)

    this.add.rectangle(x, y, 308, 566, 0x142433, 0.2)
    this.add.image(x, y, 'shopkeeper')
      .setDisplaySize(308, 566)
      .setDepth(2)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        lineIndex = (lineIndex + 1) % lines.length
        lineText.setText(wrapShopkeeperLine(lines[lineIndex]!))
      })
    const lineText = this.add.text(x, 530, wrapShopkeeperLine(lines[lineIndex]!), {
      fontFamily: '"UD Digi Kyokasho NP-R", "Yu Gothic", "Meiryo", sans-serif',
      fontSize: '18px',
      fixedWidth: 270,
      fixedHeight: 100,
      maxLines: 4,
      color: '#fff8e8',
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: 258 },
      stroke: '#30251f',
      strokeThickness: 5,
      shadow: { color: '#201a17', blur: 4, offsetX: 1, offsetY: 2, fill: true },
    }).setOrigin(0.5).setDepth(3)
    this.add.rectangle(x, 694, 220, 34, 0x193447, 0.9)
      .setStrokeStyle(1, 0xd8b36c, 0.9)
    this.add.text(x, 694, '花屋の店主', {
      fontFamily: '"UD Digi Kyokasho NP-R", "Yu Gothic", "Meiryo", sans-serif',
      fontSize: '17px',
      color: '#fff4d9',
      fontStyle: 'bold',
    }).setOrigin(0.5)
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 見出しと戻るボタンを配置する
   * ================================== */
  private createHeader(): void {
    this.add.text(490, 40, '花屋の道具店', {
      fontFamily: '"UD Digi Kyokasho NP-R", "Yu Gothic", "Meiryo", sans-serif',
      fontSize: '30px',
      color: '#fff4d9',
      fontStyle: 'bold',
      stroke: '#263b31',
      strokeThickness: 3,
    }).setOrigin(0.5)
    this.add.text(490, 78, '育成に役立つ品を取りそろえています', {
      fontFamily: '"UD Digi Kyokasho NP-R", "Yu Gothic", "Meiryo", sans-serif',
      fontSize: '16px',
      color: '#e3d4b6',
    }).setOrigin(0.5)
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 共通の戻るボタンを生成する
   * ================================== */
  private createBackButton(): void {
    createTextButton(this, BACK_BUTTON_POSITION.x, BACK_BUTTON_POSITION.y, '← 町の外へ', () => {
      navigateToTownOutdoor(this, 'market', 530)
    }, {
      fontSize: 19,
      bgColor: '#193447',
      hoverColor: '#304f63',
      downColor: '#142433',
      padding: { left: 17, right: 17, top: 10, bottom: 10 },
    }).setColor('#ffedc0').setDepth(1000)
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 商品一覧の表示枠を配置する
   * ================================== */
  private createListPanel(): void {
    const { x, width } = SHOP_LIST_BOUNDS
    this.add.text(x + 8, 145, '商品一覧', {
      fontFamily: '"UD Digi Kyokasho NP-R", "Yu Gothic", "Meiryo", sans-serif',
      fontSize: '24px',
      color: '#ffedc0',
      fontStyle: 'bold',
    }).setOrigin(0, 0.5)
    this.add.text(x + width - 6, 149, '商品を選んで詳細を確認', {
      fontFamily: '"UD Digi Kyokasho NP-R", "Yu Gothic", "Meiryo", sans-serif',
      fontSize: '14px',
      color: '#e3d4b6',
    }).setOrigin(1, 0.5)
  }

  /* === [ 担当 : 250116 中村伊安 ] ===
   * 処理内容 : 商品一覧を指定した表示枠の内側だけに描画する
   * ================================== */
  private applyItemListMask(shopContainer: Phaser.GameObjects.Container): void {
    const { x, y, width, height } = SHOP_LIST_BOUNDS
    const maskGraphics = this.make.graphics({})
    maskGraphics.fillRect(x, y, width, height)
    shopContainer.setMask(maskGraphics.createGeometryMask())
    syncGuiMask(this, maskGraphics)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => maskGraphics.destroy())
  }
}

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 店員のセリフを表示枠に合わせて改行する
 * ================================== */
function wrapShopkeeperLine(line: string): string {
  return line.replace(/([^\n]{14})(?=[^\n])/gu, '$1\n')
}
