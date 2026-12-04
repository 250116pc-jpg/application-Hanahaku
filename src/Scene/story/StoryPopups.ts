import Phaser from 'phaser';
import './story-popups.css';

type Options = { title: string; onClose: () => void; showClose?: boolean };
function popup(scene: Phaser.Scene, options: Options): { dialog: HTMLDialogElement; body: HTMLElement; footer: HTMLElement; close: () => void } {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const dialog = document.createElement('dialog');
  dialog.className = 'story-popup';
  dialog.setAttribute('aria-label', options.title);
  const header = document.createElement('header');
  const title = document.createElement('h2'); title.textContent = options.title;
  const x = document.createElement('button'); x.type = 'button'; x.className = 'story-popup-close'; x.textContent = '閉じる'; x.setAttribute('aria-label', '閉じる');
  const body = document.createElement('div'); body.className = 'story-popup-body';
  const footer = document.createElement('footer');
  header.append(title);
  if (options.showClose !== false) header.append(x);
  dialog.append(header, body, footer);
  const menu: {object: Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible; visible: boolean}[] = [];
  const hideMenu = (object: Phaser.GameObjects.GameObject): void => {
    if (object.getData('story-menu') && 'setVisible' in object) {
      const item = object as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible;
      menu.push({object:item,visible:item.visible}); item.setVisible(false);
    }
    if (object instanceof Phaser.GameObjects.Container) object.list.forEach(hideMenu);
  };
  scene.children.list.forEach(hideMenu);
  const enabled = scene.input.enabled;
  scene.input.enabled = false;
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, close);
    dialog.remove();
    menu.forEach(item => { if (item.object.scene) item.object.setVisible(item.visible); });
    options.onClose();
    if (scene.sys.isActive()) { scene.input.enabled = enabled; previous?.focus(); }
  };
  x.onclick = close;
  dialog.addEventListener('contextmenu', event => { event.preventDefault(); close(); });
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  for (const name of ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup']) dialog.addEventListener(name, event => event.stopPropagation());
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, close);
  document.body.append(dialog); dialog.showModal();
  if (options.showClose !== false) x.focus();
  return {dialog, body, footer, close};
}
function button(parent: HTMLElement, text: string, action: () => void, primary = false): HTMLButtonElement {
  const node = document.createElement('button'); node.type = 'button'; node.textContent = text;
  if (primary) node.className = 'story-popup-primary';
  node.onclick = action; parent.append(node); return node;
}
export function openStoryConfirm(scene: Phaser.Scene, message: string, onYes: () => void, onClose: () => void): void {
  const skip = message.includes('スキップ');
  const view = popup(scene, {title: skip ? 'スキップ確認' : '会話を終える', onClose, showClose: false});
  view.dialog.classList.add('story-popup-confirm');
  const text = document.createElement('p'); text.textContent = message; view.body.append(text);
  button(view.footer, '会話を続ける', view.close).focus();
  button(view.footer, skip ? 'スキップする' : message.includes('街') ? '街へ戻る' : '会話を終える', () => { view.close(); onYes(); }, true);
}
export function openStoryLog(scene: Phaser.Scene, entries: readonly {name: string; text: string}[], onClose: () => void): void {
  const view = popup(scene, {title: '会話ログ', onClose});
  view.dialog.classList.add('story-popup-log');
  view.body.tabIndex = 0;
  view.body.setAttribute('aria-label', 'これまでの会話');
  if (!entries.length) { const empty = document.createElement('p'); empty.textContent = 'まだ会話の記録はありません。'; view.body.append(empty); }
  for (const entry of entries) {
    const item = document.createElement('article');
    const name = document.createElement('h3'); name.textContent = entry.name || '語り';
    const text = document.createElement('p'); text.textContent = entry.text;
    const narration = !entry.name || entry.name === '語り' || entry.name === '街の記録';
    item.className = narration ? 'story-log-narration' : 'story-log-entry';
    name.textContent = `［${entry.name}］`;
    if (!narration) item.append(name);
    item.append(text);
    view.body.append(item);
  }
  const count = document.createElement('span'); count.textContent = `${entries.length} 件の記録`; view.footer.append(count);
  view.body.scrollTop = view.body.scrollHeight;
}
