(function () {
  'use strict';
  const VERSION = '2.5.2';
  const ROOT_ATTR = 'agy-home-companion';
  const STYLE_ID = 'agy-hc-style-v1';
  const CARD_ID = 'agy-hc-home-card';
  const MASCOT_CLASS = 'agy-hc-mascot-wrap';
  const HABITAT_CLASS = 'agy-hc-habitat-wrap';

  if (globalThis.__agyHomeCompanion?.version === VERSION && globalThis.__agyHomeCompanion?.active) {
    return;
  }
  try { globalThis.__agyHomeCompanion?.dispose?.(); } catch {}

  let disposed = false;
  let reqSeq = 0;
  const pendingReqs = new Map();

  let prefs = {
    showHomeCard: true,
    showMascot: true,
    roamEnabled: true,
    sfxEnabled: true,
    sfxVolume: 35,
    showHabitat: true,
    habitatMode: 'auto',
    habitatPos: { pct: 84, offsetY: 0 },
    greetingName: '',
    mascotPos: { mode: 'rim', rightPx: 10 },
  };

  let state = {
    tab: 'overview', // 'overview' | 'models' | 'quotas'
    project: 'all',
    range: 'all', // 'all' | '30d' | '7d'
    snapshot: null,
    loading: false,
    bookIndex: Math.floor(Math.random() * 4),
  };

  // --- Host bridge ---
  globalThis.__agyHomeCompanionReceive = (id, payload) => {
    const p = pendingReqs.get(id);
    if (!p) return;
    pendingReqs.delete(id);
    clearTimeout(p.timer);
    if (payload && payload.error) p.reject(new Error(payload.error));
    else p.resolve(payload?.data);
  };

  globalThis.__agyHomeCompanionPush = (event) => {
    if (disposed || !event) return;
    if (event.type === 'prefs' && event.data) {
      prefs = { ...prefs, ...event.data };
      syncAll();
    } else if (event.type === 'refresh') {
      void fetchSnapshot(true);
    }
  };

  function callHost(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (typeof globalThis.__agyHomeCompanionHost !== 'function') {
        reject(new Error('Host bridge unavailable'));
        return;
      }
      const id = `hc_${++reqSeq}_${Date.now()}`;
      const timer = setTimeout(() => {
        pendingReqs.delete(id);
        reject(new Error('Host bridge timeout'));
      }, 8000);
      pendingReqs.set(id, { resolve, reject, timer });
      try {
        globalThis.__agyHomeCompanionHost(JSON.stringify({ id, method, params }));
      } catch (err) {
        pendingReqs.delete(id);
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  // --- Formatting helpers (no middle dot separator) ---
  function fmtTokens(n) {
    const v = Number(n) || 0;
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
    return String(Math.round(v));
  }

  function fmtInt(n) {
    return Math.round(Number(n) || 0).toLocaleString('en-US');
  }

  function fmtEta(ms) {
    const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    if (s <= 0) return 'Resetting soon';
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `Resets in ${d}d ${h}h`;
    if (h > 0) return `Resets in ${h}h ${m}m`;
    return `Resets in ${Math.max(1, m)}m`;
  }

  const BOOKS = [
    { title: "Alice's Adventures in Wonderland", tokens: 37200 },
    { title: 'The Great Gatsby', tokens: 65000 },
    { title: 'The Hobbit', tokens: 125000 },
    { title: '1984', tokens: 118000 },
  ];

  function bookAnalogy(totalTokens) {
    const t = Number(totalTokens) || 0;
    if (t < 1000) return 'Start chatting to build your local usage heatmap.';
    const book = BOOKS[state.bookIndex % BOOKS.length];
    const mult = t / book.tokens;
    const formatted = mult >= 100
      ? Math.round(mult).toLocaleString('en-US')
      : mult >= 10
        ? mult.toFixed(1)
        : mult.toFixed(2);
    return `You've used ~${formatted}x the tokens in ${book.title}.`;
  }

  function campColor(camp, idx) {
    const map = {
      gemini: ['#5b9bff', '#22d3ee', '#818cf8', '#38bdf8'],
      claude: ['#f59e0b', '#fb7185', '#f97316', '#fbbf24'],
      gpt: ['#34d399', '#4ade80', '#2dd4bf', '#a3e635'],
      deepseek: ['#a78bfa', '#c084fc', '#60a5fa', '#e879f9'],
      other: ['#94a3b8', '#f472b6', '#facc15', '#2dd4bf'],
    };
    const arr = map[camp] || map.other;
    return arr[idx % arr.length];
  }

  // --- Strictly Scoped Native CSS ---
  const CSS = `
[data-agy-ext-root="${ROOT_ATTR}"] {
  --hc-surface: var(--card, var(--onyx-well, color-mix(in srgb, var(--foreground, #fff) 4%, var(--background, #18181b))));
  --hc-tile: color-mix(in srgb, var(--foreground, #fff) 3%, transparent);
  --hc-border: var(--card-border, var(--border, color-mix(in srgb, var(--foreground, #fff) 11%, transparent)));
  --hc-border-soft: color-mix(in srgb, var(--foreground, #fff) 7%, transparent);
  --hc-text: var(--foreground, inherit);
  --hc-muted: var(--muted-foreground, color-mix(in srgb, var(--foreground, #fff) 56%, transparent));
  --hc-accent: var(--primary, #ee8025);
  font-family: inherit;
  color: var(--hc-text);
  box-sizing: border-box;
}
[data-agy-ext-root="${ROOT_ATTR}"] *,
[data-agy-ext-root="${ROOT_ATTR}"] *::before,
[data-agy-ext-root="${ROOT_ATTR}"] *::after {
  box-sizing: border-box;
}

/* Lift New Conversation hero to top-left aligned with composer column */
[data-agy-hc-stage="1"] {
  justify-content: flex-start !important;
}
[data-agy-hc-spacer="1"],
[data-agy-hc-home="1"] > div[style*="flex-basis"],
[data-agy-hc-hero-wrap="1"] > div[style*="flex-basis"],
[data-agy-hc-stage="1"] > div[style*="flex-basis"] {
  flex: 0 0 0px !important;
  flex-basis: 0px !important;
  height: 0 !important;
  min-height: 0 !important;
  display: none !important;
}
[data-agy-hc-hero-wrap="1"] {
  justify-content: flex-start !important;
  align-items: center !important;
  padding-top: 0 !important;
  margin-top: 0 !important;
}
[data-agy-hc-home="1"] {
  width: min(740px, 100%) !important;
  max-width: 740px !important;
  margin: 0 auto !important;
  padding: clamp(48px, 7.5vh, 72px) 4px 16px !important;
  display: flex !important;
  flex-direction: column !important;
  justify-content: flex-start !important;
  align-items: flex-start !important;
  text-align: left !important;
  gap: 10px !important;
}
[data-agy-hc-home="1"] > div.mt-auto {
  width: 100% !important;
  margin-top: auto !important;
  margin-inline: auto !important;
}
[data-agy-hc-home="1"] [data-testid="home-greeting"] {
  display: flex !important;
  flex-direction: row !important;
  align-items: center !important;
  justify-content: flex-start !important;
  gap: 9px !important;
  width: 100% !important;
  margin: 0 !important;
  padding: 0 2px !important;
  text-align: left !important;
}
[data-agy-hc-home="1"] [data-testid="home-greeting"] svg {
  width: 22px !important;
  height: 22px !important;
  max-height: 22px !important;
  flex: none !important;
  color: var(--primary, #ee8025) !important;
  fill: currentColor !important;
  opacity: 0.95 !important;
}
[data-agy-hc-home="1"] [data-testid="home-greeting"] h1 {
  font-size: clamp(16px, 1.9vw, 19px) !important;
  font-weight: 600 !important;
  line-height: 1.25 !important;
  margin: 0 !important;
  text-align: left !important;
}

#${CARD_ID} {
  width: min(468px, 100%);
  margin: 0;
  padding: 11px 12px;
  border-radius: 13px;
  background: var(--hc-surface);
  border: 1px solid var(--hc-border);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
  display: flex;
  flex-direction: column;
  gap: 8px;
  position: relative;
  text-align: left;
  animation: agyHcFadeIn 180ms ease-out;
}
@media (max-height: 600px) {
  #${CARD_ID} {
    max-height: calc(100vh - 190px);
    overflow-y: auto;
  }
}
@keyframes agyHcFadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

#${CARD_ID} .hc-tabs-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
#${CARD_ID} .hc-tab {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--hc-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  padding: 4px 11px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 120ms, color 120ms, border-color 120ms;
}
#${CARD_ID} .hc-tab:hover {
  color: var(--hc-text);
  background: color-mix(in srgb, var(--hc-text) 6%, transparent);
}
#${CARD_ID} .hc-tab[data-active="true"] {
  color: var(--hc-text);
  background: color-mix(in srgb, var(--hc-text) 10%, transparent);
  border-color: var(--hc-border);
}

#${CARD_ID} .hc-filter-row {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  flex-wrap: wrap;
}
#${CARD_ID} .hc-select {
  appearance: auto;
  height: 28px;
  min-width: 140px;
  max-width: 240px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--hc-border);
  background: var(--hc-tile);
  color: var(--hc-text);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  outline: none;
}
#${CARD_ID} .hc-select option {
  background: var(--card, var(--background, #1e1e1e));
  color: var(--foreground, #f4f4f5);
}
#${CARD_ID} .hc-select:focus-visible {
  border-color: var(--hc-accent);
}
#${CARD_ID} .hc-ranges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
#${CARD_ID} .hc-range {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--hc-muted);
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  padding: 3px 9px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 120ms, color 120ms;
}
#${CARD_ID} .hc-range:hover {
  color: var(--hc-text);
}
#${CARD_ID} .hc-range[data-active="true"] {
  color: var(--hc-text);
  background: color-mix(in srgb, var(--hc-text) 10%, transparent);
  border-color: var(--hc-border);
}

#${CARD_ID} .hc-stats-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
#${CARD_ID} .hc-tile {
  padding: 7px 10px;
  border-radius: 9px;
  background: var(--hc-tile);
  border: 1px solid var(--hc-border-soft);
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
#${CARD_ID} .hc-tile-label {
  font-size: 10.5px;
  color: var(--hc-muted);
  line-height: 1.2;
}
#${CARD_ID} .hc-tile-value {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--hc-text);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
#${CARD_ID} .hc-tile-value.hc-model-val {
  font-size: 12.5px;
  padding-top: 2px;
}
#${CARD_ID} .hc-tile-sub {
  font-size: 10px;
  color: var(--hc-muted);
  opacity: 0.82;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

#${CARD_ID} .hc-heat-wrap {
  position: relative;
  padding: 2px 0;
}
#${CARD_ID} .hc-heat-grid {
  display: grid;
  grid-template-rows: repeat(7, 1fr);
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 2.5px;
}
#${CARD_ID} .hc-heat-cell {
  aspect-ratio: 1 / 1;
  border-radius: 2.5px;
  background: color-mix(in srgb, var(--hc-text) 7%, transparent);
  transition: transform 100ms ease, filter 100ms ease;
}
#${CARD_ID} .hc-heat-cell[data-future="1"] {
  opacity: 0.25;
}
#${CARD_ID} .hc-heat-cell[data-lvl="1"] {
  background: color-mix(in srgb, var(--hc-accent) 26%, var(--hc-surface));
}
#${CARD_ID} .hc-heat-cell[data-lvl="2"] {
  background: color-mix(in srgb, var(--hc-accent) 50%, var(--hc-surface));
}
#${CARD_ID} .hc-heat-cell[data-lvl="3"] {
  background: color-mix(in srgb, var(--hc-accent) 76%, var(--hc-surface));
}
#${CARD_ID} .hc-heat-cell[data-lvl="4"] {
  background: var(--hc-accent);
  box-shadow: 0 0 8px color-mix(in srgb, var(--hc-accent) 45%, transparent);
}
#${CARD_ID} .hc-heat-cell:hover {
  transform: scale(1.22);
  z-index: 2;
}
#${CARD_ID} .hc-heat-tip {
  position: absolute;
  pointer-events: none;
  z-index: 20;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--card, #1c1c1e);
  border: 1px solid var(--hc-border);
  color: var(--hc-text);
  font-size: 11px;
  white-space: nowrap;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.28);
  opacity: 0;
  transition: opacity 90ms ease;
  top: 0;
  left: 0;
}
#${CARD_ID} .hc-heat-tip[data-show="1"] {
  opacity: 1;
}

#${CARD_ID} .hc-analogy {
  font-size: 11px;
  color: var(--hc-muted);
  line-height: 1.35;
}
#${CARD_ID} .hc-footnote {
  font-size: 10px;
  color: var(--hc-muted);
  opacity: 0.72;
  padding-top: 5px;
  border-top: 1px solid var(--hc-border-soft);
}

#${CARD_ID} .hc-model-bar {
  display: flex;
  width: 100%;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--hc-text) 8%, transparent);
  gap: 1.5px;
}
#${CARD_ID} .hc-model-seg {
  height: 100%;
  min-width: 3px;
}
#${CARD_ID} .hc-model-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
}
#${CARD_ID} .hc-model-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 9px;
  background: var(--hc-tile);
  border: 1px solid var(--hc-border-soft);
  font-size: 12px;
}
#${CARD_ID} .hc-model-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
#${CARD_ID} .hc-swatch {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}
#${CARD_ID} .hc-model-name {
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
#${CARD_ID} .hc-model-meta {
  font-size: 11px;
  color: var(--hc-muted);
  white-space: nowrap;
  flex: none;
}

#${CARD_ID} .hc-quota-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
#${CARD_ID} .hc-quota-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--hc-muted);
}
#${CARD_ID} .hc-btn-sm {
  appearance: none;
  border: 1px solid var(--hc-border);
  background: var(--hc-tile);
  color: var(--hc-text);
  font: inherit;
  font-size: 11px;
  padding: 3px 9px;
  border-radius: 7px;
  cursor: pointer;
}
#${CARD_ID} .hc-btn-sm:hover {
  border-color: var(--hc-accent);
}
#${CARD_ID} .hc-quota-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 8px;
}
#${CARD_ID} .hc-quota-card {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--hc-tile);
  border: 1px solid var(--hc-border-soft);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
#${CARD_ID} .hc-q-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
#${CARD_ID} .hc-q-name {
  font-size: 12.5px;
  font-weight: 600;
}
#${CARD_ID} .hc-q-badge {
  font-size: 10.5px;
  font-weight: 500;
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, #22c55e 16%, transparent);
  color: #4ade80;
}
#${CARD_ID} .hc-q-badge[data-status="tight"] {
  background: color-mix(in srgb, #f59e0b 16%, transparent);
  color: #fbbf24;
}
#${CARD_ID} .hc-q-badge[data-status="low"] {
  background: color-mix(in srgb, #ef4444 16%, transparent);
  color: #f87171;
}
#${CARD_ID} .hc-q-win {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
#${CARD_ID} .hc-q-win-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
}
#${CARD_ID} .hc-q-win-lbl {
  color: var(--hc-muted);
}
#${CARD_ID} .hc-q-bar {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--hc-text) 9%, transparent);
  overflow: hidden;
}
#${CARD_ID} .hc-q-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--hc-accent);
  transition: width 220ms ease;
}
#${CARD_ID} .hc-q-fill[data-warn="1"] { background: #f59e0b; }
#${CARD_ID} .hc-q-fill[data-warn="2"] { background: #ef4444; }
#${CARD_ID} .hc-empty {
  padding: 18px 8px;
  text-align: center;
  font-size: 12px;
  color: var(--hc-muted);
}

/* Composer Pixel Mascot — Clean Chibi 96x72 canvas perched on composer rim or dragged freely */
.${MASCOT_CLASS} {
  position: absolute;
  top: -63px;
  right: 10px;
  width: 96px;
  height: 72px;
  z-index: 26;
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.${MASCOT_CLASS}[data-free="1"] {
  position: fixed !important;
  z-index: 60 !important;
}
.${MASCOT_CLASS}[data-dragging="1"] {
  position: fixed !important;
  z-index: 9999 !important;
  cursor: grabbing !important;
}
.${MASCOT_CLASS} canvas {
  width: 96px;
  height: 72px;
  image-rendering: pixelated;
  display: block;
  pointer-events: none;
}

/* Standalone Mini Habitat Prop — fixed independently on composer rim */
.${HABITAT_CLASS} {
  position: absolute;
  width: 48px;
  height: 50px;
  z-index: 22;
  pointer-events: auto;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  transition: left 120ms ease, top 120ms ease;
}
.${HABITAT_CLASS} canvas {
  width: 48px;
  height: 50px;
  image-rendering: pixelated;
  display: block;
  pointer-events: none;
}
`;

  function ensureStyle() {
    if (!document.head) return;
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      el.setAttribute('data-agy-ext-root', ROOT_ATTR);
      el.textContent = CSS;
      document.head.appendChild(el);
    }
  }

  function markNoTranslate(el) {
    el.setAttribute('translate', 'no');
    el.setAttribute('data-no-translate', 'true');
    el.setAttribute('data-agy-no-translate', 'true');
    el.setAttribute('data-agy-ext-root', ROOT_ATTR);
    return el;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }

  // --- Pixel Mascot Sprite Engine (Gemini Cat, Clawd, DeepSeek Whale) ---
  function decodePal(spec, base = null) {
    const out = base ? { ...base } : {};
    for (const part of spec.split(';')) {
      if (!part) continue;
      const k = part[0];
      const v = part.slice(1);
      out[k] = v.startsWith('rgba') || v.startsWith('#') ? v : '#' + v;
    }
    return out;
  }

  const SHARED_PAL = decodePal(
    'k9c958c;wfbf8f1;cecdfc6;ga8a194;B5b8fb9;bcfe3ee;rcc4f45;ye8b64a;hrgba(20, 20, 19, 0.22);d9a8e80;D6f8ca6;pef9aa6;n8b5e3c;l6a6158;F9e3324;fc9642a;Ye0a23c;Vfff1dc;mrgba(155, 148, 140, 0.58);A3d8bff;Ed6e8ff;Pd87e64;Mded6cc;Rff3b4f;G64b878;z756f69;Z232120;C2753a8;K9b72f2'
  );
  const CAT_PAL = decodePal('#947fd6;s735eb5;o141413;ka89fc4;B6a8fd6;qb6a7e6;Qd9cff6', SHARED_PAL);

  function expandRows(body) {
    const rows = [];
    if (!body) return rows;
    for (const seg of body.split('/')) {
      const st = seg.indexOf('*');
      const rRaw = st >= 0 ? seg.slice(0, st) : seg;
      const n = st >= 0 ? Number(seg.slice(st + 1)) : 1;
      const row = rRaw.replace(/(\d+)(.)/g, (_, cnt, ch) => ch.repeat(Number(cnt)));
      for (let i = 0; i < n; i++) rows.push(row);
    }
    return rows;
  }

  function mkPart(ox, oy, body) {
    return { ox, oy, rows: expandRows(body) };
  }

  const PARTS = {
    prop: {
      hotCup0: mkPart(12, 3, '.m..m./m..m../5D./D3nDD/D3nD./.3D..'),
      hotCup1: mkPart(12, 3, 'm..m../.m..m./5D./D3nDD/D3nD./.3D..'),
      fishDish: mkPart(11, 7, '.PPsPP./7D/.5D.'),
      fishBone: mkPart(11, 7, '.M.M.M./7D/.5D.'),
      donut0: mkPart(12, 4, '.3p./pywpp/pp.pn/5n/.3n.'),
      donut1: mkPart(12, 4, '.pp../pyw../pp.pn/5n/.3n.'),
      laser0: mkPart(15, 7, '.p./pRp/.p.'),
      laser1: mkPart(17, 8, '.R./RpR'),
      laser2: mkPart(14, 8, 'pRp/.R.'),
      bfUp: mkPart(13, -4, 'B3.B/BB.BB/.BkB./..k..'),
      bfDn: mkPart(13, -4, '5.*2/BBkBB/.BkB.'),
      bfRest: mkPart(7, -3, '..B../.BB../..k..'),
    },
    habitat: {
      shadow: mkPart(1, 0, '6h'),
      coffee0: mkPart(0, 0, '..m.m3./3.m.m../..m.m3./.w3nw../.wccwcww/.wccwc.w/.wccwcww/.g4wg.'),
      coffee1: mkPart(0, 0, '3.m.m../..m.m3./3.m.m../.w3nw../.wccwcww/.wccwc.w/.wccwcww/.g4wg.'),
      cactus: mkPart(0, 0, '3.P3./..lGl../l.lGl../lGlGl.l/..lGlGl/.5n./..3n..'),
      lantern: mkPart(0, 0, '3.kk3./..k..k../..4y../.l.VV.l./.lbVVbl./.lbYYbl./.l.ff.l./..4y../.nyYYyn./.6n.'),
      lamp: mkPart(0, 0, '3.yy3./..lYYl../.lYVVYl./.l4Vl./..yVVy../3.zy3./3.z4./..zzy3./.l4zl.'),
      candle0: mkPart(0, 0, '3.V4./..YV4./..fVf3./..3w3./..wcc3./..wcw3./..wcc.yy/.5y.y/..nyyn..'),
      candle1: mkPart(0, 0, '..V5./..VY4./..fVf3./..3w3./..wcc3./..wcw3./..wcc.yy/.5y.y/..nyyn..'),
      crystal: mkPart(0, 0, '4.E3./3.EAK../.E.EAK../.AKAAK.E/.AKCAKAK/.CKCCKKC/.z3ZKKz/3Zz4Z/.6Z.'),
    },
  };

  const HABITAT_ORDER = ['auto', 'coffee', 'cactus', 'lantern', 'lamp', 'candle', 'crystal'];
  const HABITAT_LABELS = {
    auto: 'Auto (Time)',
    coffee: 'Morning Coffee',
    cactus: 'Mini Cactus',
    lantern: 'Evening Lantern',
    lamp: 'Desk Lamp',
    candle: 'Warm Candle',
    crystal: 'Prism Crystal',
  };

  function resolveHabitatKind() {
    const mode = prefs.habitatMode || 'auto';
    if (mode !== 'auto') return mode;
    const hr = new Date().getHours();
    if (hr >= 5 && hr < 11) return 'coffee';
    if (hr >= 11 && hr < 17) return 'cactus';
    if (hr >= 17 && hr < 20) return 'lantern';
    return 'lamp';
  }

  function renderHabitatCanvas(canvas, tick) {
    const dpr = window.devicePixelRatio || 1;
    const cssW = 48;
    const cssH = 50;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cssW, cssH);

    const kind = resolveHabitatKind();
    let sprite = PARTS.habitat.lamp;
    let glowColor = null;
    if (kind === 'coffee') {
      sprite = tick % 14 < 7 ? PARTS.habitat.coffee0 : PARTS.habitat.coffee1;
    } else if (kind === 'cactus') {
      sprite = PARTS.habitat.cactus;
    } else if (kind === 'lantern') {
      sprite = PARTS.habitat.lantern;
      glowColor = [245, 178, 86];
    } else if (kind === 'lamp') {
      sprite = PARTS.habitat.lamp;
      glowColor = [248, 194, 108];
    } else if (kind === 'candle') {
      sprite = tick % 10 < 5 ? PARTS.habitat.candle0 : PARTS.habitat.candle1;
      glowColor = [250, 168, 82];
    } else if (kind === 'crystal') {
      sprite = PARTS.habitat.crystal;
      glowColor = [155, 126, 245];
    }

    const px = 3;
    const spriteW = sprite.rows.reduce((m, r) => Math.max(m, r.length), 8);
    const habOx = Math.round((16 - spriteW) / 2);
    const groundY = 15; // 15 * 3 = 45px from top of 50px canvas
    const habOy = groundY - sprite.rows.length;

    if (glowColor) {
      const pulse = 0.92 + 0.08 * Math.sin(tick * 0.14);
      const cx = (habOx + spriteW / 2) * px;
      const cy = (habOy + sprite.rows.length * 0.42) * px;
      const r = 23;
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      const [R, G, B] = glowColor;
      grad.addColorStop(0, `rgba(${R}, ${G}, ${B}, ${(0.24 * pulse).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(${R}, ${G}, ${B}, ${(0.08 * pulse).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${R}, ${G}, ${B}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    drawPart(ctx, PARTS.habitat.shadow, habOx, groundY, px, SHARED_PAL);
    drawPart(ctx, sprite, habOx, habOy, px, SHARED_PAL);
  }

  function habitatTooltip() {
    const mode = prefs.habitatMode || 'auto';
    const active = resolveHabitatKind();
    const label = mode === 'auto'
      ? `Auto: ${HABITAT_LABELS[active] || active}`
      : (HABITAT_LABELS[mode] || mode);
    return `${label} (click to cycle style, set position in Home Companion)`;
  }

  function syncHabitat() {
    if (prefs.showHabitat === false) {
      for (const node of document.querySelectorAll(`.${HABITAT_CLASS}`)) node.remove();
      return;
    }

    const cards = [...document.querySelectorAll('.surface-composer-card')];
    const activeHosts = new Set();
    const pos = prefs.habitatPos || { pct: 84, offsetY: 0 };
    const pct = Math.max(0, Math.min(100, Number(pos.pct ?? 84)));
    const offsetY = Math.max(-24, Math.min(24, Number(pos.offsetY ?? 0)));

    for (const card of cards) {
      if (!card.isConnected) continue;
      const host = card.parentElement || card;
      activeHosts.add(host);
      let wrap = host.querySelector(`:scope > .${HABITAT_CLASS}`);
      if (!wrap) {
        const cs = getComputedStyle(host);
        if (cs.position === 'static') host.style.position = 'relative';
        wrap = markNoTranslate(el('div', HABITAT_CLASS));
        wrap.title = habitatTooltip();
        const canvas = document.createElement('canvas');
        wrap.appendChild(canvas);
        wrap.addEventListener('click', (e) => {
          e.stopPropagation();
          const curMode = prefs.habitatMode || 'auto';
          const next = HABITAT_ORDER[(HABITAT_ORDER.indexOf(curMode) + 1) % HABITAT_ORDER.length];
          prefs.habitatMode = next;
          wrap.title = habitatTooltip();
          renderHabitatCanvas(canvas, anim.tick);
          playSfx('switch');
          void callHost('savePrefs', { habitatMode: next }).catch(() => {});
        });
        host.appendChild(wrap);
        renderHabitatCanvas(canvas, anim.tick);
      } else {
        const wantTitle = habitatTooltip();
        if (wrap.title !== wantTitle) wrap.title = wantTitle;
      }

      const cardW = card.clientWidth || 680;
      const baseLeft = host !== card ? card.offsetLeft : 0;
      const baseTop = host !== card ? card.offsetTop : 0;
      const usableW = Math.max(0, cardW - 48);
      const x = Math.round(baseLeft + (usableW * pct) / 100);
      const y = Math.round(baseTop - 44 + offsetY);
      wrap.style.left = `${x}px`;
      wrap.style.top = `${y}px`;
    }

    for (const node of document.querySelectorAll(`.${HABITAT_CLASS}`)) {
      if (!activeHosts.has(node.parentElement)) node.remove();
    }
  }

  function drawPart(ctx, part, ox, oy, px, pal) {
    if (!part || !part.rows) return;
    for (let r = 0; r < part.rows.length; r++) {
      const line = part.rows[r];
      const py = (oy + part.oy + r) * px;
      let c = 0;
      while (c < line.length) {
        const ch = line[c];
        if (ch === '.' || ch === ' ') {
          c += 1;
          continue;
        }
        let end = c + 1;
        while (end < line.length && line[end] === ch) end += 1;
        const col = pal[ch];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect((ox + part.ox + c) * px, py, (end - c) * px + 0.25, px + 0.25);
        }
        c = end;
      }
    }
  }

  // --- Tactile Web Audio SFX Synthesizer (zero external files) ---
  let audioCtx = null;
  let lastApprovalSfxAt = 0;

  function getAudioCtx() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') {
        try { void audioCtx.resume(); } catch {}
      }
      return audioCtx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
    return audioCtx;
  }

  function playSfx(kind) {
    if (disposed || prefs.sfxEnabled === false) return;
    const volPct = Math.max(0, Math.min(100, Number(prefs.sfxVolume ?? 35)));
    if (volPct <= 0) return;
    const ctx = getAudioCtx();
    if (!ctx) return;

    const gainBase = (volPct / 100) * 0.22;
    const t0 = ctx.currentTime + 0.005;

    const tone = (freqStart, freqEnd, dur, type, volMul, delay = 0) => {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2400, t0 + delay);
        osc.type = type;
        osc.frequency.setValueAtTime(freqStart, t0 + delay);
        if (freqEnd !== freqStart) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + delay + dur);
        }
        const v = Math.max(0.0005, gainBase * volMul);
        gain.gain.setValueAtTime(0.0001, t0 + delay);
        gain.gain.linearRampToValueAtTime(v, t0 + delay + Math.min(0.014, dur * 0.22));
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + dur);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0 + delay);
        osc.stop(t0 + delay + dur + 0.02);
      } catch {}
    };

    if (kind === 'pet') {
      tone(520, 760, 0.075, 'sine', 0.72, 0);
      tone(780, 920, 0.055, 'triangle', 0.35, 0.045);
    } else if (kind === 'tickle') {
      tone(620, 820, 0.065, 'sine', 0.65, 0);
      tone(780, 1020, 0.065, 'sine', 0.6, 0.055);
      tone(980, 1240, 0.075, 'triangle', 0.42, 0.11);
    } else if (kind === 'pickup') {
      tone(340, 560, 0.06, 'sine', 0.55, 0);
    } else if (kind === 'thud') {
      tone(155, 52, 0.09, 'sine', 0.95, 0);
      tone(290, 190, 0.04, 'triangle', 0.3, 0.015);
    } else if (kind === 'hop') {
      tone(250, 175, 0.035, 'sine', 0.22, 0);
    } else if (kind === 'switch') {
      tone(580, 720, 0.045, 'triangle', 0.45, 0);
    } else if (kind === 'done') {
      tone(523.25, 523.25, 0.22, 'sine', 0.55, 0);
      tone(659.25, 659.25, 0.24, 'sine', 0.5, 0.075);
      tone(783.99, 783.99, 0.32, 'triangle', 0.42, 0.15);
    } else if (kind === 'approval') {
      const now = Date.now();
      if (now - lastApprovalSfxAt < 8000) return;
      lastApprovalSfxAt = now;
      tone(698.46, 698.46, 0.16, 'sine', 0.52, 0);
      tone(880.0, 880.0, 0.22, 'sine', 0.48, 0.11);
    }
  }

  // --- Classic Iconic Gemini Cat @ 1.5x Resolution (px = 2, 18x16 crisp silhouette, ZERO pink, ZERO gradient, 20fps) ---
  const CHIBI_PAL = {
    M: '#947fd6', // signature flat Gemini lavender
    S: '#735eb5', // flat accent lavender (paw tips / tail base / yawn)
    E: '#141418', // crisp dark eye
    W: '#f5f7ff', // crisp white (sleep cap brim, check, Z)
    O: '#19152c', // prop outline
    // Deepy-style minimal prop accents
    g: '#34d399', // green checkmark & code
    G: '#10b981', // green badge edge
    y: '#facc15', // yellow alert fill
    r: '#ef4444', // red exclamation / heart
    k: '#64748b', // monitor frame
    K: '#2d3748', // monitor bezel
    d: '#182032', // monitor screen
    a: '#60a5fa', // sky blue nightcap / bubble / code
    p: '#a78bfa', // lavender code bracket
  };

  function drawGrid(ctx, rows, ox, oy, px, pal = CHIBI_PAL) {
    for (let r = 0; r < rows.length; r++) {
      const line = rows[r];
      const y0 = Math.floor((oy + r) * px);
      const y1 = Math.ceil((oy + r + 1) * px);
      let c = 0;
      while (c < line.length) {
        const ch = line[c];
        if (ch === '.' || ch === ' ') { c += 1; continue; }
        let end = c + 1;
        while (end < line.length && line[end] === ch) end += 1;
        const col = pal[ch];
        if (col) {
          const x0 = Math.floor((ox + c) * px);
          const x1 = Math.ceil((ox + end) * px);
          ctx.fillStyle = col;
          ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        }
        c = end;
      }
    }
  }

  // Classic crisp square-cute Gemini Cat body (18 wide x 13 tall, flush outer ears, ZERO curves/rounding!)
  const CLASSIC_CAT_EARS = {
    stand: [
      'M................M',
      'MM..............MM',
      'MMM............MMM',
    ],
    nod: [
      '..................',
      'MM..............MM',
      'MMM............MMM',
    ],
    twitchL: [
      '.................M',
      '.MM.............MM',
      'MMM............MMM',
    ],
    twitchR: [
      'M.................',
      'MM.............MM.',
      'MMM............MMM',
    ],
    airplane: [
      '..................',
      '..................',
      'MMMM..........MMMM',
    ],
    loaf: [
      '..................',
      'M................M',
      'MMM............MMM',
    ],
  };

  const CLASSIC_CAT_BODY = [
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
  ];

  const CLASSIC_CAT_LOAF = [
    'SSSSSSSSSSSSSSSSSS',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
    'MMMMMMMMMMMMMMMMMM',
  ];

  // Classic 4 neat legs (18 wide x 3 tall) with fluid stepping, crouching, typing & dangling
  const CLASSIC_CAT_PAWS = {
    stand: [
      '.MM.MM......MM.MM.',
      '.MM.MM......MM.MM.',
      '.SS.SS......SS.SS.',
    ],
    crouch: [
      '.MM.MM......MM.MM.',
      '.SS.SS......SS.SS.',
    ],
    walkA: [
      'MM..MM.....MM..MM.',
      'SS..MM.....SS..MM.',
      '....SS.........SS.',
    ],
    walkB: [
      '.MM..MM.....MM..MM',
      '.MM..SS.....MM..SS',
      '.SS.........SS....',
    ],
    dangle: [
      '.MM.MM......MM.MM.',
      '.MM.MM......MM.MM.',
      '.MM.SS......MM.SS.',
      '.SS.........SS....',
    ],
    dangle2: [
      '.MM.MM......MM.MM.',
      '.MM.MM......MM.MM.',
      '.SS.MM......SS.MM.',
      '....SS.........SS.',
    ],
    flailA: [
      'MM...MM....MM...MM',
      'SS...SS....SS...SS',
    ],
    flailB: [
      '..MM.MM....MM.MM..',
      '..SS.SS....SS.SS..',
    ],
    typeA: [
      'MM..MM......MM.MM.',
      'SS..MM......MM.MM.',
      '....SS......SS.SS.',
    ],
    typeB: [
      '.MM.MM......MM.MM.',
      '.MM.SS......MM.MM.',
      '.SS.........SS.SS.',
    ],
  };

  // Crisp flat Deepy-style & Clawd-style mini props @ px = 2
  const CHIBI_PROPS = {
    laptopA: [
      'Kg.............',
      '.Kga...........',
      '..Kg...........',
      '...Kag.........',
      '....Kg.........',
      '.....Kk........',
      '.....KkWkkWWkk.',
      '.....KKKKKKKKKK',
    ],
    laptopB: [
      'Ka.............',
      '.Kag...........',
      '..Ka...........',
      '...Kga.........',
      '....Ka.........',
      '.....Kk........',
      '.....KkkWWkkWk.',
      '.....KKKKKKKKKK',
    ],
    laptopBonk: [
      'KWa............',
      '.KWg...........',
      '..KWa..........',
      '...KWg.........',
      '....KW.........',
      '.....Kk........',
      '.....KWWWWWWWW.',
      '.....KKKKKKKKKK',
    ],
    monitor: [
      '.KKKKKKKKKK.',
      'KddddddddddK',
      'KdgggggddddK',
      'KdppddaaaadK',
      'KdggggdddddK',
      'KddddddddddK',
      '.KKKKKKKKKK.',
      '....KKKK....',
      '..KKKKKKKK..',
    ],
    keyboard: [
      '.kkkkkkkkkk.',
      'kWWWWWWWWWWk',
      '.kkkkkkkkkk.',
    ],
    codeA: [
      '..a...p..',
      '.a.....p.',
      '..a...p..',
      '....g....',
    ],
    codeB: [
      '....p....',
      '..a...g..',
      '.a.....g.',
      '..a......',
    ],
    checkBadge: [
      '..GGGGGG..',
      '.GggggggG.',
      'GggggggWgG',
      'GggWggWggG',
      'GgggWWgggG',
      '.GggggggG.',
      '..GGGGGG..',
    ],
    alertBadge: [
      '.OOOOOOOO.',
      'OyyyyyyyyO',
      'OyyyrrryyO',
      'OyyyrrryyO',
      'OyyyyyyyyO',
      'OyyyrrryyO',
      'OyyyyyyyyO',
      '.OOOyOOOO.',
      '...OO.....',
    ],
    nightcap: [
      '..aaaaaa....',
      '.aaaaaaaa...',
      'aaaaaaaaaa..',
      'WWWWWWWWWW..',
      '..........WW',
      '..........WW',
    ],
    sleepZ: [
      'OOOOOO',
      'OWWWWO',
      'OOOWOO',
      'OOWOOO',
      'OWWWWO',
      'OOOOOO',
    ],
    sleepBubA: [
      '.OO.',
      'OaaO',
      '.OO.',
    ],
    sleepBubB: [
      '..OO..',
      '.OaWO.',
      'OaaaaO',
      '.OOOO.',
    ],
    heart: [
      '.OO.OO.',
      'OrrOrrO',
      'OrrrrrO',
      '.OrrrO.',
      '..OrO..',
      '...O...',
    ],
    spark: [
      '...y...',
      '..yWy..',
      'yyWWWyy',
      '..yWy..',
      '...y...',
    ],
    note: [
      '...OOOO',
      '...OaaO',
      '...O..O',
      '.OOO..O',
      'OaaO..O',
      '.OO....',
    ],
  };

  function drawChibiCatTail(ctx, ox, oy, pose, timeSec, px) {
    const P = CHIBI_PAL;
    const isLoaf = pose.body === 'loaf';
    const isPuff = pose.tail === 'puff';
    const speed = isPuff ? 6.0 : (pose.tail === 'up' ? 3.0 : 1.8);
    const wave = Math.sin(timeSec * speed) * (isLoaf ? 0.25 : 1.2);

    // Classic sleek 2px-thick tail attached flush to right edge (x = ox + 18, zero gap!)
    const segs = isLoaf
      ? [[18, 12], [19, 12], [20, 11], [20, 10], [19, 9]]
      : [
          [18, 11],
          [19, 10],
          [20, 9],
          [20 + Math.round(wave * 0.4), 7],
          [20 + Math.round(wave * 0.8), 6],
          [19 + Math.round(wave), 4],
        ];
    for (let i = 0; i < segs.length; i++) {
      const [sx, sy] = segs[i];
      ctx.fillStyle = i === 0 ? P.S : P.M;
      ctx.fillRect(Math.round((ox + sx) * px), Math.round((oy + sy) * px), Math.ceil(2 * px) + 0.5, Math.ceil(2 * px) + 0.5);
    }
  }

  function drawChibiCatEyes(ctx, ox, oy, pose, gazeX, gazeY, px) {
    const P = CHIBI_PAL;
    const isLoaf = pose.body === 'loaf';
    const ey = oy + (isLoaf ? 8 : 5);
    const lx = ox + 4;
    const rx = ox + 12;
    const mode = pose.eyes || 'open';

    const rect = (x, y, w, h, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.round(x * px), Math.round(y * px), Math.ceil(w * px) + 0.5, Math.ceil(h * px) + 0.5);
    };

    const gx = Math.max(-1, Math.min(1, Math.round(gazeX)));
    const gy = Math.max(-1, Math.min(1, Math.round(gazeY)));

    const drawClassicEye = (ex, y0, h) => {
      // Crisp 2x3 classic rectangular eye (shifts +/-1px smoothly with cursor!)
      rect(ex + gx, y0 + (gy < 0 ? -1 : 0), 2, h, P.E);
    };

    const drawHappy = (ex, y0) => {
      rect(ex - 1, y0 + 2, 1, 1, P.E);
      rect(ex, y0 + 1, 2, 1, P.E);
      rect(ex + 2, y0 + 2, 1, 1, P.E);
    };

    const drawHalf = (ex, y0) => {
      rect(ex, y0 + 1, 2, 2, P.E);
    };

    const drawShut = (ex, y0) => {
      rect(ex - 1, y0 + 2, 3, 1, P.E);
    };

    if (mode === 'happy') {
      drawHappy(lx, ey);
      drawHappy(rx, ey);
    } else if (mode === 'shut' || mode === 'loafShut') {
      drawShut(lx, ey);
      drawShut(rx, ey);
    } else if (mode === 'half' || mode === 'loafHalf') {
      drawHalf(lx, ey);
      drawHalf(rx, ey);
    } else if (mode === 'squint') {
      rect(lx - 1, ey + 1, 3, 1, P.E);
      rect(rx, ey + 1, 3, 1, P.E);
    } else if (mode === 'winkL') {
      drawHappy(lx, ey);
      drawClassicEye(rx, ey, 3);
    } else if (mode === 'winkR') {
      drawClassicEye(lx, ey, 3);
      drawHappy(rx, ey);
    } else if (mode === 'wide') {
      rect(lx, ey - 1, 3, 4, P.E);
      rect(rx - 1, ey - 1, 3, 4, P.E);
    } else {
      drawClassicEye(lx, ey, 3);
      drawClassicEye(rx, ey, 3);
    }

    if (pose.mouth === 'yawn') {
      rect(ox + 8, ey + 4, 2, 2, P.S);
    }
  }

  function drawChibiGeminiCat(ctx, pose, timeSec, gazeX, gazeY) {
    const px = 2;
    const isLoaf = pose.body === 'loaf';
    const isLaptop = Boolean(pose.typingLaptop);
    const typeStep = pose.typeStep ?? -1; // -1=pause, 0=left paw, 1=right paw, 2=head-bonk double slam
    const isBonk = isLaptop && typeStep === 2;

    // Classic 18x16 cat @ px=2 inside 96x72 canvas:
    // Standing: ox=19, oy=16 (feet flush on y=32 -> 64px)
    // Typing: crouched low & leaning slightly forward over laptop (ox=18, oy=17; bonk: ox=17, oy=18)
    const ox = isBonk ? 17 : (isLaptop ? 18 : 19);
    const oy = isBonk ? 18 : (isLaptop ? 17 : 16);

    const fRect = (gx, gy, gw, gh, col) => {
      const x0 = Math.floor(gx * px);
      const y0 = Math.floor(gy * px);
      const x1 = Math.ceil((gx + gw) * px);
      const y1 = Math.ceil((gy + gh) * px);
      ctx.fillStyle = col;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    };

    // 1. Classic sleek animated tail flush to right side
    drawChibiCatTail(ctx, ox, oy, pose, timeSec, px);

    // 2. Classic 4 neat legs (or crouched back legs when leaning over laptop, tucked when loafing)
    if (!isLoaf && pose.legs) {
      if (isLaptop) {
        // Planted back legs flush on y=32 rim while front paws reach out to hammer the laptop!
        if (isBonk) {
          fRect(ox + 12, oy + 13, 2, 1, CHIBI_PAL.S);
          fRect(ox + 15, oy + 13, 2, 1, CHIBI_PAL.S);
        } else {
          fRect(ox + 12, oy + 13, 2, 1, CHIBI_PAL.M);
          fRect(ox + 15, oy + 13, 2, 1, CHIBI_PAL.M);
          fRect(ox + 12, oy + 14, 2, 1, CHIBI_PAL.S);
          fRect(ox + 15, oy + 14, 2, 1, CHIBI_PAL.S);
        }
      } else {
        let pawKey = 'stand';
        if (pose.legs === 'flailA') pawKey = 'flailA';
        else if (pose.legs === 'flailB') pawKey = 'flailB';
        else if (pose.legs === 'dangle') pawKey = 'dangle';
        else if (pose.legs === 'dangle2') pawKey = 'dangle2';
        else if (pose.legs === 'crouch') pawKey = 'crouch';
        else if (pose.legs === 'walkA') pawKey = 'walkA';
        else if (pose.legs === 'walkB') pawKey = 'walkB';
        else if (pose.paws === 'write1') pawKey = 'typeA';
        else if (pose.paws === 'write2') pawKey = 'typeB';
        drawGrid(ctx, CLASSIC_CAT_PAWS[pawKey] || CLASSIC_CAT_PAWS.stand, ox, oy + 13, px);
      }
    }

    // 3. Classic crisp ears & single-rect solid body (ZERO horizontal seams at any Windows DPI!)
    const earKey = isLoaf ? 'loaf' : (CLASSIC_CAT_EARS[pose.ears] ? pose.ears : 'stand');
    const earOy = isLoaf ? oy + 5 : oy;
    drawGrid(ctx, CLASSIC_CAT_EARS[earKey], ox, earOy, px);

    if (isLoaf) {
      fRect(ox, oy + 8, 18, 1, CHIBI_PAL.S);
      fRect(ox, oy + 9, 18, 7, CHIBI_PAL.M);
    } else {
      fRect(ox, oy + 3, 18, 10, CHIBI_PAL.M);
    }

    // 4. Front typing paws hammering the tilted laptop keyboard (or cheer/groom side paws)
    if (isLaptop) {
      if (typeStep === 0) {
        // Left paw SLAM onto keys + right paw cocked up ready!
        fRect(ox - 4, oy + 12, 3, 2, CHIBI_PAL.M);
        fRect(ox - 5, oy + 13, 2, 1, CHIBI_PAL.S);
        fRect(ox - 5, oy + 11, 1, 1, CHIBI_PAL.g); // key-tap spark
        fRect(ox - 1, oy + 10, 2, 2, CHIBI_PAL.M);
        fRect(ox - 2, oy + 10, 1, 1, CHIBI_PAL.S);
      } else if (typeStep === 1) {
        // Left paw cocked up + right paw SLAM onto keys!
        fRect(ox - 4, oy + 10, 2, 2, CHIBI_PAL.M);
        fRect(ox - 5, oy + 10, 1, 1, CHIBI_PAL.S);
        fRect(ox - 1, oy + 12, 3, 2, CHIBI_PAL.M);
        fRect(ox - 2, oy + 13, 2, 1, CHIBI_PAL.S);
        fRect(ox - 2, oy + 11, 1, 1, CHIBI_PAL.a); // key-tap spark
      } else if (typeStep === 2) {
        // HEAD-BONK + DOUBLE-PAW SLAM onto keyboard!
        fRect(ox - 4, oy + 11, 5, 2, CHIBI_PAL.M);
        fRect(ox - 5, oy + 12, 6, 1, CHIBI_PAL.S);
        fRect(ox - 5, oy + 9, 1, 1, CHIBI_PAL.y);
        fRect(ox - 1, oy + 9, 1, 1, CHIBI_PAL.W);
      } else {
        // Paused reading the glowing screen with both front paws resting on keyboard
        fRect(ox - 3, oy + 12, 2, 2, CHIBI_PAL.M);
        fRect(ox - 3, oy + 14, 2, 1, CHIBI_PAL.S);
        fRect(ox, oy + 12, 2, 2, CHIBI_PAL.M);
        fRect(ox, oy + 14, 2, 1, CHIBI_PAL.S);
      }
    } else if (pose.paws === 'cheer' || pose.paws === 'up') {
      const py = pose.paws === 'up' ? oy + 2 : oy + 5;
      fRect(ox - 2, py, 2, 3, CHIBI_PAL.M);
      fRect(ox + 18, py, 2, 3, CHIBI_PAL.M);
    } else if (pose.paws === 'groom1' || pose.paws === 'groom2') {
      const gy = pose.paws === 'groom2' ? oy + 6 : oy + 8;
      fRect(ox + 14, gy, 3, 2, CHIBI_PAL.S);
    }

    // 5. Crisp 2x3 dark eyes (looking down-left at the laptop screen while typing!)
    drawChibiCatEyes(ctx, ox, oy, pose, isLaptop ? -1 : gazeX, isLaptop ? 0 : gazeY, px);

    // 6. Cozy nightcap when sleeping
    if (isLoaf && pose.sleepHat) {
      drawGrid(ctx, CHIBI_PROPS.nightcap, ox + 3, oy + 1, 2);
    }
  }

  // --- Expressive 60fps Spring Physics + Roaming + Cursor Gaze Engine ---
  const mascotInstances = new WeakMap();
  let lastUserActivityAt = Date.now();
  let pointerClientX = -9999;
  let pointerClientY = -9999;

  // --- Live Composer Typing & Draft Tracker ---
  // Active typing (<1.5s since last key): smooth continuous paw tapping + floating code (Screenshot 1)
  // Paused with draft text in composer: laptop stays open, paws resting calmly (Screenshot 2)
  // Empty composer or prompt submitted: laptop closes and normal/working animations take over
  const typing = {
    lastKeyAt: 0,
    sessionStartAt: 0,
    submittedUntil: 0,
    hasDraft: false,
    draftCheckedAt: 0,
  };

  function isTypingInComposer(target) {
    const node = target && target.nodeType === 1 ? target : document.activeElement;
    if (!node || typeof node.closest !== 'function') return false;
    if (!node.closest('.surface-composer-card')) return false;
    return Boolean(
      node.matches?.('textarea, input, [contenteditable="true"], [contenteditable=""], [role="textbox"]') ||
      node.closest?.('[contenteditable="true"], [contenteditable=""], [role="textbox"]')
    );
  }

  function readComposerDraftText() {
    for (const card of document.querySelectorAll('.surface-composer-card')) {
      if (!card.isConnected) continue;
      const fields = card.querySelectorAll('textarea, input[type="text"], [contenteditable="true"], [contenteditable=""], [role="textbox"]');
      for (const f of fields) {
        if (f.tagName === 'TEXTAREA' || f.tagName === 'INPUT') {
          if ((f.value || '').trim().length > 0) return true;
        } else {
          const raw = (f.innerText || f.textContent || '').replace(/[\u200B-\u200D\uFEFF\s]/g, '');
          if (!raw.length) continue;
          const ph = (f.getAttribute('aria-placeholder') || f.getAttribute('data-placeholder') || '').replace(/\s/g, '');
          if (ph && raw === ph) continue;
          if (/^Askanything/i.test(raw) && raw.length < 48) continue;
          return true;
        }
      }
    }
    return false;
  }

  function hasComposerDraft(now = Date.now(), force = false) {
    if (force || now - typing.draftCheckedAt >= 180) {
      typing.hasDraft = readComposerDraftText();
      typing.draftCheckedAt = now;
    }
    return typing.hasDraft;
  }

  function markPromptSubmitted() {
    const now = Date.now();
    typing.lastKeyAt = 0;
    typing.sessionStartAt = 0;
    typing.hasDraft = false;
    typing.draftCheckedAt = now;
    typing.submittedUntil = now + 900;
  }

  function recordComposerStroke() {
    const now = Date.now();
    lastUserActivityAt = now;
    if (now - typing.lastKeyAt > 1500 || !typing.sessionStartAt) {
      typing.sessionStartAt = now;
    }
    typing.lastKeyAt = now;
    typing.submittedUntil = 0;
    typing.hasDraft = true;
    typing.draftCheckedAt = now;
    // Gentle subtle bounce while typing continuously (no gold spark interruption!)
    const step = Math.floor((now - typing.sessionStartAt) / 115) % 2;
    impulseSpring(0.55, -0.45, step === 0 ? -0.18 : 0.14);
    if (phys.roaming) {
      phys.roaming = false;
      phys.hopY = 0;
      phys.facing = 1;
    }
    if (anim.clip && !anim.clip.name.startsWith('pet') && anim.clip.name !== 'tickle') {
      anim.clip = null;
    }
  }

  function onComposerKeydown(e) {
    if (disposed || !prefs.showMascot || drag.active) return;
    if (!isTypingInComposer(e.target)) return;
    const k = e.key || '';
    if (!k) return;
    // Plain Enter (without Shift) submits the prompt -> close laptop & let other animations run!
    if (k === 'Enter' && !e.shiftKey && !e.isComposing) {
      markPromptSubmitted();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'Shift' || k === 'Control' || k === 'Alt' || k === 'Meta' || k === 'CapsLock' || k === 'Escape' || k === 'Tab') return;
    recordComposerStroke();
  }

  function onComposerInput(e) {
    if (disposed || !prefs.showMascot || drag.active) return;
    if (!isTypingInComposer(e.target)) return;
    const now = Date.now();
    const stillHasText = hasComposerDraft(now, true);
    if (!stillHasText) {
      // User cleared the composer -> stop typing smoothly & stow laptop quickly
      typing.lastKeyAt = Math.min(typing.lastKeyAt, now - 1250);
      return;
    }
    if (now - typing.lastKeyAt > 90) {
      recordComposerStroke();
    }
  }

  function onComposerSubmitClick(e) {
    if (disposed) return;
    const btn = e.target?.closest?.('.surface-composer-card button');
    if (!btn) return;
    const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('data-testid') || ''} ${btn.title || ''}`;
    if (btn.type === 'submit' || /send|submit|arrow/i.test(label)) {
      markPromptSubmitted();
    }
  }

  function getUserLaptopState(now = Date.now()) {
    if (now < typing.submittedUntil) return { open: false, active: false };
    const active = now - typing.lastKeyAt < 1500;
    const draft = hasComposerDraft(now);
    return { open: active || draft, active };
  }

  function isUserTypingNow(now = Date.now()) {
    return getUserLaptopState(now).open;
  }

  function onUserActivity() {
    lastUserActivityAt = Date.now();
  }
  function onPointerTrack(e) {
    pointerClientX = e.clientX;
    pointerClientY = e.clientY;
  }
  window.addEventListener('pointerdown', onUserActivity, { passive: true });
  window.addEventListener('keydown', onUserActivity, { passive: true });
  window.addEventListener('keydown', onComposerKeydown, { capture: true, passive: true });
  window.addEventListener('input', onComposerInput, { capture: true, passive: true });
  window.addEventListener('click', onComposerSubmitClick, { capture: true, passive: true });
  window.addEventListener('pointermove', onPointerTrack, { passive: true });

  function isAgentWorking() {
    return Boolean(
      document.querySelector(
        '.surface-composer-card button[aria-label*="Stop" i], ' +
        '.surface-composer-card button[aria-label*="Cancel" i], ' +
        '.surface-composer-card [data-testid*="stop" i], ' +
        '[data-agy-working="true"]'
      )
    );
  }

  function hasPendingApproval() {
    return Boolean(
      document.querySelector(
        '[data-testid*="approval" i] button, ' +
        'button[aria-label*="Allow" i], ' +
        'button[aria-label*="Approve" i]'
      )
    );
  }

  const WORK_SCENES = ['laptop', 'write', 'laptop', 'readBook', 'blueprint', 'ideaBulb', 'coffeeSip'];
  const IDLE_CLIPS = ['laptopCode', 'groom', 'yawnStretch', 'eatFish', 'chaseDot', 'butterfly', 'coffeeBreak', 'catLoaf'];
  const PET_CLIPS = ['petHeart', 'petCheer', 'petDonut', 'petFish'];

  // Continuous 60fps spring & roaming physics state
  const phys = {
    sx: 1, sy: 1, svx: 0, svy: 0,
    tilt: 0, tv: 0,
    gazeX: 0, gazeY: 0,
    facing: 1, // 1 = right, -1 = left
    hopY: 0,
    // Gentle composer rim roaming
    roaming: false,
    roamRightPx: 10,
    roamTargetRightPx: 10,
    roamNextAt: Date.now() + 20000,
    roamPhase: 0,
    lastHopStep: -1,
    wasSleeping: false,
    hadApproval: false,
    lastTapAt: 0,
    tapCombo: 0,
  };

  function impulseSpring(dsx, dsy, dtilt = 0) {
    phys.svx += dsx;
    phys.svy += dsy;
    phys.tv += dtilt;
  }

  const anim = {
    tick: 0,
    wasWorking: false,
    workStartedAt: 0,
    workScene: 'write',
    workSceneStart: 0,
    workSceneDur: 55,
    clip: null,
    lastIdleClip: '',
    nextIdleClipTick: 85,
    petIdx: 0,
    nextBlinkTick: 32,
    blinkEndTick: 0,
    gaze: 'open',
    nextGazeTick: 28,
    earTwitchEnd: 0,
    earTwitchDir: 'L',
    nextEarTick: 48,
    tailPose: 'up',
    nextTailTick: 18,
  };

  function pickNonRepeating(list, last) {
    if (!list.length) return '';
    if (list.length === 1) return list[0];
    const pool = list.filter(x => x !== last);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function startClip(name, durTicks) {
    anim.clip = { name, startTick: anim.tick, dur: durTicks };
  }

  function triggerPetReaction(side = 'center') {
    const now = Date.now();
    lastUserActivityAt = now;
    if (now - phys.lastTapAt < 460) {
      phys.tapCombo += 1;
    } else {
      phys.tapCombo = 1;
    }
    phys.lastTapAt = now;

    if (phys.tapCombo >= 2) {
      // Giggly tickle reaction!
      startClip('tickle', 24);
      impulseSpring(3.4, -2.8, side === 'left' ? 2.4 : -2.4);
      playSfx('tickle');
      return;
    }

    if (side === 'left') {
      startClip('tapLeft', 18);
      impulseSpring(2.6, -2.2, 2.2);
      playSfx('pet');
    } else if (side === 'right') {
      startClip('tapRight', 18);
      impulseSpring(2.6, -2.2, -2.2);
      playSfx('pet');
    } else {
      const name = PET_CLIPS[anim.petIdx % PET_CLIPS.length];
      anim.petIdx += 1;
      startClip(name, name === 'petDonut' || name === 'petFish' ? 28 : 22);
      impulseSpring(2.8, -2.4, 0);
      playSfx('pet');
    }
  }

  function advanceAnimState() {
    anim.tick += 1;
    const t = anim.tick;
    const now = Date.now();
    const working = isAgentWorking();

    // Detect approval prompt chime while working
    const approvalNow = working && hasPendingApproval();
    if (approvalNow && !phys.hadApproval) {
      playSfx('approval');
    }
    phys.hadApproval = approvalNow;

    // Detect work start / finish transitions
    if (working && !anim.wasWorking) {
      anim.wasWorking = true;
      anim.workStartedAt = now;
      typing.lastKeyAt = 0;
      typing.sessionStartAt = 0;
      phys.roaming = false;
      phys.facing = 1;
      if (anim.clip && !anim.clip.name.startsWith('pet') && anim.clip.name !== 'tickle') anim.clip = null;
      anim.workScene = pickNonRepeating(WORK_SCENES, anim.workScene);
      anim.workSceneStart = t;
      anim.workSceneDur = 48 + Math.floor(Math.random() * 28);
    } else if (!working && anim.wasWorking) {
      anim.wasWorking = false;
      const workedMs = now - anim.workStartedAt;
      if (workedMs >= 1400 && (!anim.clip || (!anim.clip.name.startsWith('pet') && anim.clip.name !== 'tickle'))) {
        startClip('celebrate', 26);
        impulseSpring(-2.0, 2.6, 0);
        playSfx('done');
      }
      anim.nextIdleClipTick = t + 85 + Math.floor(Math.random() * 55);
      phys.roamNextAt = now + 18000 + Math.floor(Math.random() * 14000);
    }

    // Rotate work scenes smoothly without repeating back-to-back
    if (working && t - anim.workSceneStart >= anim.workSceneDur) {
      anim.workScene = pickNonRepeating(WORK_SCENES, anim.workScene);
      anim.workSceneStart = t;
      anim.workSceneDur = 48 + Math.floor(Math.random() * 28);
    }

    // Subtle rhythmic head-bonk spring pulse when agent codes on laptop
    if (working && anim.workScene === 'laptop' && !drag.active) {
      const wt = t - anim.workSceneStart;
      if (wt % 16 === 13) {
        impulseSpring(1.7, -1.4, -0.7);
      }
    }

    // Expire finished clips
    if (anim.clip && t - anim.clip.startTick >= anim.clip.dur) {
      anim.clip = null;
    }

    // Organic idle micro-behaviors
    if (t >= anim.nextBlinkTick) {
      anim.blinkEndTick = t + 2;
      anim.nextBlinkTick = t + 28 + Math.floor(Math.random() * 40);
    }
    if (t >= anim.nextGazeTick) {
      const gazes = ['open', 'open', 'open', 'openL', 'openR', 'up'];
      anim.gaze = gazes[Math.floor(Math.random() * gazes.length)];
      anim.nextGazeTick = t + 20 + Math.floor(Math.random() * 34);
    }
    if (t >= anim.nextEarTick) {
      anim.earTwitchEnd = t + 3;
      anim.earTwitchDir = Math.random() < 0.5 ? 'L' : 'R';
      anim.nextEarTick = t + 42 + Math.floor(Math.random() * 55);
    }
    if (t >= anim.nextTailTick) {
      const tails = ['up', 'sway', 'curl'];
      anim.tailPose = pickNonRepeating(tails, anim.tailPose);
      anim.nextTailTick = t + 14 + Math.floor(Math.random() * 14);
    }

    // Sleep & Waking transition
    const userTyping = isUserTypingNow(now);
    const sleeping = !working && !userTyping && !phys.roaming && !anim.clip && (now - lastUserActivityAt > 75000);
    if (phys.wasSleeping && !sleeping && !working && !drag.active) {
      startClip('waking', 13);
      impulseSpring(1.8, -1.4, 0);
    }
    phys.wasSleeping = sleeping;

    // Launch varied idle micro-stories when awake, calm & not roaming
    if (!working && !userTyping && !sleeping && !phys.roaming && !anim.clip && !drag.active && t >= anim.nextIdleClipTick) {
      const picked = pickNonRepeating(IDLE_CLIPS, anim.lastIdleClip);
      anim.lastIdleClip = picked;
      const durs = {
        laptopCode: 44,
        groom: 32,
        yawnStretch: 36,
        eatFish: 40,
        chaseDot: 34,
        butterfly: 38,
        coffeeBreak: 36,
        catLoaf: 42,
      };
      startClip(picked, durs[picked] || 32);
      anim.nextIdleClipTick = t + 100 + Math.floor(Math.random() * 85);
    }

    return { t, now, working, sleeping };
  }

  function stepSpringAndRoam(dtSec, nowMs) {
    const dt = Math.min(0.05, Math.max(0.004, dtSec));

    // Damped harmonic spring for scale (squash & stretch)
    const kS = 240;
    const dS = 16;
    phys.svx += ((1 - phys.sx) * kS - phys.svx * dS) * dt;
    phys.svy += ((1 - phys.sy) * kS - phys.svy * dS) * dt;
    phys.sx = Math.max(0.72, Math.min(1.34, phys.sx + phys.svx * dt));
    phys.sy = Math.max(0.70, Math.min(1.32, phys.sy + phys.svy * dt));

    // Damped spring for pendulum tilt
    const targetTilt = drag.active
      ? Math.max(-0.42, Math.min(0.42, -drag.vx * 0.042))
      : 0;
    const kT = drag.active ? 140 : 190;
    const dT = drag.active ? 10 : 14;
    phys.tv += ((targetTilt - phys.tilt) * kT - phys.tv * dT) * dt;
    phys.tilt = Math.max(-0.5, Math.min(0.5, phys.tilt + phys.tv * dt));

    // Gentle auto-roaming along composer rim when idle
    const pos = prefs.mascotPos || { mode: 'rim', rightPx: 10 };
    const working = isAgentWorking();
    const canRoam =
      prefs.showMascot &&
      prefs.roamEnabled !== false &&
      pos.mode === 'rim' &&
      !drag.active &&
      !drag.dropping &&
      !working &&
      !isUserTypingNow(nowMs) &&
      !phys.wasSleeping &&
      !anim.clip;

    if (!canRoam && phys.roaming) {
      phys.roaming = false;
      phys.hopY = 0;
    }

    if (canRoam && !phys.roaming && nowMs >= phys.roamNextAt) {
      const comp = findVisibleComposerCard();
      if (comp && comp.rect.width > 260) {
        const cardW = comp.rect.width;
        const maxRight = Math.max(16, Math.round(cardW - 110));
        // Avoid New Conversation left "This Computer | No Project" pills
        const isHome = Boolean(document.querySelector('[data-testid="home-greeting"]'));
        const roamMaxRight = isHome ? Math.min(maxRight, Math.max(40, Math.round(cardW - 240))) : maxRight;
        const curR = Number.isFinite(phys.roamRightPx) ? phys.roamRightPx : (pos.rightPx ?? 10);
        // Pick a relaxed nearby destination 45..160px away
        const dir = curR < 40 ? 1 : curR > roamMaxRight - 40 ? -1 : (Math.random() < 0.5 ? 1 : -1);
        const dist = 48 + Math.random() * 115;
        let nextR = Math.max(6, Math.min(roamMaxRight, Math.round(curR + dir * dist)));
        // Keep a polite gap from the Habitat Prop if enabled
        if (prefs.showHabitat !== false) {
          const habPct = Number(prefs.habitatPos?.pct ?? 84);
          const habRight = Math.round(((100 - habPct) / 100) * Math.max(0, cardW - 48));
          if (Math.abs(nextR - habRight) < 46) {
            nextR = Math.max(6, Math.min(roamMaxRight, nextR + (nextR >= habRight ? 50 : -50)));
          }
        }
        if (Math.abs(nextR - curR) >= 24) {
          phys.roaming = true;
          phys.roamRightPx = curR;
          phys.roamTargetRightPx = nextR;
          phys.facing = nextR > curR ? -1 : 1; // moving left (higher rightPx) faces left (-1)
          phys.roamPhase = 0;
          phys.lastHopStep = -1;
        } else {
          phys.roamNextAt = nowMs + 16000;
        }
      } else {
        phys.roamNextAt = nowMs + 16000;
      }
    }

    if (phys.roaming) {
      const diff = phys.roamTargetRightPx - phys.roamRightPx;
      const stepDist = 42 * dt; // calm 42 px/s stroll
      phys.roamPhase += dt * 7.8;
      const hopStep = Math.floor(phys.roamPhase / Math.PI);
      if (hopStep !== phys.lastHopStep) {
        phys.lastHopStep = hopStep;
        impulseSpring(-0.6, 0.8, 0);
        playSfx('hop');
      }
      phys.hopY = -Math.abs(Math.sin(phys.roamPhase)) * 5.5;
      if (Math.abs(diff) <= stepDist) {
        phys.roamRightPx = phys.roamTargetRightPx;
        phys.roaming = false;
        phys.hopY = 0;
        phys.facing = 1;
        impulseSpring(1.2, -1.0, 0);
        phys.roamNextAt = nowMs + 22000 + Math.floor(Math.random() * 18000);
        // Update visible rim mascots to settled position
        for (const wrap of document.querySelectorAll(`.${MASCOT_CLASS}:not([data-free="1"]):not([data-dragging="1"])`)) {
          wrap.style.right = `${Math.round(phys.roamRightPx)}px`;
        }
      } else {
        phys.roamRightPx += Math.sign(diff) * stepDist;
        for (const wrap of document.querySelectorAll(`.${MASCOT_CLASS}:not([data-free="1"]):not([data-dragging="1"])`)) {
          wrap.style.right = `${Math.round(phys.roamRightPx)}px`;
        }
      }
    } else {
      phys.hopY *= 0.8;
      if (Math.abs(phys.hopY) < 0.1) phys.hopY = 0;
    }

    // Smooth live cursor eye tracking toward pointer
    const firstMascot = document.querySelector(`.${MASCOT_CLASS}`);
    let targetGx = 0;
    let targetGy = 0;
    if (firstMascot && pointerClientX > -5000 && !phys.wasSleeping && !drag.active) {
      const r = firstMascot.getBoundingClientRect();
      const dx = pointerClientX - (r.left + r.width * 0.5);
      const dy = pointerClientY - (r.top + r.height * 0.62);
      const d = Math.hypot(dx, dy);
      if (d < 340 && d > 14) {
        targetGx = Math.max(-1, Math.min(1, (dx * phys.facing) / 95));
        targetGy = Math.max(-1, Math.min(1, dy / 95));
      }
    }
    const lerp = Math.min(1, dt * 10);
    phys.gazeX += (targetGx - phys.gazeX) * lerp;
    phys.gazeY += (targetGy - phys.gazeY) * lerp;
  }

  function composePose(ctxState) {
    const { t, working, sleeping } = ctxState;
    const pose = {
      body: 'stand',
      ears: 'stand',
      eyes: t < anim.blinkEndTick ? 'half' : anim.gaze,
      mouth: null,
      legs: 'stand',
      tail: anim.tailPose,
      paws: null,
      clawL: 'stub',
      clawR: 'stub',
      prop1: null,
      prop2: null,
      sym: null,
      shadow: 'w12',
      dy: 0,
    };

    if (t < anim.earTwitchEnd) {
      pose.ears = anim.earTwitchDir === 'L' ? 'twitchL' : 'twitchR';
    }

    // 0. Dragging / Mid-air Dangle Physics
    if (drag.active || drag.dropping) {
      const speed = Math.hypot(drag.vx, drag.vy);
      const fastSwing = speed > 7;
      pose.shadow = null;
      pose.ears = 'airplane';
      pose.tail = 'puff';
      pose.legs = fastSwing
        ? (t % 2 === 0 ? 'flailA' : 'flailB')
        : (t % 4 < 2 ? 'dangle' : 'dangle2');
      pose.eyes = fastSwing ? 'squint' : 'wide';
      pose.body = drag.vx > 3.5 ? 'leanL' : drag.vx < -3.5 ? 'leanR' : 'stand';
      if (fastSwing || drag.dropping) {
        pose.paws = 'up';
        pose.clawL = 'up';
        pose.clawR = 'up';
      }
      if (fastSwing || (drag.active && t - drag.startTick > 14)) {
        pose.sym = 'sweat';
      }
      return pose;
    }

    // 0.5 Live User Typing & Draft Laptop Companion
    // Active typing (<1.5s): continuous smooth paw tapping + floating code (no distracting gold spark!)
    // Paused with text in composer: laptop stays open calmly with resting paws until submitted or cleared
    const nowMs = ctxState.now || Date.now();
    const laptopSt = !working ? getUserLaptopState(nowMs) : { open: false, active: false };
    const hasPetClip = anim.clip && (anim.clip.name.startsWith('pet') || anim.clip.name === 'tickle');
    if (laptopSt.open && !hasPetClip) {
      const step = laptopSt.active
        ? Math.floor((nowMs - (typing.sessionStartAt || nowMs)) / 115) % 2
        : -1;
      pose.typingLaptop = true;
      pose.typeStep = step;
      pose.typeTurbo = false;
      pose.body = 'stand';
      pose.legs = 'crouch';
      pose.ears = laptopSt.active && step === 0 ? 'nod' : 'stand';
      pose.eyes = t < anim.blinkEndTick ? 'half' : 'openL';
      pose.tail = laptopSt.active ? 'up' : 'sway';
      pose.paws = step === 0 ? 'write1' : (step === 1 ? 'write2' : null);
      pose.clawL = step === 0 ? 'front' : 'stub';
      pose.clawR = step === 1 ? 'write1' : (step === 0 ? 'write2' : 'stub');
      pose.prop1 = step === 1 ? 'laptop1' : 'laptop0';
      pose.sym = null;
      return pose;
    }

    // 1. Active clip (Petting, Landing, Celebration, or Idle Story)
    if (anim.clip) {
      const lt = t - anim.clip.startTick;
      const name = anim.clip.name;

      if (name === 'landSquash') {
        pose.body = lt < 4 ? 'squash' : 'stand';
        pose.legs = lt < 4 ? 'crouch' : 'stand';
        pose.ears = lt < 4 ? 'nod' : 'stand';
        pose.eyes = lt < 3 ? 'squint' : 'open';
        pose.tail = lt < 4 ? 'curl' : 'up';
        return pose;
      }

      if (name === 'waking') {
        pose.body = lt < 7 ? 'stretch' : 'stand';
        pose.ears = lt < 5 ? 'nod' : 'stand';
        pose.eyes = lt < 5 ? 'squint' : lt < 9 ? 'half' : 'open';
        pose.mouth = lt >= 2 && lt <= 7 ? 'yawn' : null;
        pose.tail = 'puff';
        pose.sym = lt < 8 ? 'tilde' : null;
        return pose;
      }

      if (name === 'tapLeft' || name === 'tapRight') {
        pose.ears = name === 'tapLeft' ? 'twitchL' : 'twitchR';
        pose.eyes = name === 'tapLeft' ? 'winkL' : 'winkR';
        pose.tail = 'up';
        pose.sym = lt < 12 ? 'heart' : null;
        return pose;
      }

      if (name === 'tickle') {
        pose.ears = lt % 4 < 2 ? 'twitchL' : 'twitchR';
        pose.eyes = 'happy';
        pose.paws = 'cheer';
        pose.clawL = 'up';
        pose.clawR = 'up';
        pose.tail = 'puff';
        pose.sym = lt % 6 < 3 ? 'heart' : 'note';
        return pose;
      }

      if (name === 'petHeart') {
        pose.body = lt % 6 < 3 ? 'squash' : 'stand';
        pose.ears = 'nod';
        pose.eyes = 'happy';
        pose.tail = lt % 4 < 2 ? 'up' : 'puff';
        pose.paws = 'cheer';
        pose.clawL = 'up';
        pose.clawR = 'up';
        pose.dy = lt < 4 ? -1 : 0;
        pose.sym = 'heart';
        return pose;
      }

      if (name === 'petCheer') {
        pose.body = lt % 6 < 2 ? 'squash' : 'stand';
        pose.ears = lt % 6 < 3 ? 'stand' : 'nod';
        pose.eyes = 'happy';
        pose.paws = 'up';
        pose.clawL = 'up';
        pose.clawR = 'up';
        pose.tail = 'puff';
        pose.dy = (lt === 3 || lt === 4 || lt === 11 || lt === 12) ? -1 : 0;
        pose.sym = lt % 8 < 4 ? 'note' : 'spark';
        return pose;
      }

      if (name === 'petDonut') {
        pose.body = lt > 18 ? 'squash' : 'stand';
        pose.legs = lt > 18 ? 'crouch' : 'stand';
        pose.ears = lt % 6 < 3 ? 'nod' : 'stand';
        pose.eyes = lt > 16 ? 'happy' : 'wide';
        pose.prop1 = lt < 15 ? 'donut0' : 'donut1';
        pose.tail = 'up';
        pose.sym = lt > 18 ? 'heart' : null;
        return pose;
      }

      if (name === 'petFish' || name === 'eatFish') {
        const done = lt >= 22;
        pose.body = done ? 'stand' : 'squash';
        pose.legs = done ? 'stand' : 'crouch';
        pose.ears = done ? 'stand' : 'nod';
        pose.eyes = done ? 'happy' : (lt % 6 < 3 ? 'half' : 'openR');
        pose.prop1 = lt < 20 ? 'fishDish' : 'fishBone';
        pose.tail = lt % 6 < 3 ? 'sway' : 'up';
        pose.sym = done ? 'heart' : null;
        return pose;
      }

      if (name === 'celebrate') {
        const hop = lt === 2 || lt === 3 || lt === 10 || lt === 11;
        pose.body = (lt === 1 || lt === 9) ? 'squash' : 'stand';
        pose.ears = hop ? 'stand' : 'nod';
        pose.eyes = 'happy';
        pose.paws = 'cheer';
        pose.clawL = 'up';
        pose.clawR = 'up';
        pose.tail = 'puff';
        pose.dy = hop ? -1 : 0;
        pose.sym = lt < 14 ? 'spark' : 'heart';
        return pose;
      }

      if (name === 'laptopCode') {
        const bonk = lt % 14 === 11 || lt % 14 === 12;
        const pause = lt >= 36;
        pose.typingLaptop = true;
        pose.typeStep = pause ? -1 : (bonk ? 2 : (lt % 4 < 2 ? 0 : 1));
        pose.typeTurbo = bonk;
        pose.body = bonk ? 'squash' : 'stand';
        pose.legs = 'crouch';
        pose.ears = bonk ? 'nod' : 'stand';
        pose.eyes = bonk ? 'squint' : (pause ? 'happy' : (t < anim.blinkEndTick ? 'half' : 'openL'));
        pose.tail = bonk ? 'puff' : 'sway';
        pose.clawL = lt % 4 < 2 ? 'front' : 'stub';
        pose.clawR = lt % 4 < 2 ? 'write1' : 'write2';
        pose.prop1 = lt % 4 < 2 ? 'laptop0' : 'laptop1';
        return pose;
      }

      if (name === 'groom') {
        pose.ears = 'nod';
        pose.eyes = 'shut';
        pose.paws = lt % 6 < 3 ? 'groom1' : 'groom2';
        pose.tail = 'curl';
        pose.sym = lt > 10 && lt < 24 ? 'note' : null;
        return pose;
      }

      if (name === 'yawnStretch') {
        if (lt < 15) {
          pose.ears = lt < 11 ? 'nod' : 'stand';
          pose.eyes = lt >= 2 && lt <= 11 ? 'shut' : 'half';
          pose.mouth = lt >= 3 && lt <= 11 ? 'yawn' : 'small';
          pose.tail = lt >= 3 && lt <= 11 ? 'puff' : 'curl';
          pose.body = 'stand';
          pose.sym = lt >= 5 && lt <= 11 ? 'tilde' : null;
        } else {
          pose.body = 'stretch';
          pose.ears = 'stand';
          pose.eyes = 'shut';
          pose.tail = 'puff';
          pose.sym = lt < 28 ? 'tilde' : null;
        }
        return pose;
      }

      if (name === 'chaseDot') {
        pose.ears = 'airplane';
        pose.body = lt % 8 < 4 ? 'squash' : 'stretch';
        pose.legs = lt % 8 < 4 ? 'walkA' : 'walkB';
        pose.eyes = 'wide';
        pose.tail = 'puff';
        pose.prop1 = lt % 9 < 3 ? 'laser0' : lt % 9 < 6 ? 'laser1' : 'laser2';
        pose.sym = lt % 12 < 4 ? 'spark' : null;
        return pose;
      }

      if (name === 'butterfly') {
        const landed = lt >= 20 && lt <= 30;
        pose.ears = landed ? 'nod' : 'stand';
        pose.eyes = landed ? 'up' : (lt % 8 < 4 ? 'upR' : 'openR');
        pose.tail = 'sway';
        pose.prop1 = landed ? 'bfRest' : (lt % 4 < 2 ? 'bfUp' : 'bfDn');
        pose.sym = landed ? 'spark' : null;
        return pose;
      }

      if (name === 'coffeeBreak') {
        pose.eyes = lt > 12 ? 'happy' : 'openR';
        pose.ears = lt % 10 < 5 ? 'nod' : 'stand';
        pose.prop1 = lt % 8 < 4 ? 'hotCup0' : 'hotCup1';
        pose.clawR = 'front';
        pose.tail = 'curl';
        pose.sym = lt > 16 ? 'heart' : null;
        return pose;
      }

      if (name === 'catLoaf') {
        pose.body = 'loaf';
        pose.ears = 'loaf';
        pose.legs = null;
        pose.shadow = 'w14';
        pose.tail = 'loaf';
        pose.eyes = lt > 8 && lt < 32 ? 'loafShut' : 'loafHalf';
        pose.sym = lt > 14 && lt < 30 ? 'dozeZ0' : null;
        return pose;
      }
    }

    // 2. Working Mode — Laptop Hacking + Deepy Desktop Coding (lively paw-tap & periodic head-bonk!)
    if (working) {
      const wt = t - anim.workSceneStart;
      const scene = anim.workScene;

      if (scene === 'laptop') {
        const bonk = wt % 16 === 13 || wt % 16 === 14;
        const step = bonk ? 2 : (wt % 4 < 2 ? 0 : 1);
        pose.typingLaptop = true;
        pose.typeStep = step;
        pose.typeTurbo = bonk || (wt % 16 >= 8);
        pose.body = bonk ? 'squash' : 'stand';
        pose.legs = 'crouch';
        pose.ears = bonk ? 'airplane' : (wt % 8 < 4 ? 'stand' : 'nod');
        pose.eyes = bonk ? 'squint' : (wt % 20 === 0 ? 'half' : 'openL');
        pose.tail = bonk ? 'puff' : (wt % 10 < 5 ? 'up' : 'sway');
        pose.paws = step === 0 ? 'write1' : 'write2';
        pose.clawL = step === 0 ? 'front' : 'stub';
        pose.clawR = step === 1 ? 'write1' : 'write2';
        pose.prop1 = step === 0 ? 'laptop0' : 'laptop1';
        return pose;
      }

      if (scene === 'write') {
        pose.legs = 'crouch';
        pose.body = wt % 12 < 6 ? 'stand' : 'turnR';
        pose.ears = wt % 10 < 5 ? 'stand' : 'nod';
        pose.eyes = wt % 18 === 0 ? 'half' : 'openR';
        pose.paws = wt % 6 < 3 ? 'write1' : 'write2';
        pose.clawR = wt % 6 < 3 ? 'write1' : 'write2';
        pose.tail = wt % 14 < 7 ? 'sway' : 'curl';
        pose.prop1 = 'sheet';
        pose.prop2 = wt % 6 < 3 ? 'quill1' : 'quill2';
        return pose;
      }

      if (scene === 'readBook') {
        pose.body = wt % 24 < 12 ? 'leanR' : 'stand';
        pose.ears = 'stand';
        pose.eyes = wt % 16 < 5 ? 'openR' : wt % 16 < 10 ? 'openL' : wt % 16 < 14 ? 'upR' : 'half';
        pose.paws = wt % 8 < 4 ? 'write1' : 'write2';
        pose.tail = 'curl';
        pose.prop1 = wt % 14 < 10 ? 'book0' : 'book1';
        pose.clawR = 'front';
        return pose;
      }

      if (scene === 'blueprint') {
        pose.body = 'turnR';
        pose.ears = wt % 20 < 2 ? 'twitchR' : 'stand';
        pose.eyes = wt % 18 < 10 ? 'squint' : 'openR';
        pose.paws = wt % 6 < 3 ? 'write1' : 'write2';
        pose.tail = 'up';
        pose.prop1 = 'blueprint';
        pose.sym = (wt > 18 && wt < 32) ? 'q' : null;
        return pose;
      }

      if (scene === 'ideaBulb') {
        const eureka = wt >= 24;
        pose.body = eureka && wt < 28 ? 'squash' : 'stand';
        pose.dy = (wt === 27 || wt === 28) ? -1 : 0;
        pose.ears = eureka ? 'stand' : 'nod';
        pose.eyes = eureka ? (wt < 33 ? 'wide' : 'happy') : (wt % 12 < 6 ? 'upL' : 'up');
        pose.tail = eureka ? 'puff' : 'sway';
        pose.paws = eureka && wt < 36 ? 'cheer' : null;
        pose.clawL = eureka && wt < 36 ? 'up' : 'stub';
        pose.clawR = eureka && wt < 36 ? 'up' : 'stub';
        pose.prop1 = eureka ? 'bulbOn' : 'bulbOff';
        return pose;
      }

      // coffeeSip
      pose.body = 'stand';
      pose.ears = wt % 16 < 6 ? 'nod' : 'stand';
      pose.eyes = wt % 20 < 14 ? 'openR' : 'half';
      pose.tail = 'curl';
      pose.clawR = 'front';
      pose.prop1 = wt < 28 ? (wt % 8 < 4 ? 'hotCup0' : 'hotCup1') : (wt % 10 < 5 ? 'hourglass0' : 'hourglass1');
      return pose;
    }

    // 3. Sleeping Mode (idle > 75s)
    if (sleeping) {
      pose.body = 'loaf';
      pose.ears = 'loaf';
      pose.legs = null;
      pose.shadow = 'w14';
      pose.tail = 'loaf';
      pose.sleepHat = true;
      const peek = t % 90 >= 84;
      pose.eyes = peek ? 'loafHalf' : 'loafShut';
      const zPhase = Math.floor(t / 7) % 3;
      pose.sym = zPhase === 0 ? 'dozeZ0' : zPhase === 1 ? 'dozeZ1' : 'dozeZ2';
      pose.prop2 = t % 16 < 8 ? 'sleepBubble0' : 'sleepBubble1';
      return pose;
    }

    // 4. Gentle Composer Rim Roaming
    if (phys.roaming) {
      pose.legs = Math.floor(phys.roamPhase / 1.5) % 2 === 0 ? 'walkA' : 'walkB';
      pose.ears = 'stand';
      pose.tail = 'up';
      pose.eyes = t < anim.blinkEndTick ? 'half' : 'open';
      return pose;
    }

    return pose;
  }

  function renderMascotFrame(canvas, ctxState) {
    const dpr = window.devicePixelRatio || 1;
    const cssW = 96;
    const cssH = 72;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cssW, cssH);

    const pose = composePose(ctxState);
    const timeSec = (ctxState.now || Date.now()) / 1000;
    const approvalNow = ctxState.working && phys.hadApproval;

    // Keep pixel art razor-sharp when idle (snap near-1.0 scales to exact 1.0 to avoid subpixel seams!)
    const activeSpring = Math.abs(phys.sx - 1) > 0.015 || Math.abs(phys.sy - 1) > 0.015 || Math.abs(phys.tilt) > 0.01;
    const totalSx = activeSpring ? phys.sx : 1;
    const totalSy = activeSpring ? phys.sy : 1;
    const pivotX = 56;
    const pivotY = 64;
    const hopOffsetPx = Math.round(phys.hopY + (pose.dy || 0) * 2);

    // Ground shadow stays anchored on rim (hidden when lifted mid-air)
    if (pose.shadow) {
      ctx.save();
      ctx.fillStyle = 'rgba(14, 11, 24, 0.28)';
      const sw = pose.shadow === 'w14' ? 44 : 38;
      const shrink = Math.max(0.65, 1 + hopOffsetPx * 0.03);
      ctx.beginPath();
      ctx.ellipse(pivotX, pivotY, (sw * shrink) / 2, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw tilted glowing mini laptop OR Deepy-style desktop monitor + keyboard
    if (!drag.active && !approvalNow) {
      const mPx = 2;
      if (pose.typingLaptop) {
        const step = pose.typeStep ?? -1;
        const lapSprite = step === 2
          ? CHIBI_PROPS.laptopBonk
          : (step === 1 ? CHIBI_PROPS.laptopB : CHIBI_PROPS.laptopA);
        ctx.save();
        const gPulse = step === 2 ? 0.24 : (step >= 0 ? 0.16 : 0.10);
        const lGrad = ctx.createRadialGradient(20, 54, 2, 24, 54, 22);
        lGrad.addColorStop(0, `rgba(52, 211, 153, ${gPulse})`);
        lGrad.addColorStop(0.6, `rgba(96, 165, 250, ${(gPulse * 0.45).toFixed(3)})`);
        lGrad.addColorStop(1, 'rgba(52, 211, 153, 0)');
        ctx.fillStyle = lGrad;
        ctx.beginPath();
        ctx.arc(22, 54, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        drawGrid(ctx, lapSprite, 4, 24, mPx);
        if (step >= 0) {
          const codeFloat = Math.round(Math.sin(timeSec * (pose.typeTurbo ? 7.5 : 4.8)) * 1.4);
          const codeSprite = (step === 1 || step === 2) ? CHIBI_PROPS.codeB : CHIBI_PROPS.codeA;
          drawGrid(ctx, codeSprite, 4, 16 + codeFloat, mPx);
        }
      } else if (ctxState.working) {
        drawGrid(ctx, CHIBI_PROPS.monitor, 2, 22, mPx);
        drawGrid(ctx, CHIBI_PROPS.keyboard, 10, 29, mPx);
        const codeFloat = Math.round(Math.sin(timeSec * 4.5) * 1.2);
        const codeSprite = Math.floor(timeSec * 2.5) % 2 === 0 ? CHIBI_PROPS.codeA : CHIBI_PROPS.codeB;
        drawGrid(ctx, codeSprite, 3, 15 + codeFloat, mPx);
      }
    }

    // Apply spring transform (squash-stretch, pendulum tilt, facing flip, hop)
    const spriteFlip = phys.roaming ? -phys.facing : 1;
    ctx.save();
    ctx.translate(pivotX, pivotY + hopOffsetPx);
    if (phys.tilt) ctx.rotate(phys.tilt);
    ctx.scale(spriteFlip * totalSx, totalSy);
    ctx.translate(-pivotX, -pivotY);
    drawChibiGeminiCat(ctx, pose, timeSec, phys.gazeX, phys.gazeY);
    ctx.restore();

    // Clean status badges & floating symbols for Gemini Cat
    const sPx = 2;
    const bob = Math.round(Math.sin(timeSec * 5) * 1.2);
    if (approvalNow) {
      drawGrid(ctx, CHIBI_PROPS.alertBadge, 21, 3 + bob, sPx);
    } else if (anim.clip?.name === 'celebrate') {
      drawGrid(ctx, CHIBI_PROPS.checkBadge, 21, 4 + bob, sPx);
    } else if (ctxState.sleeping) {
      const bub = Math.floor(timeSec * 1.5) % 2 === 0 ? CHIBI_PROPS.sleepBubA : CHIBI_PROPS.sleepBubB;
      drawGrid(ctx, bub, 13, 24, sPx);
      const zY = 4 - Math.round((timeSec * 2) % 4);
      drawGrid(ctx, CHIBI_PROPS.sleepZ, 30, zY, sPx);
    } else if (pose.sym === 'heart') {
      drawGrid(ctx, CHIBI_PROPS.heart, 22, 6 + bob, sPx);
    } else if (pose.sym === 'note') {
      drawGrid(ctx, CHIBI_PROPS.note, 22, 5 + bob, sPx);
    } else if (pose.sym === 'spark') {
      drawGrid(ctx, CHIBI_PROPS.spark, 22, 6 + bob, sPx);
    } else if (!ctxState.working && !pose.typingLaptop && pose.prop1 && PARTS.prop[pose.prop1]) {
      drawPart(ctx, PARTS.prop[pose.prop1], 2, 16, 2, CAT_PAL);
    }
  }

  // --- Drag & Drop + Gravity Landing Physics ---
  const drag = {
    pointerId: null,
    wrap: null,
    canvas: null,
    downX: 0,
    downY: 0,
    grabOffX: 30,
    grabOffY: 42,
    active: false,
    dropping: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lastClientX: 0,
    lastClientY: 0,
    startTick: 0,
    rafId: 0,
    suppressClickUntil: 0,
  };

  function cancelDropRaf() {
    if (drag.rafId) {
      cancelAnimationFrame(drag.rafId);
      drag.rafId = 0;
    }
    drag.dropping = false;
  }

  function clampViewportPos(x, y) {
    const maxX = Math.max(8, window.innerWidth - 100);
    const maxY = Math.max(36, window.innerHeight - 76);
    return {
      x: Math.max(4, Math.min(maxX, x)),
      y: Math.max(32, Math.min(maxY, y)),
    };
  }

  function findVisibleComposerCard() {
    for (const card of document.querySelectorAll('.surface-composer-card')) {
      if (!card.isConnected) continue;
      const r = card.getBoundingClientRect();
      if (r.width > 120 && r.height > 20) return { card, rect: r };
    }
    return null;
  }

  function mascotTooltip() {
    return 'Gemini Cat (click pet, drag to move, double-click reset)';
  }

  function wireMascotInteractions(wrap, canvas) {
    wrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      cancelDropRaf();
      lastUserActivityAt = Date.now();

      const rect = wrap.getBoundingClientRect();
      drag.pointerId = e.pointerId;
      drag.wrap = wrap;
      drag.canvas = canvas;
      drag.downX = e.clientX;
      drag.downY = e.clientY;
      drag.lastClientX = e.clientX;
      drag.lastClientY = e.clientY;
      drag.grabOffX = Math.max(16, Math.min(72, e.clientX - rect.left));
      drag.grabOffY = Math.max(20, Math.min(64, e.clientY - rect.top));
      drag.x = rect.left;
      drag.y = rect.top;
      drag.vx = 0;
      drag.vy = 0;
      drag.active = false;
      drag.startTick = anim.tick;
      try { wrap.setPointerCapture(e.pointerId); } catch {}
    });

    wrap.addEventListener('pointermove', (e) => {
      if (drag.pointerId !== e.pointerId || drag.wrap !== wrap) return;
      const dist = Math.hypot(e.clientX - drag.downX, e.clientY - drag.downY);
      if (!drag.active && dist >= 5) {
        drag.active = true;
        drag.startTick = anim.tick;
        phys.roaming = false;
        phys.facing = 1;
        if (anim.clip) anim.clip = null;
        if (wrap.parentElement !== document.body) {
          document.body.appendChild(wrap);
        }
        wrap.setAttribute('data-dragging', '1');
        wrap.removeAttribute('data-free');
        wrap.style.right = 'auto';
        impulseSpring(-1.6, 2.0, 0);
        playSfx('pickup');
      }
      if (!drag.active) return;

      const rawVx = e.clientX - drag.lastClientX;
      const rawVy = e.clientY - drag.lastClientY;
      drag.vx = drag.vx * 0.55 + rawVx * 0.45;
      drag.vy = drag.vy * 0.55 + rawVy * 0.45;
      drag.lastClientX = e.clientX;
      drag.lastClientY = e.clientY;

      const pos = clampViewportPos(e.clientX - drag.grabOffX, e.clientY - drag.grabOffY);
      drag.x = pos.x;
      drag.y = pos.y;
      wrap.style.left = `${Math.round(pos.x)}px`;
      wrap.style.top = `${Math.round(pos.y)}px`;
      renderMascotFrame(canvas, { t: anim.tick, now: Date.now(), working: isAgentWorking(), sleeping: false });
    });

    function finishDrag(e) {
      if (drag.pointerId !== e.pointerId || drag.wrap !== wrap) return;
      try { wrap.releasePointerCapture(e.pointerId); } catch {}
      drag.pointerId = null;

      if (!drag.active) return;
      drag.active = false;
      drag.suppressClickUntil = Date.now() + 260;

      // Determine landing target: snap to composer rim, home card rim, or free drop
      const comp = findVisibleComposerCard();
      const centerX = drag.x + 56;
      const feetY = drag.y + 64;

      let landMode = 'free';
      let targetX = drag.x + Math.max(-36, Math.min(36, drag.vx * 2.2));
      let targetY = drag.y + 10;
      let snapRightPx = 10;

      if (
        comp &&
        centerX >= comp.rect.left - 18 &&
        centerX <= comp.rect.right + 18 &&
        feetY >= comp.rect.top - 120 &&
        feetY <= comp.rect.top + 60
      ) {
        landMode = 'rim';
        targetX = Math.max(comp.rect.left - 16, Math.min(comp.rect.right - 88, targetX));
        targetY = comp.rect.top - 63;
        snapRightPx = Math.max(2, Math.round(comp.rect.right - (targetX + 96)));
      } else {
        // Check if dropped right above the Home Overview Card top rim
        const homeCard = document.getElementById(CARD_ID);
        if (homeCard && homeCard.isConnected) {
          const hr = homeCard.getBoundingClientRect();
          if (
            hr.width > 100 &&
            centerX >= hr.left - 12 &&
            centerX <= hr.right + 12 &&
            feetY >= hr.top - 80 &&
            feetY <= hr.top + 40
          ) {
            targetX = Math.max(hr.left - 16, Math.min(hr.right - 88, targetX));
            targetY = hr.top - 63;
          }
        }
        const clamped = clampViewportPos(targetX, targetY);
        targetX = clamped.x;
        targetY = clamped.y;
      }

      // Run crisp gravity drop animation onto targetY
      drag.dropping = true;
      let curX = drag.x;
      let curY = drag.y;
      let vx = Math.max(-8, Math.min(8, drag.vx * 0.45));
      let vy = Math.max(-5, Math.min(4, drag.vy * 0.35));
      let frames = 0;

      const step = () => {
        if (disposed || !drag.dropping) return;
        frames += 1;
        curX += (targetX - curX) * 0.24 + vx * 0.25;
        vx *= 0.82;
        if (curY < targetY) {
          vy += 1.05;
          curY = Math.min(targetY, curY + vy);
        } else {
          curY += (targetY - curY) * 0.35;
        }
        drag.x = curX;
        drag.y = curY;
        drag.vx = vx;
        drag.vy = vy;
        wrap.style.left = `${Math.round(curX)}px`;
        wrap.style.top = `${Math.round(curY)}px`;

        const settled = Math.abs(curY - targetY) < 1.5 && Math.abs(curX - targetX) < 1.5;
        if (settled || frames >= 32) {
          drag.dropping = false;
          drag.rafId = 0;
          drag.vx = 0;
          drag.vy = 0;
          wrap.removeAttribute('data-dragging');

          if (landMode === 'rim') {
            prefs.mascotPos = { mode: 'rim', rightPx: snapRightPx };
            phys.roamRightPx = snapRightPx;
          } else {
            const xPct = Math.max(0.01, Math.min(0.95, targetX / Math.max(1, window.innerWidth)));
            const yPct = Math.max(0.04, Math.min(0.92, targetY / Math.max(1, window.innerHeight)));
            prefs.mascotPos = { mode: 'free', xPct, yPct };
          }
          startClip('landSquash', 7);
          impulseSpring(4.4, -3.6, 0);
          playSfx('thud');
          syncMascots();
          renderMascotFrame(canvas, { t: anim.tick, now: Date.now(), working: isAgentWorking(), sleeping: false });
          void callHost('savePrefs', { mascotPos: prefs.mascotPos }).catch(() => {});
          return;
        }
        drag.rafId = requestAnimationFrame(step);
      };
      drag.rafId = requestAnimationFrame(step);
    }

    wrap.addEventListener('pointerup', finishDrag);
    wrap.addEventListener('pointercancel', finishDrag);

    wrap.addEventListener('click', (e) => {
      e.stopPropagation();
      if (Date.now() < drag.suppressClickUntil || drag.active || drag.dropping) return;
      const rect = wrap.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      const side = relX < 0.38 ? 'left' : relX > 0.62 ? 'right' : 'center';
      triggerPetReaction(side);
      renderMascotFrame(canvas, { t: anim.tick, now: Date.now(), working: isAgentWorking(), sleeping: false });
    });

    wrap.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      e.preventDefault();
      cancelDropRaf();
      phys.roaming = false;
      phys.roamRightPx = 10;
      phys.facing = 1;
      prefs.mascotPos = { mode: 'rim', rightPx: 10 };
      startClip('petCheer', 14);
      impulseSpring(-1.8, 2.4, 0);
      playSfx('tickle');
      syncMascots();
      void callHost('savePrefs', { mascotPos: prefs.mascotPos }).catch(() => {});
    });
  }

  function createMascotEl() {
    const wrap = markNoTranslate(el('div', MASCOT_CLASS));
    wrap.title = mascotTooltip();
    const canvas = document.createElement('canvas');
    wrap.appendChild(canvas);
    wireMascotInteractions(wrap, canvas);
    return { wrap, canvas };
  }

  function syncMascots() {
    if (drag.active || drag.dropping) return;

    if (!prefs.showMascot) {
      for (const node of document.querySelectorAll(`.${MASCOT_CLASS}`)) node.remove();
      return;
    }

    const pos = prefs.mascotPos || { mode: 'rim', rightPx: 10 };

    // Free-floating mode anywhere on screen (single mascot on document.body)
    if (pos.mode === 'free') {
      let wrap = document.body.querySelector(`:scope > .${MASCOT_CLASS}`);
      if (!wrap) {
        const existing = document.querySelector(`.${MASCOT_CLASS}`);
        if (existing) {
          wrap = existing;
          document.body.appendChild(wrap);
        } else {
          const created = createMascotEl();
          wrap = created.wrap;
          document.body.appendChild(wrap);
        }
      }
      // Remove any duplicate mascots
      for (const node of document.querySelectorAll(`.${MASCOT_CLASS}`)) {
        if (node !== wrap) node.remove();
      }
      wrap.setAttribute('data-free', '1');
      wrap.removeAttribute('data-dragging');
      const clamped = clampViewportPos(
        Math.round((pos.xPct ?? 0.85) * window.innerWidth),
        Math.round((pos.yPct ?? 0.72) * window.innerHeight)
      );
      wrap.style.left = `${clamped.x}px`;
      wrap.style.top = `${clamped.y}px`;
      wrap.style.right = 'auto';
      const wantTitle = mascotTooltip();
      if (wrap.title !== wantTitle) wrap.title = wantTitle;
      const canvas = wrap.querySelector('canvas');
      if (canvas) renderMascotFrame(canvas, { t: anim.tick, now: Date.now(), working: isAgentWorking(), sleeping: false });
      return;
    }

    // Rim-perched mode on `.surface-composer-card`
    const cards = [...document.querySelectorAll('.surface-composer-card')];
    const activeHosts = new Set();
    const rightPx = Number.isFinite(Number(pos.rightPx)) ? Math.max(2, Math.round(Number(pos.rightPx))) : 10;

    // Remove any leftover free mascot on body if we have a composer host
    const bodyMascot = document.body.querySelector(`:scope > .${MASCOT_CLASS}`);
    if (bodyMascot && cards.length > 0) bodyMascot.remove();

    for (const card of cards) {
      if (!card.isConnected) continue;
      const host = card.parentElement || card;
      activeHosts.add(host);
      let wrap = host.querySelector(`:scope > .${MASCOT_CLASS}`);
      if (!wrap) {
        const cs = getComputedStyle(host);
        if (cs.position === 'static') host.style.position = 'relative';
        const created = createMascotEl();
        wrap = created.wrap;
        host.appendChild(wrap);
        mascotInstances.set(host, created.canvas);
        renderMascotFrame(created.canvas, { t: anim.tick, now: Date.now(), working: isAgentWorking(), sleeping: false });
      } else {
        const wantTitle = mascotTooltip();
        if (wrap.title !== wantTitle) wrap.title = wantTitle;
      }

      wrap.removeAttribute('data-free');
      wrap.removeAttribute('data-dragging');
      wrap.style.left = 'auto';
      const maxRight = Math.max(2, (card.clientWidth || 680) - 94);
      const baseR = phys.roaming ? phys.roamRightPx : rightPx;
      const safeRight = Math.min(Math.round(baseR), maxRight);
      if (!phys.roaming) phys.roamRightPx = safeRight;
      if (host !== card) {
        const desiredTop = Math.round(card.offsetTop - 63);
        wrap.style.top = `${desiredTop}px`;
        wrap.style.right = `${safeRight}px`;
      } else {
        wrap.style.top = '-63px';
        wrap.style.right = `${safeRight}px`;
      }
    }

    for (const node of document.querySelectorAll(`.${MASCOT_CLASS}`)) {
      if (!activeHosts.has(node.parentElement)) node.remove();
    }
  }

  function onWindowResize() {
    if (disposed || drag.active || drag.dropping) return;
    syncMascots();
    syncHabitat();
  }
  window.addEventListener('resize', onWindowResize, { passive: true });

  // --- Home Overview Card ---
  let cardEl = null;

  function renderCardContent() {
    if (!cardEl) return;
    cardEl.textContent = '';

    // Row 1: Tabs
    const tabsRow = el('div', 'hc-tabs-row');
    for (const [id, label] of [['overview', 'Overview'], ['models', 'Models'], ['quotas', 'Quotas']]) {
      const btn = el('button', 'hc-tab', label);
      btn.type = 'button';
      if (state.tab === id) btn.setAttribute('data-active', 'true');
      btn.addEventListener('click', () => {
        if (state.tab === id) return;
        state.tab = id;
        renderCardContent();
        if (id === 'quotas') void fetchSnapshot(false);
      });
      tabsRow.appendChild(btn);
    }
    cardEl.appendChild(tabsRow);

    const snap = state.snapshot;

    // Row 2: Filter controls (Overview & Models)
    if (state.tab !== 'quotas') {
      const filterRow = el('div', 'hc-filter-row');
      const select = el('select', 'hc-select');
      const optAll = el('option', '', 'All Projects');
      optAll.value = 'all';
      select.appendChild(optAll);
      for (const proj of (snap?.projects || [])) {
        const opt = el('option', '', proj);
        opt.value = proj;
        select.appendChild(opt);
      }
      select.value = state.project;
      select.addEventListener('change', () => {
        state.project = select.value || 'all';
        void fetchSnapshot(true);
      });
      filterRow.appendChild(select);

      const ranges = el('div', 'hc-ranges');
      for (const [rid, rlabel] of [['all', 'All'], ['30d', '30d'], ['7d', '7d']]) {
        const rbtn = el('button', 'hc-range', rlabel);
        rbtn.type = 'button';
        if (state.range === rid) rbtn.setAttribute('data-active', 'true');
        rbtn.addEventListener('click', () => {
          if (state.range === rid) return;
          state.range = rid;
          void fetchSnapshot(true);
        });
        ranges.appendChild(rbtn);
      }
      filterRow.appendChild(ranges);
      cardEl.appendChild(filterRow);
    }

    if (!snap) {
      cardEl.appendChild(el('div', 'hc-empty', state.loading ? 'Loading local stats...' : 'Waiting for usage cache...'));
      return;
    }

    if (state.tab === 'overview') {
      const grid = el('div', 'hc-stats-grid');

      const addTile = (label, value, sub, extraValCls = '') => {
        const t = el('div', 'hc-tile');
        t.appendChild(el('div', 'hc-tile-label', label));
        const v = el('div', 'hc-tile-value' + (extraValCls ? ' ' + extraValCls : ''), value);
        v.title = String(value);
        t.appendChild(v);
        if (sub) t.appendChild(el('div', 'hc-tile-sub', sub));
        grid.appendChild(t);
      };

      addTile('Sessions', fmtInt(snap.sessions), '');
      addTile('Messages', fmtInt(snap.messages), '');
      const tokSub = snap.subPct > 0 ? `Main ${snap.mainPct}% / Sub ${snap.subPct}%` : 'Local total';
      addTile('Total tokens', fmtTokens(snap.totalTokens), tokSub);
      addTile('Active days', fmtInt(snap.activeDays), '');
      addTile('Cache Hit Rate', `${snap.cacheHitRate.toFixed(1)}%`, 'Local only');
      addTile('Favorite model', snap.favoriteModel || '—', '', 'hc-model-val');

      cardEl.appendChild(grid);

      // 20-week heatmap
      const heatWrap = el('div', 'hc-heat-wrap');
      const heatGrid = el('div', 'hc-heat-grid');
      const tip = el('div', 'hc-heat-tip');
      heatWrap.appendChild(heatGrid);
      heatWrap.appendChild(tip);

      for (const cell of (snap.heatmap || [])) {
        const c = el('div', 'hc-heat-cell');
        c.setAttribute('data-lvl', String(cell.level || 0));
        if (cell.future) c.setAttribute('data-future', '1');
        const tipText = cell.future
          ? `${cell.date} (upcoming)`
          : `${cell.date} | ${cell.calls} calls | ${fmtTokens(cell.tokens)} tokens`;
        c.addEventListener('mouseenter', () => {
          tip.textContent = tipText;
          const wrapRect = heatWrap.getBoundingClientRect();
          const cellRect = c.getBoundingClientRect();
          const left = Math.max(0, Math.min(wrapRect.width - 190, cellRect.left - wrapRect.left - 40));
          const top = Math.max(-28, cellRect.top - wrapRect.top - 28);
          tip.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
          tip.setAttribute('data-show', '1');
        });
        c.addEventListener('mouseleave', () => {
          tip.removeAttribute('data-show');
        });
        heatGrid.appendChild(c);
      }
      cardEl.appendChild(heatWrap);

      cardEl.appendChild(el('div', 'hc-analogy', bookAnalogy(snap.totalTokens)));
      cardEl.appendChild(el('div', 'hc-footnote', 'Counts saved local sessions only (excludes cloud)'));
      return;
    }

    if (state.tab === 'models') {
      const models = snap.models || [];
      if (!models.length) {
        cardEl.appendChild(el('div', 'hc-empty', 'No model usage recorded for this filter.'));
        return;
      }
      const bar = el('div', 'hc-model-bar');
      models.forEach((m, idx) => {
        const seg = el('div', 'hc-model-seg');
        seg.style.width = `${Math.max(1.5, m.share * 100).toFixed(2)}%`;
        seg.style.background = campColor(m.camp, idx);
        seg.title = `${m.name}: ${(m.share * 100).toFixed(1)}%`;
        bar.appendChild(seg);
      });
      cardEl.appendChild(bar);

      const list = el('div', 'hc-model-list');
      models.forEach((m, idx) => {
        const row = el('div', 'hc-model-row');
        const left = el('div', 'hc-model-left');
        const sw = el('span', 'hc-swatch');
        sw.style.background = campColor(m.camp, idx);
        left.appendChild(sw);
        left.appendChild(el('span', 'hc-model-name', m.name));
        row.appendChild(left);

        const parts = [fmtTokens(m.tokens), `${fmtInt(m.calls)} calls`];
        if (m.cacheHitRate > 0) parts.push(`${m.cacheHitRate.toFixed(0)}% cache`);
        if (m.avgTps > 0) parts.push(`${Math.round(m.avgTps)} t/s`);
        row.appendChild(el('span', 'hc-model-meta', parts.join(' | ')));
        list.appendChild(row);
      });
      cardEl.appendChild(list);
      cardEl.appendChild(el('div', 'hc-footnote', 'Aggregated from Powertools local usage cache'));
      return;
    }

    if (state.tab === 'quotas') {
      const qHead = el('div', 'hc-quota-head');
      qHead.appendChild(el('div', 'hc-quota-title', 'Model Quota Pools Remaining'));
      const refBtn = el('button', 'hc-btn-sm', state.loading ? 'Refreshing...' : 'Refresh');
      refBtn.type = 'button';
      refBtn.addEventListener('click', () => { void fetchSnapshot(true); });
      qHead.appendChild(refBtn);
      cardEl.appendChild(qHead);

      const pools = snap.quotas || [];
      if (!pools.length) {
        cardEl.appendChild(el('div', 'hc-empty', 'No local quota snapshots yet.'));
        return;
      }

      const qGrid = el('div', 'hc-quota-grid');
      for (const pool of pools) {
        const qc = el('div', 'hc-quota-card');
        const top = el('div', 'hc-q-top');
        top.appendChild(el('span', 'hc-q-name', pool.label));
        const badgeText = pool.status === 'low' ? 'Low Quota' : pool.status === 'tight' ? 'Running Low' : 'Healthy';
        const badge = el('span', 'hc-q-badge', badgeText);
        badge.setAttribute('data-status', pool.status);
        top.appendChild(badge);
        qc.appendChild(top);

        for (const w of pool.windows) {
          const pct = Math.round(Math.max(0, Math.min(1, w.remaining)) * 100);
          const win = el('div', 'hc-q-win');
          const wr = el('div', 'hc-q-win-row');
          wr.appendChild(el('span', 'hc-q-win-lbl', w.label));
          wr.appendChild(el('span', '', `${pct}% | ${fmtEta(w.resetInMs)}`));
          win.appendChild(wr);

          const bar = el('div', 'hc-q-bar');
          const fill = el('div', 'hc-q-fill');
          fill.style.width = `${pct}%`;
          if (w.remaining <= 0.15) fill.setAttribute('data-warn', '2');
          else if (w.remaining <= 0.35) fill.setAttribute('data-warn', '1');
          bar.appendChild(fill);
          win.appendChild(bar);
          qc.appendChild(win);
        }
        qGrid.appendChild(qc);
      }
      cardEl.appendChild(qGrid);
      cardEl.appendChild(el('div', 'hc-footnote', 'Live quota samples from Powertools cache'));
    }
  }

  let lastGreetingEl = null;
  let origGreetingText = '';
  let markedHomeParent = null;
  let markedHeroWraps = [];
  let markedStage = null;
  let markedSpacers = [];

  function clearHomeParentMark() {
    if (markedHomeParent) {
      try { markedHomeParent.removeAttribute('data-agy-hc-home'); } catch {}
      markedHomeParent = null;
    }
    if (markedStage) {
      try { markedStage.removeAttribute('data-agy-hc-stage'); } catch {}
      markedStage = null;
    }
    for (const w of markedHeroWraps) {
      try { w.removeAttribute('data-agy-hc-hero-wrap'); } catch {}
    }
    markedHeroWraps = [];
    for (const sp of markedSpacers) {
      try { sp.removeAttribute('data-agy-hc-spacer'); } catch {}
    }
    markedSpacers = [];
  }

  function syncHomeCard() {
    const greeting = document.querySelector('[data-testid="home-greeting"]');
    if (!prefs.showHomeCard || !greeting || !greeting.parentElement) {
      if (cardEl && cardEl.isConnected) cardEl.remove();
      clearHomeParentMark();
      return;
    }

    if (markedHomeParent !== greeting.parentElement) {
      clearHomeParentMark();
      markedHomeParent = greeting.parentElement;
      markedHomeParent.setAttribute('data-agy-hc-home', '1');

      // Walk up to the container holding both hero and composer, lifting all hero wrappers to the top
      let cur = markedHomeParent.parentElement;
      for (let depth = 0; depth < 6 && cur && cur !== document.body; depth++) {
        const hasComposer = Boolean(cur.querySelector('.surface-composer-card'));
        const disp = getComputedStyle(cur).display;
        if (hasComposer) {
          if (disp.includes('flex')) {
            cur.setAttribute('data-agy-hc-stage', '1');
            markedStage = cur;
            // Collapse any empty top spacer sibling above the hero
            for (const child of [...cur.children]) {
              if (child.contains(greeting) || child.querySelector('.surface-composer-card')) break;
              if (child.children.length === 0 && !String(child.textContent || '').trim()) {
                child.setAttribute('data-agy-hc-spacer', '1');
                markedSpacers.push(child);
              }
            }
          }
          break;
        }
        if (disp.includes('flex')) {
          cur.setAttribute('data-agy-hc-hero-wrap', '1');
          markedHeroWraps.push(cur);
        }
        cur = cur.parentElement;
      }
    }

    // Optional greeting name override
    const h1 = greeting.querySelector('h1');
    if (h1 && prefs.greetingName) {
      const target = `What's up next, ${prefs.greetingName}?`;
      if (lastGreetingEl !== h1) {
        lastGreetingEl = h1;
        origGreetingText = h1.textContent || '';
      }
      if (h1.textContent !== target) h1.textContent = target;
    } else if (h1 && lastGreetingEl === h1 && origGreetingText && !prefs.greetingName) {
      h1.textContent = origGreetingText;
      lastGreetingEl = null;
    }

    if (!cardEl) {
      cardEl = markNoTranslate(el('section'));
      cardEl.id = CARD_ID;
      renderCardContent();
    }

    if (!cardEl.isConnected || cardEl.parentElement !== greeting.parentElement || cardEl.previousSibling !== greeting) {
      greeting.parentElement.insertBefore(cardEl, greeting.nextSibling);
      if (!state.snapshot && !state.loading) void fetchSnapshot(false);
    }
  }

  let fetchInFlight = false;
  async function fetchSnapshot(force) {
    if (disposed || fetchInFlight) return;
    if (!force && state.snapshot && Date.now() - state.snapshot.generatedAt < 8000) return;
    fetchInFlight = true;
    state.loading = true;
    try {
      const snap = await callHost('getSnapshot', {
        project: state.project,
        range: state.range,
      });
      if (!disposed && snap) {
        state.snapshot = snap;
        renderCardContent();
      }
    } catch {
      // Ignore transient host errors
    } finally {
      fetchInFlight = false;
      state.loading = false;
    }
  }

  function syncAll() {
    if (disposed) return;
    ensureStyle();
    syncHomeCard();
    syncMascots();
    syncHabitat();
  }

  // 100ms discrete state machine + smooth 60fps spring/gaze/roam RAF renderer
  let lastCtxState = { t: 0, now: Date.now(), working: false, sleeping: false };
  const animTimer = setInterval(() => {
    if (disposed || document.hidden) return;
    const hasMascot = prefs.showMascot && document.querySelector(`.${MASCOT_CLASS} canvas`);
    const habWraps = prefs.showHabitat !== false ? document.querySelectorAll(`.${HABITAT_CLASS} canvas`) : [];
    if (!hasMascot && !habWraps.length) return;
    lastCtxState = advanceAnimState();
    for (const canvas of habWraps) renderHabitatCanvas(canvas, anim.tick);
  }, 100);

  // Crisp 20fps (50ms) pixel-art renderer matching Deepy's exact cadence (no subpixel shimmer, low CPU)
  let rafLoopId = 0;
  let lastFrameMs = performance.now();
  function renderLoop(nowPerf) {
    if (disposed) return;
    rafLoopId = requestAnimationFrame(renderLoop);
    if (document.hidden || !prefs.showMascot) {
      lastFrameMs = nowPerf;
      return;
    }
    const elapsedMs = nowPerf - lastFrameMs;
    if (elapsedMs < 48) return; // ~20fps crisp pixel-art cadence
    const dtSec = elapsedMs / 1000;
    lastFrameMs = nowPerf;
    const mascotWraps = document.querySelectorAll(`.${MASCOT_CLASS} canvas`);
    if (!mascotWraps.length) return;
    const nowMs = Date.now();
    stepSpringAndRoam(dtSec, nowMs);
    lastCtxState.now = nowMs;
    for (const canvas of mascotWraps) renderMascotFrame(canvas, lastCtxState);
  }
  rafLoopId = requestAnimationFrame(renderLoop);

  let mutScheduled = false;
  const observer = new MutationObserver(() => {
    if (disposed || mutScheduled) return;
    mutScheduled = true;
    requestAnimationFrame(() => {
      mutScheduled = false;
      syncAll();
    });
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  const pollTimer = setInterval(() => {
    if (disposed || document.hidden) return;
    syncAll();
    if (cardEl && cardEl.isConnected) void fetchSnapshot(false);
  }, 15000);

  // Initial boot
  ensureStyle();
  void callHost('getPrefs')
    .then(p => {
      if (p) prefs = { ...prefs, ...p };
      syncAll();
      return fetchSnapshot(true);
    })
    .catch(() => {
      syncAll();
    });

  globalThis.__agyHomeCompanion = {
    version: VERSION,
    active: true,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelDropRaf();
      if (rafLoopId) cancelAnimationFrame(rafLoopId);
      clearInterval(animTimer);
      clearInterval(pollTimer);
      observer.disconnect();
      window.removeEventListener('pointerdown', onUserActivity);
      window.removeEventListener('keydown', onUserActivity);
      window.removeEventListener('keydown', onComposerKeydown, { capture: true });
      window.removeEventListener('input', onComposerInput, { capture: true });
      window.removeEventListener('click', onComposerSubmitClick, { capture: true });
      window.removeEventListener('pointermove', onPointerTrack);
      window.removeEventListener('resize', onWindowResize);
      try { audioCtx?.close?.(); } catch {}
      for (const p of pendingReqs.values()) clearTimeout(p.timer);
      pendingReqs.clear();
      try { cardEl?.remove(); } catch {}
      clearHomeParentMark();
      try { document.getElementById(STYLE_ID)?.remove(); } catch {}
      try {
        for (const node of document.querySelectorAll(`.${MASCOT_CLASS}, .${HABITAT_CLASS}`)) node.remove();
      } catch {}
      if (lastGreetingEl && lastGreetingEl.isConnected && origGreetingText) {
        lastGreetingEl.textContent = origGreetingText;
      }
      delete globalThis.__agyHomeCompanion;
      delete globalThis.__agyHomeCompanionReceive;
      delete globalThis.__agyHomeCompanionPush;
    },
  };
})();
