import { realpathSync, watch } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCompanionInjector } from './injector.mjs';
import { buildHomeSnapshot, loadPrefs, savePrefs } from './stats.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const CORE_FILES = /^(?:main\.mjs|injector\.mjs|stats\.mjs|runtime\.js)$/i;

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

const PANEL_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Home Companion</title>
<script src="/preload.js"></script>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 14px;
    background: var(--background, #1c1c1c);
    color: var(--foreground, #f2f2f2);
    font: 12.5px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
  }
  .card {
    background: var(--card, rgba(255,255,255,0.04));
    border: 1px solid var(--card-border, rgba(128,128,128,0.22));
    border-radius: 12px;
    padding: 12px;
    margin-bottom: 10px;
  }
  h1 { font-size: 13.5px; margin: 0 0 2px; font-weight: 600; }
  .muted { font-size: 11.5px; color: var(--muted-foreground, #999); }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 0;
    border-bottom: 1px solid rgba(128,128,128,0.12);
  }
  .row:last-child { border-bottom: 0; padding-bottom: 2px; }
  .btn-group { display: flex; gap: 6px; flex-wrap: wrap; }
  button.chip {
    border: 1px solid var(--card-border, rgba(128,128,128,0.28));
    background: transparent;
    color: var(--foreground, inherit);
    padding: 4px 10px;
    border-radius: 999px;
    font: inherit;
    font-size: 11.5px;
    cursor: pointer;
  }
  button.chip[data-active="true"] {
    border-color: var(--primary, #ee8025);
    background: color-mix(in srgb, var(--primary, #ee8025) 18%, transparent);
    font-weight: 600;
  }
  input[type="text"] {
    width: 100%;
    margin-top: 6px;
    padding: 6px 9px;
    border-radius: 8px;
    border: 1px solid var(--card-border, rgba(128,128,128,0.28));
    background: var(--background, #181818);
    color: var(--foreground, inherit);
    font: inherit;
    font-size: 12px;
  }
  .dot {
    width: 7px; height: 7px; border-radius: 50%;
    display: inline-block; margin-right: 6px;
    background: #22c55e;
  }
  .dot.warn { background: #f59e0b; }
</style>
</head>
<body>
  <div class="card">
    <h1>Agy Home Companion</h1>
    <div class="muted" id="statusLine">Connecting...</div>
  </div>
  <div class="card">
    <div class="row">
      <div>
        <div>New Conversation Card</div>
        <div class="muted">Overview, Models, Quotas &amp; Heatmap</div>
      </div>
      <button class="chip" id="toggleCard">On</button>
    </div>
    <div class="row">
      <div>
        <div>Composer Pixel Mascot</div>
        <div class="muted">Click pet, drag to move, double-click reset</div>
      </div>
      <button class="chip" id="toggleMascot">On</button>
    </div>
    <div class="row">
      <div>Mascot Position</div>
      <button class="chip" id="resetPos">Reset to Composer</button>
    </div>
    <div class="row">
      <div>
        <div>Auto-Roam on Composer</div>
        <div class="muted">Mascot takes gentle strolls when idle</div>
      </div>
      <button class="chip" id="toggleRoam">On</button>
    </div>
    <div class="row" style="flex-direction:column;align-items:stretch;gap:6px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <div>Tactile SFX</div>
          <div class="muted">Soft pet chirps, landing thud &amp; done chime</div>
        </div>
        <button class="chip" id="toggleSfx">On</button>
      </div>
      <div style="display:flex;align-items:center;gap:8px">
        <span class="muted">Vol</span>
        <input type="range" id="sfxVolSlider" min="0" max="100" step="5" value="35" style="flex:1;accent-color:var(--primary,#ee8025);cursor:pointer">
        <span class="muted" id="sfxVolVal" style="min-width:30px;text-align:right">35%</span>
      </div>
    </div>
    <div class="row">
      <div>
        <div>Mini Habitat Prop</div>
        <div class="muted">Auto-changes by time of day (coffee, cactus, lantern, lamp)</div>
      </div>
      <button class="chip" id="toggleHabitat">On</button>
    </div>
    <div class="row" style="flex-direction:column;align-items:stretch;gap:6px">
      <div>Habitat Style</div>
      <div class="btn-group" id="habitatGroup">
        <button class="chip" data-hb="auto">Auto</button>
        <button class="chip" data-hb="coffee">Coffee</button>
        <button class="chip" data-hb="cactus">Cactus</button>
        <button class="chip" data-hb="lantern">Lantern</button>
        <button class="chip" data-hb="lamp">Lamp</button>
        <button class="chip" data-hb="candle">Candle</button>
        <button class="chip" data-hb="crystal">Crystal</button>
      </div>
    </div>
    <div class="row" style="flex-direction:column;align-items:stretch;gap:6px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <span>Habitat Position</span>
        <span class="muted" id="habPosVal">84%</span>
      </div>
      <div class="btn-group" id="habPresetGroup">
        <button class="chip" data-hp="4">Far Left</button>
        <button class="chip" data-hp="30">Left</button>
        <button class="chip" data-hp="50">Center</button>
        <button class="chip" data-hp="84">Right</button>
        <button class="chip" data-hp="96">Edge</button>
      </div>
      <input type="range" id="habPosSlider" min="0" max="100" step="1" value="84" style="width:100%;accent-color:var(--primary,#ee8025);cursor:pointer">
    </div>
    <div class="row" style="flex-direction:column;align-items:stretch;gap:4px">
      <div>Greeting Name (optional)</div>
      <div class="muted">Leave blank to keep Antigravity's native greeting</div>
      <input type="text" id="greetingInput" placeholder="e.g. Your name">
    </div>
  </div>
<script>
  let cur = { showHomeCard: true, showMascot: true, roamEnabled: true, sfxEnabled: true, sfxVolume: 35, showHabitat: true, habitatMode: 'auto', habitatPos: { pct: 84, offsetY: 0 }, greetingName: '' };
  async function api(path, body) {
    const res = await fetch(path, body ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    } : undefined);
    return res.json();
  }
  function render(st) {
    cur = st.prefs || cur;
    const dot = st.attachedTargets > 0 ? '<span class="dot"></span>' : '<span class="dot warn"></span>';
    document.getElementById('statusLine').innerHTML = dot + (st.attachedTargets > 0
      ? 'Attached to ' + st.attachedTargets + ' window(s)'
      : (st.lastError || 'Waiting for Antigravity window...'));
    const tc = document.getElementById('toggleCard');
    tc.textContent = cur.showHomeCard ? 'On' : 'Off';
    tc.setAttribute('data-active', String(Boolean(cur.showHomeCard)));
    const tm = document.getElementById('toggleMascot');
    tm.textContent = cur.showMascot ? 'On' : 'Off';
    tm.setAttribute('data-active', String(Boolean(cur.showMascot)));
    const tr = document.getElementById('toggleRoam');
    tr.textContent = cur.roamEnabled !== false ? 'On' : 'Off';
    tr.setAttribute('data-active', String(cur.roamEnabled !== false));
    const ts = document.getElementById('toggleSfx');
    ts.textContent = cur.sfxEnabled !== false ? 'On' : 'Off';
    ts.setAttribute('data-active', String(cur.sfxEnabled !== false));
    const sv = Number(cur.sfxVolume ?? 35);
    const svSlider = document.getElementById('sfxVolSlider');
    if (document.activeElement !== svSlider) svSlider.value = String(sv);
    document.getElementById('sfxVolVal').textContent = sv + '%';
    const th = document.getElementById('toggleHabitat');
    th.textContent = cur.showHabitat !== false ? 'On' : 'Off';
    th.setAttribute('data-active', String(cur.showHabitat !== false));
    document.querySelectorAll('#habitatGroup .chip').forEach(b => {
      b.setAttribute('data-active', String(b.dataset.hb === (cur.habitatMode || 'auto')));
    });
    const hp = Number(cur.habitatPos?.pct ?? 84);
    const slider = document.getElementById('habPosSlider');
    const lbl = document.getElementById('habPosVal');
    if (document.activeElement !== slider) slider.value = String(hp);
    lbl.textContent = hp + '%';
    document.querySelectorAll('#habPresetGroup .chip').forEach(b => {
      b.setAttribute('data-active', String(Number(b.dataset.hp) === hp));
    });
    const gi = document.getElementById('greetingInput');
    if (document.activeElement !== gi) gi.value = cur.greetingName || '';
  }
  async function refresh() {
    try { render(await api('/api/status')); } catch {}
  }
  async function save(patch) {
    const res = await api('/api/prefs', patch);
    if (res && res.status) render(res.status);
  }
  document.getElementById('toggleCard').addEventListener('click', () => save({ showHomeCard: !cur.showHomeCard }));
  document.getElementById('toggleMascot').addEventListener('click', () => save({ showMascot: !cur.showMascot }));
  document.getElementById('toggleRoam').addEventListener('click', () => save({ roamEnabled: cur.roamEnabled === false }));
  document.getElementById('toggleSfx').addEventListener('click', () => save({ sfxEnabled: cur.sfxEnabled === false }));
  let sfxSlideTimer = null;
  document.getElementById('sfxVolSlider').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('sfxVolVal').textContent = val + '%';
    clearTimeout(sfxSlideTimer);
    sfxSlideTimer = setTimeout(() => save({ sfxVolume: val }), 100);
  });
  document.getElementById('toggleHabitat').addEventListener('click', () => save({ showHabitat: cur.showHabitat === false }));
  document.getElementById('resetPos').addEventListener('click', () => save({ mascotPos: { mode: 'rim', rightPx: 10 } }));
  document.querySelectorAll('#habitatGroup .chip').forEach(b => {
    b.addEventListener('click', () => save({ habitatMode: b.dataset.hb }));
  });
  document.querySelectorAll('#habPresetGroup .chip').forEach(b => {
    b.addEventListener('click', () => save({ habitatPos: { ...(cur.habitatPos || {}), pct: Number(b.dataset.hp) } }));
  });
  let habSlideTimer = null;
  document.getElementById('habPosSlider').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('habPosVal').textContent = val + '%';
    clearTimeout(habSlideTimer);
    habSlideTimer = setTimeout(() => save({ habitatPos: { ...(cur.habitatPos || {}), pct: val } }), 80);
  });
  let nameTimer = null;
  document.getElementById('greetingInput').addEventListener('input', (e) => {
    clearTimeout(nameTimer);
    const val = e.target.value;
    nameTimer = setTimeout(() => save({ greetingName: val }), 350);
  });
  refresh();
  setInterval(refresh, 4000);
</script>
</body>
</html>`;

if (isMain) {
  const injector = createCompanionInjector();
  console.log('[agy-home-companion] sidecar started');

  if (process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
    try {
      const { SidecarApp } = await import('sidecar_sdk');
      const app = new SidecarApp();
      app.page('/', () => PANEL_HTML);
      app.api('/api/status', () => injector.status(), 'GET');
      app.api('/api/snapshot', () => buildHomeSnapshot(), 'GET');
      app.api('/api/prefs', (data) => {
        const next = savePrefs(data || {});
        injector.pushPrefs(next);
        return { ok: true, prefs: next, status: injector.status() };
      }, 'POST');
      app.run();
    } catch (err) {
      console.error('[agy-home-companion] sidecar UI skipped:', err?.message || err);
    }
  }

  let reloadTimer = null;
  try {
    const watcher = watch(here, (_ev, filename) => {
      if (filename && !CORE_FILES.test(String(filename))) return;
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(async () => {
        await injector.stop();
        process.exit(0);
      }, 300);
    });
    watcher.unref?.();
  } catch {}

  const shutdown = async () => {
    await injector.stop();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  setInterval(() => {}, 1 << 30);
}
