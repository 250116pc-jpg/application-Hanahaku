/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056、250116
 * 氏名：武田優人、斎藤永聖、中村伊安
 * ================================== */
import { bindDomGui } from '../../utils/ui/dom-layout';
import type { CharacterData } from '../test_data';
import type { CatalogSkill, PrototypeFlower } from './contractPreview';
import bookImage from '../../assets/ui/flower_detail_book.png';
import backgroundImage from '../../assets/images/encyclopedia/encyclopedia-background.png';
import buttonImage from '../../assets/ui/training_button_wood.png';
import arrowImage from '../../assets/ui/training_button_wood_square.png';
import ornamentImage from '../../assets/ui/training_title_ornament.png';
import './flower-detail.css';

const icons = import.meta.glob('../../assets/skill/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
type DetailPage = 'ability' | 'botanical';
type DetailOptions = {
  backLabel?: string; owned: boolean; testMode: boolean; unknownUrl: string;
  onClose: () => void; onContract: () => void; onReady?: () => void;
  character?: CharacterData; skills?: readonly CatalogSkill[]; layoutId?: string;
};

let detailAssetsReady: Promise<void> | undefined;

/* 本や背景などの共通画像を先読みし、初回に紙面が遅れて出るのを防ぐ。
 * 図鑑一覧から開く場合も準備しておき、同じ画像の準備は一度だけ行う。
 */
export function prepareFlowerDetailAssets(): Promise<void> {
  if (!detailAssetsReady) {
    const urls = [bookImage, backgroundImage, buttonImage, arrowImage, ornamentImage];
    detailAssetsReady = Promise.all(urls.map(url => {
      const image = new Image();
      image.src = url;
      return image.decode().catch(() => undefined);
    })).then(() => undefined);
  }
  return detailAssetsReady;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/* 図鑑・育成・編成の花詳細を、同じ本のレイアウトで表示する。
 * 所持判定と戻り先は呼び出し元から受け取り、この表示処理ではDBを更新しない。
 */
export function mountFlowerDetail(flower: PrototypeFlower, options: DetailOptions): () => void {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const root = node('section', 'flower-book-screen flower-detail-screen');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '花の詳細');
  const layout = node('div', 'flower-detail-layout');
  const book = node('article', 'flower-book');
  const art = node('img', 'book-paper-art');
  art.src = bookImage;
  art.alt = '';
  art.draggable = false;
  art.setAttribute('aria-hidden', 'true');
  book.append(art);
  let owned = options.owned;
  let page: DetailPage = 'ability';
  let disposed = false;
  let turning = false;
  let animation: Animation | undefined;

  const button = (label: string, action: () => void, className = 'book-button'): HTMLButtonElement => {
    const element = node('button', className, label);
    element.type = 'button';
    element.addEventListener('click', () => { if (!disposed) action(); });
    return element;
  };
  const picture = (url: string, label: string): HTMLElement => {
    const frame = node('div', 'book-picture');
    const image = node('img');
    image.src = url;
    image.alt = label;
    image.draggable = false;
    frame.append(image);
    return frame;
  };
  const section = (parent: HTMLElement, title: string, body: string): void => {
    const box = node('section', 'book-section');
    box.append(node('h3', 'book-section-title', title), node('p', '', body));
    parent.append(box);
  };
  const header = node('header', 'book-header');
  header.append(button(options.backLabel ?? '‹ 図鑑に戻る', options.onClose, 'book-button book-back'), node('h1', '', '花の詳細'));
  header.append(node('div', 'book-title-ornament'));
  layout.append(header, book);
  root.append(layout);

  /* ページの見た目と、めくる先を案内する操作を作る。
   * 本の外に置くため、本文が長くても矢印は同じ位置で操作できる。
   */
  const navigation = (direction: 'previous' | 'next', label: string, target: DetailPage) => {
    const group = node('div', `book-page-navigation book-page-${direction}`);
    const arrow = button('', () => { void turnPage(target); }, 'book-page-arrow');
    const symbol = node('span', 'book-page-arrow-symbol', direction === 'next' ? '›' : '‹');
    symbol.setAttribute('aria-hidden', 'true');
    arrow.append(symbol);
    arrow.setAttribute('aria-label', label.replace('\n', ''));
    group.append(arrow, node('span', '', label));
    layout.append(group);
    return { group, arrow };
  };
  const previous = navigation('previous', '能力・スキル\nの説明へ', 'ability');
  const next = navigation('next', '花の説明へ', 'botanical');
  const updateNavigation = () => {
    book.dataset.page = page;
    previous.group.hidden = page === 'ability';
    next.group.hidden = page === 'botanical';
    previous.arrow.disabled = turning;
    next.arrow.disabled = turning;
  };

  /* 現在のページと、めくった後のページを同じ関数で組み立てる。
   * 右の見出しを本文の外に置き、編成から受け取った能力値も引き継ぐ。
   */
  function createSpread(target: DetailPage): HTMLElement {
    const spread = node('div', 'book-spread');
    const left = node('section', 'book-page book-left');
    const right = node('section', 'book-page book-right');
    const leftBody = node('div', 'book-page-scroll');
    const rightBody = node('div', 'book-page-scroll');
    leftBody.tabIndex = 0;
    rightBody.tabIndex = 0;
    leftBody.setAttribute('aria-label', '花の情報');
    rightBody.setAttribute('aria-label', target === 'ability' ? '能力・スキル' : '花の説明');
    const flowerHeading = node('div', 'book-flower-heading');
    flowerHeading.append(node('h2', 'book-flower-name', owned ? flower.name : 'まだ出会っていない花'));
    const portrait = node('div', 'book-portrait');
    if (owned && options.character) {
      const character = options.character;
      const species = character.species === flower.name ? '' : `${character.species}・`;
      flowerHeading.append(node('p', 'book-character-summary', `Lv.${character.level} / ${character.maxLevel}　${'★'.repeat(character.rarity)}　${species}${character.role}`));
    }
    if (owned && flower.imageVariants?.length) {
      const variants = node('div', 'book-picture-variants');
      for (const variant of flower.imageVariants) {
        const item = node('div', 'book-picture-variant');
        item.append(picture(variant.url, variant.name), node('p', '', variant.name));
        variants.append(item);
      }
      portrait.append(variants);
    } else portrait.append(picture(owned ? flower.url : options.unknownUrl, owned ? flower.name : '未契約の花'));
    leftBody.append(flowerHeading, portrait);
    leftBody.append(node('p', 'book-flower-meta', owned
      ? `季節：${flower.season}　・　属性：${flower.element ?? '未登録'}　・　契約済み` : '契約状態：未契約'));

    if (!owned) {
      section(rightBody, 'まだ閉じられたページ', '花契すると、この花の能力・スキル・花言葉を読めるようになります。');
      if (options.testMode) {
        rightBody.append(button('花契する（テスト）', () => {
          if (turning) return;
          options.onContract();
          owned = true;
          const updated = createSpread(page);
          spread.replaceWith(updated);
        }));
        rightBody.append(node('p', 'book-note', 'テストの契約状態は再読み込みでリセットされます。'));
      }
    } else if (target === 'ability') {
      const stats = node('section', 'book-section book-status-panel');
      stats.append(node('h3', 'book-section-title', options.character ? '現在のステータス' : '主人公への初期補正'));
      const values = options.character
        ? Object.entries(options.character.stats).map(([key, value]) => [key === 'speed' ? 'SPD' : key.toUpperCase(), String(value)])
        : ['HP', 'MP', 'ATK', 'DEF', 'CD'].map(key => {
          const value = flower.statusBonus?.[key.toLowerCase()];
          return [key, value === undefined ? '未登録' : `+${value}`];
        });
      const list = node('dl', 'book-stats');
      for (const [key, value] of values) {
        const item = node('div');
        item.append(node('dt', '', key), node('dd', '', value));
        list.append(item);
      }
      stats.append(list);
      leftBody.append(stats);
      right.append(node('h2', 'book-page-title', 'スキル'));
      const skills = options.skills ?? (flower.skill ? [flower.skill] : []);
      for (const skill of skills) {
        const box = node('section', 'book-skill');
        const heading = node('div', 'book-skill-heading');
        const icon = icons[`../../assets/skill/${skill.icon}.png`]
          ?? (skill.name === flower.skill?.name ? icons[`../../assets/skill/${flower.skill.icon}.png`] : undefined);
        if (icon) { const image = node('img', 'book-skill-icon'); image.src = icon; image.alt = ''; heading.append(image); }
        else { const fallback = node('span', 'book-skill-fallback', '✧'); fallback.setAttribute('aria-hidden', 'true'); heading.append(fallback); }
        const title = node('div', 'book-skill-title');
        title.append(node('h3', '', skill.name));
        heading.append(title);
        box.append(heading, node('p', 'book-skill-description', skill.descriptionLevel1 || skill.description || '詳しい効果は未登録です。'));
        const metrics = node('dl', options.character ? 'book-skill-meta book-skill-meta-with-element' : 'book-skill-meta');
        const skillValues = [
          ...(options.character ? [['属性', skill.element || '未登録']] : []),
          ['消費MP', skill.mp === null ? '未登録' : String(skill.mp)],
          ['CT', skill.cooldown === null ? '未登録' : `${skill.cooldown}秒`],
        ];
        for (const [label, value] of skillValues) {
          const item = node('div');item.append(node('dt', '', label), node('dd', '', value));metrics.append(item);
        }
        box.append(metrics);
        rightBody.append(box);
      }
      if (!skills.length) rightBody.append(node('p', 'book-empty', 'スキル情報は未登録です。'));
      rightBody.append(node('p', 'book-note', options.character ? '効果・消費MP・CTはスキルの定義に基づきます。' : '効果・消費MP・CTは強化で変化します。'));
    } else {
      const words = flower.imageVariants?.flatMap(variant => variant.hanakotoba) ?? flower.hanakotoba;
      const language = node('div', 'book-language');
      section(language, '花言葉', words.length ? words.map(word => `「${word}」`).join('　') : '花言葉は未登録です。');
      leftBody.append(language);
      right.append(node('h2', 'book-page-title', '花の説明'));
      section(rightBody, '起源', flower.origin || 'この花の起源は、まだ登録されていません。');
      section(rightBody, '咲いている場所', flower.habitat || 'この花の生育場所は、まだ登録されていません。');
      section(rightBody, '特徴', flower.features || 'この花の特徴は、まだ登録されていません。');
    }
    left.append(leftBody);
    right.append(rightBody);
    spread.append(left, right);
    return spread;
  }

  /* 図鑑のように紙をしならせ、背表紙へ寄せてから反対側へ広げる。
   * 描画が揃ってから動かし、連打・画面離脱・動きを抑える設定にも対応する。
   */
  async function turnPage(target: DetailPage): Promise<void> {
    if (disposed || turning || target === page) return;
    turning = true;
    root.setAttribute('aria-busy', 'true');
    updateNavigation();
    const current = book.querySelector<HTMLElement>(':scope > .book-spread')!;
    const preview = createSpread(target);
    preview.classList.add('book-page-preview');
    preview.inert = true;
    book.append(preview);
    try {
      await Promise.all(Array.from(preview.querySelectorAll('img')).map(image => image.decode().catch(() => undefined)));
      if (disposed) return;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const forward = target === 'botanical';
        preview.classList.add(forward ? 'reveal-right' : 'reveal-left');
        const sheet = node('div', `book-turn-sheet ${forward ? 'turn-forward' : 'turn-backward'}`);
        sheet.inert = true;
        sheet.setAttribute('aria-hidden', 'true');
        // めくる側の旧本文は隠し、移動先の文字と重ならないようにする。
        current.style.clipPath = forward ? 'inset(0 50% 0 0)' : 'inset(0 0 0 50%)';
        const frontSource = (forward ? current.lastElementChild : current.firstElementChild)!;
        const backSource = (forward ? preview.firstElementChild : preview.lastElementChild)!;
        const front = frontSource.cloneNode(true) as HTMLElement;
        const back = backSource.cloneNode(true) as HTMLElement;
        front.classList.add('book-turn-front');back.classList.add('book-turn-back');
        back.hidden = true;
        for (const face of [front, back]) {
          face.querySelectorAll<HTMLButtonElement>('button').forEach(button => { button.disabled = true; });
          face.querySelectorAll('[tabindex]').forEach(element => element.removeAttribute('tabindex'));
        }
        sheet.append(front, back);
        book.append(sheet);
        // 読み進めた位置も紙に写し、めくり始めに本文が先頭へ戻らないようにする。
        for (const [source, face] of [[frontSource, front], [backSource, back]]) {
          face.querySelector('.book-page-scroll')!.scrollTop = source.querySelector('.book-page-scroll')!.scrollTop;
        }
        /* 紙の幅を縮めながら端を少し持ち上げ、硬い板のような回転を避ける。
         * 背表紙で紙の裏面へ切り替え、最後は元の幅と角度に戻す。
         */
        const curlDirection = forward ? -1 : 1;
        animation = sheet.animate([
          { transform: 'skewY(0deg) scaleX(1)' },
          { transform: `skewY(${curlDirection * 2}deg) scaleX(.85)` },
          { transform: `skewY(${curlDirection * 5}deg) scaleX(.55)` },
          { transform: `skewY(${curlDirection * 10}deg) scaleX(.22)` },
          { transform: `skewY(${curlDirection * 15}deg) scaleX(0)` },
        ], { duration: 250, easing: 'ease-in', fill: 'forwards' });
        await animation.finished;
        if (disposed) return;
        animation.cancel();
        front.hidden = true;
        back.hidden = false;
        sheet.classList.add('show-back');
        animation = sheet.animate([
          { transform: `skewY(${-curlDirection * 15}deg) scaleX(0)` },
          { transform: `skewY(${-curlDirection * 10}deg) scaleX(.22)` },
          { transform: `skewY(${-curlDirection * 5}deg) scaleX(.55)` },
          { transform: `skewY(${-curlDirection * 2}deg) scaleX(.85)` },
          { transform: 'skewY(0deg) scaleX(1)' },
        ], { duration: 250, easing: 'ease-out', fill: 'forwards' });
        await animation.finished;
        sheet.remove();
      }
      if (disposed) return;
      current.remove();
      preview.classList.remove('book-page-preview', 'reveal-right', 'reveal-left');
      preview.inert = false;
      page = target;
    } catch {
      if (!disposed) { current.style.removeProperty('clip-path');preview.remove();book.querySelector('.book-turn-sheet')?.remove(); }
    } finally {
      animation = undefined;
      if (!disposed) {
        turning = false;
        root.removeAttribute('aria-busy');
        updateNavigation();
        (page === 'ability' ? next.arrow : previous.arrow).focus({ preventScroll: true });
      }
    }
  }

  const keyboard = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') { event.preventDefault();options.onClose(); }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]'))
      .filter(element => !element.closest('[hidden], [inert]'));
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault();last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault();first?.focus(); }
  };
  book.append(createSpread(page));
  updateNavigation();
  root.addEventListener('keydown', keyboard);
  document.body.append(root);
  const unbind = bindDomGui(layout, options.layoutId ?? 'EncyclopediaScene.detail');
  header.querySelector('button')?.focus({ preventScroll: true });
  /* 花やスキルの画像も読み終わってから、共通ロードへ準備完了を知らせる。
   * 読み込み中に画面を閉じた場合は、終了した画面へ通知しない。
   */
  const images = Array.from(root.querySelectorAll('img'));
  void Promise.all([prepareFlowerDetailAssets(), ...images.map(image => image.decode().catch(() => undefined))]).then(() => {
    if (!disposed) options.onReady?.();
  });
  return () => {
    disposed = true;
    animation?.cancel();
    unbind();
    root.removeEventListener('keydown', keyboard);
    root.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  };
}
