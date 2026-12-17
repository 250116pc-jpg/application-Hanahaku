/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import { preloadAudio } from '../../audio/BgmManager';
import Phaser from 'phaser';
import { enableSceneUiLayout } from '../../utils/ui/layout';
import { createFittedContainer } from '../../utils/ui/fit-layout';
import { applySmoothDisplay, smoothText } from '../../utils/ui/display-quality';
import { trackSceneLoading } from '../../utils/ui/scene-loading';
import { recordShopVisit } from '../../display/PeopleJournal';
import { shopCatalog, requestShop } from './ShopApi';
import { createShopBackground } from './background';
import { createItemDetail } from './itemDetail';
import { createShopItemList, getMaxShopScroll, getVisibleShopItems, SHOP_FILTERS, SHOP_SORTS } from './itemList';
import type { ShopFilter, ShopSort } from './itemList';
import { enableShopScroll } from './scroll';
import { preloadShopAssets, SHOP_BACKGROUND_KEY } from './assets';
import { prepareShopTextures, shopButton, shopPanel, shopText, fitShopText } from './ui';
import type { ShopItem } from './types';
import { PurchaseConfirm } from './PurchaseConfirm';
import { SCENE_KEYS } from '../sceneKeys';
import { navigateToTownOutdoor } from '../HomeScene/townMapNavigation';

export class ShopScene extends Phaser.Scene {
  private root!: Phaser.GameObjects.Container;
  private list!: Phaser.GameObjects.Container;
  private detail!: ReturnType<typeof createItemDetail>;
  private scroll!: ReturnType<typeof enableShopScroll>;
  private summary!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private coinLabel!: Phaser.GameObjects.Text;
  private items: ShopItem[] = [];
  private selected: ShopItem | null = null;
  private filter: ShopFilter = 'all';
  private sort: ShopSort = 'standard';
  private coin = 0;
  private ready = false;
  private revision = 0;
  private confirmation: PurchaseConfirm | null = null;
  private closeOptions: (() => void) | null = null;

  constructor() { super({ key: SCENE_KEYS.SHOP }); }

  preload(): void {
    preloadAudio(this);
    preloadShopAssets(this);
  }

