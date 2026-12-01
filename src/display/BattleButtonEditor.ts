import retreat from '../assets/ui/button/retreat_button.png';
import { ensureGuardButtonTexture } from './GuardButtonTexture';
import Phaser from 'phaser';
import bag from '../assets/ui/button/bag_button.png';
import attack from '../assets/ui/button/attack_button.png';
import jump from '../assets/ui/button/jump_button.png';
import settings from '../assets/ui/button/setting_button.png';
import { getUiLayoutSettings } from './UiLayoutSettings';

type Position = { x: number; y: number; size: number };
type Layout = Record<string, Position>;
const KEY = 'flowerLinkBattleLayout';
const buttons = [
  { key: 'stage-virtual-pad', name: '移動パッド', image: '', x: .105, y: .78, size: 151.2 },
  { key: 'stage-bag', name: 'バッグ', image: bag, x: .056, y: .255, size: 74 },
  { key: 'stage-settings-ui', name: '設定', image: settings, x: .056, y: .422, size: 74 },
  { key: 'stage-attack', name: '攻撃', image: attack, x: (1280 - 226) / 1280, y: (720 - 94) / 720, size: 130 },
  { key: 'stage-jump', name: 'ジャンプ', image: jump, x: (1280 - 112) / 1280, y: (720 - 64) / 720, size: 130 },
  { key: 'stage-retreat', name: '撤退', image: retreat, x: 1212 / 1280, y: 282 / 720, size: 76 },
  { key: 'stage-guard', name: '防御', image: '', x: (1280 - 162) / 1280, y: (720 - 199) / 720, size: 106 },
];
export function loadBattleLayout(): Layout {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const layout: Layout = {};
    for (const button of buttons) {
      const p = value?.[button.key];
      if (p && [p.x, p.y, p.size].every(Number.isFinite)) {
        layout[button.key] = { x: Phaser.Math.Clamp(p.x, 0, 1), y: Phaser.Math.Clamp(p.y, 0, 1), size: Phaser.Math.Clamp(p.size, 50, button.key === 'stage-virtual-pad' ? 260 : 180) };
      }
    }
    return layout;
  } catch { return {}; }
}

