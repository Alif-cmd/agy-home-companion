import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { buildHomeSnapshot, loadPrefs, savePrefs } from './stats.mjs';

const VERSION = '2.5.2';
const BINDING_NAME = '__agyHomeCompanionHost';
const RUNTIME_CODE = readFileSync(new URL('./runtime.js', import.meta.url), 'utf8');
const PT_USAGE_FILE = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-powertools', 'usage-history-cache.json');
const PT_QUOTA_FILE = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-powertools', 'quota-samples.json');

export function resolvePortFile() {
  if (process.env.AGY_DEVTOOLS_PORT_FILE) return process.env.AGY_DEVTOOLS_PORT_FILE;
  if (process.platform === 'win32') {
    return join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Antigravity', 'DevToolsActivePort');
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort');
  }
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'Antigravity', 'DevToolsActivePort');
}

function isHubTarget(target) {
  try {
    const url = new URL(target.url);
    return (
      target.type === 'page' &&
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    );
  } catch {
    return false;
  }
}

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    const pending = new Map();
    const listeners = new Set();
    const closeListeners = new Set();
    let seq = 0;
    let opened = false;

    const timeout = setTimeout(() => {
      try { socket.close(); } catch {}
      reject(new Error('CDP connect timeout'));
    }, 5000);

    socket.addEventListener('error', () => {
      clearTimeout(timeout);
      if (!opened) reject(new Error('CDP unavailable'));
    }, { once: true });

    socket.addEventListener('message', (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message || 'CDP error'));
        else p.resolve(msg.result);
        return;
      }
      for (const fn of listeners) {
        try { fn(msg); } catch {}
      }
    });

    socket.addEventListener('close', () => {
      clearTimeout(timeout);
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('CDP closed'));
      }
      pending.clear();
      for (const fn of closeListeners) {
        try { fn(); } catch {}
      }
    });

    socket.addEventListener('open', () => {
      opened = true;
      clearTimeout(timeout);
      resolve({
        onEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        onClose(fn) { closeListeners.add(fn); return () => closeListeners.delete(fn); },
        send(method, params = {}) {
          if (socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('CDP closed'));
          return new Promise((res, rej) => {
            const id = ++seq;
            const t = setTimeout(() => {
              pending.delete(id);
              rej(new Error(`${method} timeout`));
            }, 15000);
            pending.set(id, { resolve: res, reject: rej, timer: t });
            socket.send(JSON.stringify({ id, method, params }));
          });
        },
        close() { try { socket.close(); } catch {} },
      });
    });
  });
}

