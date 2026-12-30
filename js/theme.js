'use strict';
/* テーマ。最初の描画より前に反映したいので、head で読む。
 * auto は端末の設定に合わせる（ダークならダーク、それ以外・不明ならライト） */
const THEMES = { light: '#217346', middle: '#38434f', dark: '#111418' }, osDark = window.matchMedia?.('(prefers-color-scheme: dark)');
let themePref = 'auto';
function setTheme(p, save = true) {
  themePref = THEMES[p] ? p : 'auto'; const t = themePref === 'auto' ? osDark?.matches ? 'dark' : 'light' : themePref;
  document.documentElement.dataset.theme = t; document.querySelector('meta[name="theme-color"]').content = THEMES[t];
  if (save) try { localStorage.setItem('team-calendar-theme', themePref); } catch { /* 保存できない環境では、今回だけ有効 */ }
}
setTheme((() => { try { return localStorage.getItem('team-calendar-theme'); } catch { return ''; } })(), false);
osDark?.addEventListener?.('change', () => { if (themePref === 'auto') setTheme('auto', false); });