  /* 画面に入るたびに、ログイン中のユーザーの所持品を読み直す。
   * 前回の通信が遅れて届いても、新しい画面には反映しない。
   */
  create(): void {
    const revision = ++this.revision;
    this.ready = false;
    this.coin = 0;
    this.filter = 'all';
    this.sort = 'standard';
    this.selected = null;
    this.confirmation = null;
    this.closeOptions = null;
    this.items = shopCatalog.map(item => ({ ...item, count: 0 }));
    enableSceneUiLayout(this);
    prepareShopTextures(this, this.items);
    applySmoothDisplay(this, [SHOP_BACKGROUND_KEY, 'shopkeeper', 'shop-panel-ui', 'shop-card-ui',
      'shop-button', 'shop-primary', 'shop-ornament']);
    this.root = createFittedContainer(this);
    createShopBackground(this, this.root);
    this.createHeader();
    this.createShopkeeper();
    recordShopVisit();
    this.summary = shopText(this, this.root, 308, 222, '', 17, '#665038');
    this.list = this.add.container(0, 0);
    this.root.add(this.list);
    this.scroll = enableShopScroll(this, this.root, this.list, () => !this.closeOptions);
    this.detail = createItemDetail(this, this.root, () => this.ready && !this.closeOptions, item => this.openPurchase(item));
    this.refreshList(true);
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextDisplay, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      ++this.revision;
      this.ready = false;
      this.closeOptions?.();
      // 購入確認の後片付けはPurchaseConfirm自身のSHUTDOWN処理に任せる。
      this.scroll.dispose();
      this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.refreshTextDisplay, this);
    });
    trackSceneLoading(this, requestShop().then(state => {
      if (revision !== this.revision || !this.sys.isActive()) return;
      this.ready = true;
      this.status.setText('');
      this.applyState(state);
    }).catch(error => {
      if (revision !== this.revision || !this.sys.isActive()) return;
      this.status.setText(error instanceof Error ? error.message : '所持品を読み込めませんでした。');
    }));
  }

  private createHeader(): void {
    shopButton(this, this.root, 140, 52, 174, 44, '‹ 町の外へ', 'back',
      () => navigateToTownOutdoor(this, 'market', 530));
    shopButton(this, this.root, 316, 174, 144, 43, '絞り込み ▾', 'filter', () => {
      this.openOptions('filter');
    });
    shopButton(this, this.root, 478, 174, 146, 43, '並び替え ▾', 'sort', () => {
      this.openOptions('sort');
    });
    this.root.add(this.add.image(1092, 52, 'shop-button', 'wood').setDisplaySize(312, 44));
    this.root.add(this.add.circle(967, 52, 12, 0xdca23a).setStrokeStyle(2, 0xffdc7f));
    shopText(this, this.root, 967, 52, 'G', 15, '#704019');
    this.coinLabel = shopText(this, this.root, 1110, 52, '所持コイン：— G', 19, '#fff2d5');
    this.status = shopText(this, this.root, 640, 113, '所持品を確認中…', 15, '#fff2d5')
      .setAlign('center').setWordWrapWidth(1150, true);
  }

  /* 絞り込み・並び替えは一覧だけを更新し、選択中の商品は可能なら残す。
   * 条件に合う商品がなければ、詳細と購入操作を空の状態にする。
   */
  private refreshList(resetScroll = false): void {
    const visible = getVisibleShopItems(this.items, this.filter, this.sort);
    this.selected = visible.find(item => item.id === this.selected?.id) ?? visible[0] ?? null;
    createShopItemList(this, this.list, visible, this.selected?.id,
      pointer => !this.closeOptions && this.scroll.canSelect(pointer), item => this.selectItem(item));
    this.scroll.setMaxScroll(getMaxShopScroll(visible.length));
    if (resetScroll) this.scroll.reset();
    const filter = SHOP_FILTERS.find(option => option.id === this.filter)!.label;
    const sort = SHOP_SORTS.find(option => option.id === this.sort)!.label;
    this.summary.setText(`${filter} ・ ${sort}`);
    this.detail.show(this.selected);
  }

  private selectItem(item: ShopItem): void {
    this.selected = item;
    for (const child of this.list.list) {
      const card = child as Phaser.GameObjects.Container;
      const selection = card.getData('selection') as Phaser.GameObjects.Rectangle | undefined;
      selection?.setVisible(card.getData('shopItemId') === item.id);
    }
    this.detail.show(item);
  }

  private applyState(state: Awaited<ReturnType<typeof requestShop>>): void {
    this.coin = state.coin;
    this.coinLabel.setText(`所持コイン：${state.coin.toLocaleString()} G`);
    fitShopText(this.coinLabel, 236, 19);
    for (const item of this.items) item.count = state.items[String(item.id)] ?? 0;
    this.refreshList();
  }

  /* 確認画面の数量制限・二重送信防止は、既存の購入処理を使う。
   * 成功したレスポンスの所持品とコインで表示を更新する。
   */
  private openPurchase(item: ShopItem): void {
    if (!this.ready || this.confirmation) return;
    const revision = this.revision;
    this.confirmation = new PurchaseConfirm(this, item, this.coin, async quantity => {
      const state = await requestShop('buy', item.id, quantity);
      if (revision === this.revision && this.sys.isActive()) this.applyState(state);
    }, () => { this.confirmation = null; });
  }

  /* メニューは一つだけ開き、外側のタップとEscapeでも閉じられる。
   * 選択肢は共通のボタンを使い、キーボードからも選べるようにする。
   */
  private openOptions(kind: 'filter' | 'sort'): void {
    this.closeOptions?.();
    const overlay = this.add.container(0, 0);
    this.root.add(overlay);
    const blocker = this.add.zone(640, 360, 1280, 720).setInteractive();
    overlay.add(blocker);
    const options = kind === 'filter' ? SHOP_FILTERS : SHOP_SORTS;
    const x = kind === 'filter' ? 225 : 360;
    const y = 201;
    shopPanel(this, overlay, x, y, 226, options.length * 49 + 22);
    const close = () => {
      overlay.destroy();
      this.input.keyboard?.off('keydown-ESC', close);
      if (this.closeOptions === close) this.closeOptions = null;
      if (this.sys.isActive()) this.detail.show(this.selected);
    };
    this.closeOptions = close;
    blocker.on('pointerup', close);
    this.input.keyboard?.on('keydown-ESC', close);
    options.forEach((option, index) => {
      const selected = option.id === (kind === 'filter' ? this.filter : this.sort);
      shopButton(this, overlay, x + 113, y + 35 + index * 49, 202, 42, option.label,
        `${kind}.${option.id}`, () => {
          if (kind === 'filter') this.filter = option.id as ShopFilter;
          else this.sort = option.id as ShopSort;
          close();
          this.refreshList(true);
        }, selected);
    });
  }

  private createShopkeeper(): void {
    const lines = [
      'いらっしゃいませ！\n花の育成にぴったりの品をそろえています。',
      '気になる道具があれば、商品を選んでみてくださいね。',
      '今日もいい花が咲きますように。おすすめはこちらです！',
      '必要なものがあったら、いつでも声をかけてください。',
      '育て方に迷ったら、道具選びから始めてみましょう！',
    ];
    let index = Phaser.Math.Between(0, lines.length - 1);
    const keeper = this.add.image(1092, 637, 'shopkeeper').setOrigin(0.5, 1);
    keeper.setScale(Math.min(310 / keeper.width, 510 / keeper.height)).setInteractive({ useHandCursor: true });
    this.root.add(keeper);
    shopPanel(this, this.root, 930, 578, 326, 108);
    this.root.add(this.add.image(1093, 578, 'shop-button', 'wood').setDisplaySize(196, 36));
    shopText(this, this.root, 1093, 578, '花屋の店主', 19, '#fff2d5');
    const dialogue = shopText(this, this.root, 1093, 635, '', 18).setAlign('center').setLineSpacing(4);
    const update = () => dialogue.setText(lines[index]!.replace(/([^\n]{14})(?=[^\n])/gu, '$1\n'));
    update();
    keeper.on('pointerup', () => { index = (index + 1) % lines.length; update(); });
  }

  /* 文字の更新後も補間を保ち、縮小表示時の輪郭を滑らかにする。
   * 商品のドット絵には、この文字用の補間をかけない。
   */
  private refreshTextDisplay(): void {
    const canvas = this.game.canvas;
    if (canvas.style.imageRendering !== 'auto') canvas.style.imageRendering = 'auto';
    const renderer = this.game.renderer;
    const resolution = Math.max(2, window.devicePixelRatio || 1);
    const visit = (object: Phaser.GameObjects.GameObject): void => {
      if (object instanceof Phaser.GameObjects.Text) {
        const source = object.texture.source[0];
        const nearest = renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer
          ? source.glTexture && source.glTexture.magFilter !== renderer.gl.LINEAR
          : source.scaleMode !== Phaser.Textures.FilterMode.LINEAR;
        if (object.style.resolution < resolution || nearest) smoothText(object);
      } else if (object instanceof Phaser.GameObjects.Container) object.list.forEach(visit);
    };
    this.children.list.forEach(visit);
  }
}