export function createCompanionInjector() {
  const sessions = new Map(); // targetId -> { cdp, url }
  let stopped = false;
  let lastError = '';
  let lastUsageStamp = '';

  function fileStamp(p) {
    try {
      if (!existsSync(p)) return '';
      const s = statSync(p);
      return `${s.mtimeMs}:${s.size}`;
    } catch {
      return '';
    }
  }

  async function handleHostCall(cdp, rawPayload) {
    let req;
    try { req = JSON.parse(rawPayload); } catch { return; }
    const { id, method, params } = req || {};
    if (!id || !method) return;

    let reply;
    try {
      if (method === 'getPrefs') {
        reply = { data: loadPrefs() };
      } else if (method === 'savePrefs') {
        const next = savePrefs(params || {});
        reply = { data: next };
        broadcast({ type: 'prefs', data: next });
      } else if (method === 'getSnapshot') {
        reply = {
          data: buildHomeSnapshot({
            project: params?.project || 'all',
            range: params?.range || 'all',
          }),
        };
      } else {
        reply = { error: `Unknown method: ${method}` };
      }
    } catch (err) {
      reply = { error: err?.message || String(err) };
    }

    const expr = `globalThis.__agyHomeCompanionReceive?.(${JSON.stringify(id)}, ${JSON.stringify(reply)})`;
    await cdp.send('Runtime.evaluate', { expression: expr }).catch(() => {});
  }

  function broadcast(event) {
    const expr = `globalThis.__agyHomeCompanionPush?.(${JSON.stringify(event)})`;
    for (const s of sessions.values()) {
      void s.cdp.send('Runtime.evaluate', { expression: expr }).catch(() => {});
    }
  }

  async function attachTarget(target) {
    if (sessions.has(target.id) || !target.webSocketDebuggerUrl) return;
    let cdp;
    try {
      cdp = await connectCdp(target.webSocketDebuggerUrl);
    } catch {
      return;
    }
    const entry = { cdp, url: target.url };
    sessions.set(target.id, entry);

    cdp.onClose(() => {
      sessions.delete(target.id);
    });

    cdp.onEvent((msg) => {
      if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === BINDING_NAME) {
        void handleHostCall(cdp, msg.params.payload);
      } else if (msg.method === 'Page.frameNavigated' || msg.method === 'Runtime.executionContextCreated') {
        setTimeout(() => {
          if (sessions.get(target.id) === entry) void injectInto(cdp);
        }, 400);
      }
    });

    try {
      await cdp.send('Runtime.enable');
      await cdp.send('Page.enable').catch(() => {});
      await cdp.send('Runtime.addBinding', { name: BINDING_NAME });
      await injectInto(cdp);
    } catch (err) {
      lastError = err?.message || String(err);
      cdp.close();
      sessions.delete(target.id);
    }
  }

  async function injectInto(cdp) {
    const check = await cdp.send('Runtime.evaluate', {
      expression: `Boolean(globalThis.__agyHomeCompanion?.active && globalThis.__agyHomeCompanion?.version === ${JSON.stringify(VERSION)})`,
      returnByValue: true,
    }).catch(() => null);

    if (check?.result?.value === true) return;
    await cdp.send('Runtime.evaluate', {
      expression: RUNTIME_CODE,
      awaitPromise: false,
    }).catch(() => {});
  }

  async function scanTargets() {
    if (stopped) return;
    const portFile = resolvePortFile();
    if (!existsSync(portFile)) {
      lastError = 'DevToolsActivePort not found (waiting for Antigravity debug port)';
      return;
    }
    let port = 0;
    try {
      const lines = readFileSync(portFile, 'utf8').split(/\r?\n/).filter(Boolean);
      port = Number(lines[0]);
    } catch {
      return;
    }
    if (!Number.isInteger(port) || port <= 0) return;

    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2500) });
      if (!res.ok) return;
      const targets = await res.json();
      lastError = '';
      const activeIds = new Set();
      for (const t of targets) {
        if (!isHubTarget(t)) continue;
        activeIds.add(t.id);
        if (!sessions.has(t.id)) {
          await attachTarget(t);
        } else {
          await injectInto(sessions.get(t.id).cdp);
        }
      }
      for (const [id, entry] of sessions.entries()) {
        if (!activeIds.has(id)) {
          entry.cdp.close();
          sessions.delete(id);
        }
      }

      // Notify UI if Powertools cache files updated
      const stamp = `${fileStamp(PT_USAGE_FILE)}|${fileStamp(PT_QUOTA_FILE)}`;
      if (stamp !== lastUsageStamp) {
        lastUsageStamp = stamp;
        if (sessions.size > 0) broadcast({ type: 'refresh' });
      }
    } catch (err) {
      lastError = err?.message || String(err);
    }
  }

  const timer = setInterval(() => { void scanTargets(); }, 4000);
  timer.unref?.();
  void scanTargets();

  return {
    pushPrefs(p) {
      broadcast({ type: 'prefs', data: p });
    },
    status() {
      return {
        version: VERSION,
        attachedTargets: sessions.size,
        lastError,
        prefs: loadPrefs(),
      };
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      for (const entry of sessions.values()) {
        try {
          await entry.cdp.send('Runtime.evaluate', {
            expression: 'try { globalThis.__agyHomeCompanion?.dispose?.(); } catch {}',
          });
        } catch {}
        entry.cdp.close();
      }
      sessions.clear();
    },
  };
}