// 担当：250056 斎藤永聖。ドラッグした配置を完了時に保存する。
export function openBattleButtonEditor(scene: Phaser.Scene): void {
  if (document.querySelector('[data-battle-button-editor]')) return;
  const inputWasEnabled = scene.input.enabled;
  scene.input.enabled = false;
  const root = document.createElement('div');
  root.dataset.battleButtonEditor = '';
  for (const eventName of ['pointerdown', 'pointerup', 'pointermove', 'click', 'keydown', 'keyup']) {
    root.addEventListener(eventName, event => event.stopPropagation());
  }
  Object.assign(root.style, { position: 'fixed', inset: '0', zIndex: '10000', background: '#000b', display: 'grid', placeItems: 'center', fontFamily: 'sans-serif', color: '#fff2d5' });
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  const previousFocus = document.activeElement as HTMLElement | null;
  root.setAttribute('aria-label', '戦闘ボタン調整');
  const panel = document.createElement('section');
  Object.assign(panel.style, { width: 'min(960px,96vw)', maxHeight: '96dvh', overflow: 'auto', overscrollBehavior: 'contain', background: '#182b35', padding: '12px', boxSizing: 'border-box', border: '2px solid #c9ac72' });
  root.append(panel);
  const responsive = document.createElement('style');
  responsive.textContent = `
    [data-battle-button-editor] section { display: flex; flex-direction: column; }
    [data-battle-button-editor] .battle-field { max-width: calc((96dvh - 280px) * ${scene.scale.width / scene.scale.height}); flex-shrink: 0; align-self: center; }
    [data-battle-button-editor] .battle-layout-status { height: 3em; }
    @media (orientation: landscape) and (max-height: 500px) {
      [data-battle-button-editor] section { display: grid; grid-template-columns: minmax(0, 1fr) 230px; gap: 8px; }
      [data-battle-button-editor] .battle-title { grid-column: 1 / -1; }
      [data-battle-button-editor] .battle-field { max-width: calc((96dvh - 70px) * ${scene.scale.width / scene.scale.height}); }
      [data-battle-button-editor] .battle-controls { padding: 0 !important; }
      [data-battle-button-editor] .battle-layout-status { height: 6em; }
    }
  `;
  root.append(responsive);
  const title = document.createElement('div');
  title.className = 'battle-title';
  title.textContent = '戦闘ボタン調整　ボタンを選んでドラッグ';
  panel.append(title);
  const field = document.createElement('div');
  Object.assign(field.style, { position: 'relative', width: '100%', aspectRatio: `${scene.scale.width} / ${scene.scale.height}`, background: '#314c50', overflow: 'hidden', touchAction: 'none', margin: '8px 0' });
  field.className = 'battle-field';
  panel.append(field);
  const gui = getUiLayoutSettings().gui;
  const fixedAreas = [
    { name: 'HP・MP（固定）', x: 24, y: 18, w: 330, h: 106 },
    { name: 'ステージ・ミニマップ（固定）', x: 958, y: 18, w: 300, h: 220 },
    { name: '花・スキル枠（固定）', x: 220, y: 552, w: 700, h: 150 },
  ].map(area => ({ ...area,
    x: 640 + (area.x - 640) * gui.scale + gui.offsetX,
    y: 360 + (area.y - 360) * gui.scale + gui.offsetY,
    w: area.w * gui.scale, h: area.h * gui.scale,
  }));
  for (const area of fixedAreas) {
    const zone = document.createElement('div');
    zone.textContent = area.name;
    Object.assign(zone.style, { position: 'absolute', left: `${area.x / 1280 * 100}%`, top: `${area.y / 720 * 100}%`, width: `${area.w / 1280 * 100}%`, height: `${area.h / 720 * 100}%`, boxSizing: 'border-box', border: '1px dashed #c8b789', background: '#132235aa', color: '#e4d7b7', fontSize: '12px', pointerEvents: 'none', overflow: 'hidden' });
    field.append(zone);
  }
  const defaults: Layout = Object.fromEntries(buttons.map(b => [b.key, { x: b.x, y: b.y, size: b.size }]));
  const draft: Layout = Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, { ...value }]));
  Object.assign(draft, loadBattleLayout());
  let selected = buttons[0].key;
  const nodes = new Map<string, HTMLButtonElement>();
  const label = document.createElement('label');
  const status = document.createElement('div');
  let finishButton: HTMLButtonElement | undefined;
  let hasOverlap = false;
  const slider = document.createElement('input');
  slider.type = 'range'; slider.min = '50'; slider.max = '180'; slider.setAttribute('aria-label', '選択したボタンの大きさ');
  const draw = (): void => {
    const rect = field.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const unit = rect.width / scene.scale.width;
    for (const b of buttons) {
      const p = draft[b.key];
      const radiusX = p.size * unit / 2 / rect.width;
      const radiusY = p.size * unit / 2 / rect.height;
      p.x = Phaser.Math.Clamp(p.x, radiusX, 1 - radiusX);
      p.y = Phaser.Math.Clamp(p.y, radiusY, 1 - radiusY);
    }
    // 全ボタンを画面内に収めた後で、重なっている組み合わせを判定する。
    const overlapping = new Set<string>();
    const pairs: string[] = [];
    buttons.forEach((button, index) => {
      const p = draft[button.key];
      for (const other of buttons.slice(index + 1)) {
        const q = draft[other.key];
        if (Math.hypot((q.x - p.x) * rect.width, (q.y - p.y) * rect.height) < (q.size + p.size) * unit / 2) {
          overlapping.add(button.key); overlapping.add(other.key);
          pairs.push(`${button.name}と${other.name}`);
        }
      }
    });
    for (const button of buttons) {
      const p = draft[button.key];
      for (const area of fixedAreas) {
        const x = p.x * 1280, y = p.y * 720;
        const closestX = Phaser.Math.Clamp(x, area.x, area.x + area.w);
        const closestY = Phaser.Math.Clamp(y, area.y, area.y + area.h);
        if (Math.hypot(x - closestX, y - closestY) < p.size / 2) {
          overlapping.add(button.key); pairs.push(`${button.name}と${area.name}`);
        }
      }
    }
    hasOverlap = pairs.length > 0;
    for (const b of buttons) {
      const p = draft[b.key];
      Object.assign(nodes.get(b.key)!.style, { left: p.x * 100 + '%', top: p.y * 100 + '%', width: p.size * unit + 'px', height: p.size * unit + 'px', fontSize: (b.key === 'stage-virtual-pad' ? p.size * unit * .13 : p.size * unit) + 'px', outline: overlapping.has(b.key) ? '2px solid #ff7979' : b.key === selected ? '2px solid #8ce4ff' : 'none' });
    }
    status.textContent = hasOverlap
      ? `${pairs.join('、')}が重なっています。赤い枠のボタンを離すか小さくしてください。重なりを解消すると完了できます。`
      : '重なりはありません。「完了」で保存できます。';
    status.style.color = hasOverlap ? '#ffabab' : '#c3edcf';
    if (finishButton) {
      finishButton.disabled = hasOverlap;
      finishButton.style.opacity = hasOverlap ? '.45' : '1';
      finishButton.style.cursor = hasOverlap ? 'not-allowed' : 'pointer';
    }
    label.textContent = buttons.find(b => b.key === selected)!.name + ' の大きさ　' + Math.round(draft[selected].size / defaults[selected].size * 100) + '%';
    slider.max = selected === 'stage-virtual-pad' ? '260' : '180';
    slider.value = String(draft[selected].size);
  };
  for (const b of buttons) {
    const node = document.createElement('button');
    node.type = 'button'; node.setAttribute('aria-label', b.name);
    Object.assign(node.style, { position: 'absolute', transform: 'translate(-50%,-50%)', borderRadius: '50%', padding: '0', border: '1px solid #e3cf9f', background: b.image ? 'url("' + b.image + '") center / contain no-repeat' : '#202a37', color: '#fff2d5', touchAction: 'none', cursor: 'grab' });
    if (b.key === 'stage-virtual-pad') {
      node.textContent = '◀　●　▶';
      node.style.background = '#23453e';
      node.style.fontSize = '14px';
      node.style.border = '2px solid #e3cf9f';
    } else if (!b.image) {
      const key = ensureGuardButtonTexture(scene);
      node.style.background = 'url("' + scene.textures.getBase64(key) + '") center / contain no-repeat';
      const caption = document.createElement('span');
      caption.textContent = '防御';
      Object.assign(caption.style, { position: 'absolute', left: '0', right: '0', top: '62%', fontSize: '0.18em', pointerEvents: 'none', color: '#f4dfb8', fontFamily: 'serif' });
      node.append(caption);
    }
    let pointer: number | null = null;
    let offsetX = 0, offsetY = 0;
    node.onpointerdown = event => {
      selected = b.key; pointer = event.pointerId;
      const r = field.getBoundingClientRect();
      offsetX = (event.clientX - r.left) / r.width - draft[b.key].x;
      offsetY = (event.clientY - r.top) / r.height - draft[b.key].y;
      node.setPointerCapture(event.pointerId); draw();
    };
    node.onpointermove = event => {
      if (event.pointerId !== pointer) return;
      const r = field.getBoundingClientRect();
      draft[b.key].x = (event.clientX - r.left) / r.width - offsetX;
      draft[b.key].y = (event.clientY - r.top) / r.height - offsetY;
      draw();
    };
    node.onpointerup = node.onpointercancel = () => { pointer = null; };
    field.append(node); nodes.set(b.key, node);
  }
  slider.oninput = () => { draft[selected].size = Number(slider.value); draw(); };
  const controls = document.createElement('div');
  controls.className = 'battle-controls';
  Object.assign(controls.style, { background: '#182b35', padding: '8px 0', zIndex: '1' });
  Object.assign(slider.style, { width: '100%', minHeight: '44px', touchAction: 'pan-y', accentColor: '#8ce4ff' });
  controls.append(label, slider);
  for (const [caption, delta] of [['− 小さく', -5], ['＋ 大きく', 5]] as const) {
    const step = document.createElement('button');
    step.type = 'button'; step.textContent = caption;
    Object.assign(step.style, { minHeight: '44px', padding: '8px 14px', margin: '4px', fontSize: '16px' });
    step.onclick = () => { draft[selected].size = Phaser.Math.Clamp(draft[selected].size + delta, 50, selected === 'stage-virtual-pad' ? 260 : 180); draw(); };
    controls.append(step);
  }
  panel.append(controls);
  // 警告文の行数が変わっても、パネルと配置エリアを上下に動かさない。
  status.className = 'battle-layout-status';
  Object.assign(status.style, { lineHeight: '1.5', overflowY: 'auto', scrollbarGutter: 'stable', margin: '4px 0', boxSizing: 'border-box', overflowWrap: 'anywhere' });
  status.id = 'battle-button-layout-status';
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('role', 'status');
  controls.append(status);
  const cleanup = (): void => { scene.input.enabled = inputWasEnabled; root.remove(); observer.disconnect(); scene.events.off(Phaser.Scenes.Events.SHUTDOWN, cleanup); previousFocus?.focus(); };
  for (const name of ['初期位置に戻す', 'キャンセル', '完了']) {
    const action = document.createElement('button'); action.textContent = name;
    Object.assign(action.style, { margin: '8px', padding: '8px 14px', fontSize: '16px' });
    action.onclick = () => {
      if (name === '初期位置に戻す') { for (const b of buttons) draft[b.key] = { ...defaults[b.key] }; draw(); }
      else if (name === '完了') {
        draw();
        if (hasOverlap) return;
        try { localStorage.setItem(KEY, JSON.stringify(draft)); cleanup(); } catch { status.textContent = '保存できませんでした。もう一度お試しください。'; }
      } else cleanup();
    };
    action.type = 'button'; action.style.minHeight = '44px';
    if (name === '完了') { finishButton = action; action.setAttribute('aria-describedby', status.id); }
    controls.append(action);
  }
  document.body.append(root);
  const observer = new ResizeObserver(draw); observer.observe(field);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
  draw();
}
