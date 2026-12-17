import { mobileTouch } from './MobileViewport';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250056
 * 氏名：斎藤永聖
 * ================================== */
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 画質・FPS設定の保存を定義する
 * ================================== */
export interface DisplaySettings {
  maxFps: 30 | 60 | 120;
  quality: 'crisp' | 'smooth';
  borderless: boolean;
  battleButtonSize: 'standard' | 'large';
  menuButtonSize: 'standard' | 'large';
  virtualPadSize: 'small' | 'standard' | 'large';
}
const KEY = 'flowerLinkDisplaySettings';
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 保存済みの画質と最大FPSを読み込み、値を検証する
 * ================================== */
export function loadDisplaySettings(): DisplaySettings {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      maxFps: [30, 60, 120].includes(value?.maxFps) ? value.maxFps : 60,
      quality: value?.quality === 'smooth' ? 'smooth' : 'crisp',
      borderless: value?.borderless === true,
      battleButtonSize: value?.battleButtonSize === 'large' || (value?.battleButtonSize !== 'standard' && mobileTouch()) ? 'large' : 'standard',
      menuButtonSize: value?.menuButtonSize === 'large' || (value?.menuButtonSize !== 'standard' && mobileTouch()) ? 'large' : 'standard',
      virtualPadSize: value?.virtualPadSize === 'small' || value?.virtualPadSize === 'large' || value?.virtualPadSize === 'standard' ? value.virtualPadSize : mobileTouch() ? 'large' : 'standard',
    };
  } catch { return { maxFps: 60, quality: 'crisp', borderless: false, battleButtonSize: mobileTouch() ? 'large' : 'standard', menuButtonSize: mobileTouch() ? 'large' : 'standard', virtualPadSize: mobileTouch() ? 'large' : 'standard' }; }
}
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 画質と最大FPSをブラウザに保存する
 * ================================== */
export function saveDisplaySettings(settings: DisplaySettings): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
    document.documentElement.dataset.menuButtonSize = settings.menuButtonSize;
    window.dispatchEvent(new Event('hanahaku-display-settings-changed'));
    return true;
  }
  catch { return false; }
}
