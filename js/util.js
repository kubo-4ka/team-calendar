'use strict';
const DEMO_ARG = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('demo'), DEMO = DEMO_ARG !== null, DEMO_EMPTY = DEMO_ARG === 'empty';
/* 汎用：DOM・日付・CSV。日付はすべて 'YYYY-MM-DD' の文字列で扱う（時差の影響を受けない） */
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const pad = n => String(n).padStart(2, '0');
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = (v, d = 0) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
/* 中身が変わったかを比べるための短い印 */
const hashOf = v => { let h = 5381; for (const c of JSON.stringify(v)) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const round1 = v => Math.round(v * 10) / 10;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* 全角・半角、大文字・小文字の違いを無視して比べるためのキー */
const cmpKey = v => String(v ?? '').normalize('NFKC').trim().toLowerCase();

/* ---- 日付 ---- */
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = (() => { let a = 0, b = 0, k = ''; return () => { const n = Date.now(); if (n < a || n >= b) { const d = new Date(n); k = keyOf(d); a = d.setHours(0, 0, 0, 0); b = d.setHours(24, 0, 0, 0); } return k; }; })(); // 何万回も呼ぶので、日付が変わるまで覚えておく
const isKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && utcKey(utcOf(k)) === k;
const utcOf = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
const utcKey = t => { const d = new Date(t); return Number.isNaN(t) ? '' : `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const addKey = (k, n) => utcKey(utcOf(k) + n * 864e5);
const dayDiff = (a, b) => Math.round((utcOf(b) - utcOf(a)) / 864e5);
const dow = k => new Date(utcOf(k)).getUTCDay();
const addMonths = (ym, n) => { const t = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n; return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`; };
const monthEndKey = ym => addKey(addMonths(ym, 1) + '-01', -1);
const keysBetween = (a, b, max = 800) => { const out = []; for (let k = a; k <= b && out.length < max; k = addKey(k, 1)) out.push(k); return out; };
const md = k => `${+k.slice(5, 7)}/${+k.slice(8, 10)}`;
const mdw = k => isKey(k) ? `${md(k)}(${WD[dow(k)]})` : '';
const fmtAt = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const stamp = (d = new Date()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

/* ---- CSV ---- */
const BOM = '\ufeff';
/* 数式として実行されうる文字列は、先頭に ' を付けて書き出す（Excelで開いた時の安全のため） */
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
const toCsv = rows => BOM + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
const unquoteFormula = s => /^'[=+\-@\t]/.test(s) ? s.slice(1) : s;
function parseDelimited(text, sep = ',') {
  const rows = [], src = String(text).replace(/^\ufeff/, ''); let row = [], f = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"' && src[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"' && f === '') q = true;
    else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f.replace(/\r$/, '')); rows.push(row); }
  return rows;
}
const parseCsv = t => parseDelimited(t).map(r => r.map(unquoteFormula));
/* UTF-8 で読めなければ Shift_JIS（日本語版Excelの「CSV」）として読む */
function decodeText(buf) { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('shift_jis').decode(buf); } }
function download(name, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
