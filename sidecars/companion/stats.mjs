import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';

const HOME = homedir();
const PT_DATA_DIR = join(HOME, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools');
const SELF_DATA_DIR = join(HOME, '.gemini', 'antigravity', 'plugin_data', 'agy-home-companion');
const PREFS_FILE = join(SELF_DATA_DIR, 'prefs.json');

export const DEFAULT_PREFS = Object.freeze({
  showHomeCard: true,
  showMascot: true,
  roamEnabled: true,
  sfxEnabled: true,
  sfxVolume: 35, // 0..100
  showHabitat: true,
  habitatMode: 'auto', // 'auto' | 'coffee' | 'cactus' | 'lantern' | 'lamp' | 'candle' | 'crystal'
  habitatPos: { pct: 84, offsetY: 0 },
  greetingName: '',
  mascotPos: { mode: 'rim', rightPx: 10 },
});

const HABITAT_MODES = new Set(['auto', 'coffee', 'cactus', 'lantern', 'lamp', 'candle', 'crystal']);

function sanitizeHabitatPos(raw) {
  if (!raw || typeof raw !== 'object') return { pct: 84, offsetY: 0 };
  const pct = Number(raw.pct);
  const offsetY = Number(raw.offsetY);
  return {
    pct: Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : 84,
    offsetY: Number.isFinite(offsetY) ? Math.max(-24, Math.min(24, Math.round(offsetY))) : 0,
  };
}

function sanitizeMascotPos(raw) {
  if (!raw || typeof raw !== 'object') return { mode: 'rim', rightPx: 10 };
  if (raw.mode === 'free') {
    const xPct = Number(raw.xPct);
    const yPct = Number(raw.yPct);
    if (Number.isFinite(xPct) && Number.isFinite(yPct)) {
      return {
        mode: 'free',
        xPct: Math.max(0.01, Math.min(0.95, xPct)),
        yPct: Math.max(0.04, Math.min(0.92, yPct)),
      };
    }
  }
  const rightPx = Number(raw.rightPx);
  return {
    mode: 'rim',
    rightPx: Number.isFinite(rightPx) ? Math.max(2, Math.min(900, Math.round(rightPx))) : 10,
  };
}

export function loadPrefs() {
  try {
    if (existsSync(PREFS_FILE)) {
      const parsed = JSON.parse(readFileSync(PREFS_FILE, 'utf8'));
      const vol = Number(parsed.sfxVolume);
      return {
        showHomeCard: parsed.showHomeCard !== false,
        showMascot: parsed.showMascot !== false,
        roamEnabled: parsed.roamEnabled !== false,
        sfxEnabled: parsed.sfxEnabled !== false,
        sfxVolume: Number.isFinite(vol) ? Math.max(0, Math.min(100, Math.round(vol))) : 35,
        showHabitat: parsed.showHabitat !== false,
        habitatMode: HABITAT_MODES.has(parsed.habitatMode) ? parsed.habitatMode : 'auto',
        habitatPos: sanitizeHabitatPos(parsed.habitatPos),
        greetingName: typeof parsed.greetingName === 'string' ? parsed.greetingName.trim().slice(0, 40) : '',
        mascotPos: sanitizeMascotPos(parsed.mascotPos),
      };
    }
  } catch {}
  return { ...DEFAULT_PREFS, habitatPos: { ...DEFAULT_PREFS.habitatPos }, mascotPos: { ...DEFAULT_PREFS.mascotPos } };
}

export function savePrefs(patch = {}) {
  const cur = loadPrefs();
  const nextVol = patch.sfxVolume !== undefined ? Number(patch.sfxVolume) : cur.sfxVolume;
  const next = {
    showHomeCard: typeof patch.showHomeCard === 'boolean' ? patch.showHomeCard : cur.showHomeCard,
    showMascot: typeof patch.showMascot === 'boolean' ? patch.showMascot : cur.showMascot,
    roamEnabled: typeof patch.roamEnabled === 'boolean' ? patch.roamEnabled : cur.roamEnabled,
    sfxEnabled: typeof patch.sfxEnabled === 'boolean' ? patch.sfxEnabled : cur.sfxEnabled,
    sfxVolume: Number.isFinite(nextVol) ? Math.max(0, Math.min(100, Math.round(nextVol))) : cur.sfxVolume,
    showHabitat: typeof patch.showHabitat === 'boolean' ? patch.showHabitat : cur.showHabitat,
    habitatMode: HABITAT_MODES.has(patch.habitatMode) ? patch.habitatMode : cur.habitatMode,
    habitatPos: patch.habitatPos !== undefined ? sanitizeHabitatPos(patch.habitatPos) : cur.habitatPos,
    greetingName: typeof patch.greetingName === 'string' ? patch.greetingName.trim().slice(0, 40) : cur.greetingName,
    mascotPos: patch.mascotPos !== undefined ? sanitizeMascotPos(patch.mascotPos) : cur.mascotPos,
  };
  try {
    mkdirSync(dirname(PREFS_FILE), { recursive: true });
    writeFileSync(PREFS_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch {}
  return next;
}

export function defaultGreetingName() {
  try {
    return userInfo().username || '';
  } catch {
    return '';
  }
}

let usageCache = { mtimeMs: 0, size: 0, rows: [] };
let quotaCache = { mtimeMs: 0, size: 0, rows: [] };

function readJsonCached(filePath, cacheObj) {
  try {
    if (!existsSync(filePath)) return [];
    const st = statSync(filePath);
    if (st.mtimeMs === cacheObj.mtimeMs && st.size === cacheObj.size) {
      return cacheObj.rows;
    }
    const raw = JSON.parse(readFileSync(filePath, 'utf8'));
    const rows = Array.isArray(raw) ? raw : [];
    cacheObj.mtimeMs = st.mtimeMs;
    cacheObj.size = st.size;
    cacheObj.rows = rows;
    return rows;
  } catch {
    return cacheObj.rows || [];
  }
}

function localDayKey(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function cleanModelName(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'Unknown';
  return s.replace(/\s*\((?:low|medium|high|xhigh|extra\s+high|max|minimal|thinking)\)\s*$/i, '').trim() || s;
}

function detectModelCamp(name) {
  const s = String(name || '').toLowerCase();
  if (/gemini|palm|bard/.test(s)) return 'gemini';
  if (/claude|anthropic|opus|sonnet|haiku/.test(s)) return 'claude';
  if (/gpt|openai|codex|\bo[134](?:-|\b)/.test(s)) return 'gpt';
  if (/deepseek/.test(s)) return 'deepseek';
  return 'other';
}

function isAuxRecord(r) {
  return r?.kind === 'compaction' || r?.role === 'compaction' || r?.kind === 'checkpoint' || r?.role === 'checkpoint';
}

function isSubagentRecord(r) {
  return Boolean(r?.isSubagent || r?.subagent || r?.role === 'subagent' || r?.role === 'swarm' || r?.kind === 'subagent');
}

const QUOTA_GROUP_META = {
  'gemini-5h': { pool: 'gemini', label: 'Gemini', window: '5h' },
  'gemini-weekly': { pool: 'gemini', label: 'Gemini', window: 'weekly' },
  '3p-5h': { pool: '3p', label: 'Claude / 3P', window: '5h' },
  '3p-weekly': { pool: '3p', label: 'Claude / 3P', window: 'weekly' },
  'claude-5h': { pool: '3p', label: 'Claude / 3P', window: '5h' },
  'claude-weekly': { pool: '3p', label: 'Claude / 3P', window: 'weekly' },
};

function buildQuotasSnapshot(nowMs = Date.now()) {
  const quotaFile = join(PT_DATA_DIR, 'quota-samples.json');
  const rows = readJsonCached(quotaFile, quotaCache);
  const latestByGroup = new Map();

  for (const row of rows) {
    if (!row || typeof row.id !== 'string') continue;
    const parts = row.id.split('::');
    const groupKey = parts.length > 1 ? parts[parts.length - 1] : row.id;
    const cps = Array.isArray(row.checkpoints) ? row.checkpoints : [];
    const lastCp = cps.length ? cps[cps.length - 1] : null;
    if (!lastCp || !Number.isFinite(Number(lastCp.fraction))) continue;

    const updatedAt = Number(row.lastAt || lastCp.atMs || 0);
    const resetTimeMs = Number(row.resetTimeMs || 0);
    const prev = latestByGroup.get(groupKey);
    const isFresh = resetTimeMs > nowMs;
    const prevFresh = prev ? prev.resetTimeMs > nowMs : false;

    if (!prev || (isFresh && !prevFresh) || (isFresh === prevFresh && updatedAt > prev.updatedAt)) {
      latestByGroup.set(groupKey, {
        groupKey,
        fraction: Math.max(0, Math.min(1, Number(lastCp.fraction))),
        resetTimeMs,
        updatedAt,
        observedRequests: Number(lastCp.observedRequests || 0),
        observedTokens: Number(lastCp.observedTokens || 0),
      });
    }
  }

  const pools = new Map();
  for (const [groupKey, entry] of latestByGroup.entries()) {
    const meta = QUOTA_GROUP_META[groupKey] || {
      pool: groupKey.replace(/-(?:5h|weekly)$/i, ''),
      label: groupKey.replace(/-(?:5h|weekly)$/i, '').toUpperCase(),
      window: /weekly/i.test(groupKey) ? 'weekly' : '5h',
    };
    let pool = pools.get(meta.pool);
    if (!pool) {
      pool = { id: meta.pool, label: meta.label, windows: [] };
      pools.set(meta.pool, pool);
    }
    const resetInMs = entry.resetTimeMs > nowMs ? entry.resetTimeMs - nowMs : 0;
    pool.windows.push({
      key: meta.window,
      label: meta.window === 'weekly' ? 'Weekly' : '5h',
      remaining: entry.fraction,
      resetInMs,
      resetTimeMs: entry.resetTimeMs,
      observedRequests: entry.observedRequests,
      observedTokens: entry.observedTokens,
    });
  }

  const out = [...pools.values()].map(p => {
    p.windows.sort((a, b) => (a.key === '5h' ? -1 : b.key === '5h' ? 1 : 0));
    const minRem = p.windows.reduce((m, w) => Math.min(m, w.remaining), 1);
    const status = minRem <= 0.15 ? 'low' : minRem <= 0.35 ? 'tight' : 'healthy';
    return { ...p, status };
  });
  out.sort((a, b) => (a.id === 'gemini' ? -1 : b.id === 'gemini' ? 1 : a.label.localeCompare(b.label)));
  return out;
}

export function buildHomeSnapshot({ project = 'all', range = 'all' } = {}) {
  const nowMs = Date.now();
  const usageFile = join(PT_DATA_DIR, 'usage-history-cache.json');
  const allRows = readJsonCached(usageFile, usageCache);

  // Collect available project list across all rows
  const projectSet = new Set();
  for (const r of allRows) {
    if (!r) continue;
    const p = String(r.projectName || '').trim();
    if (p) projectSet.add(p);
  }
  const projects = [...projectSet].sort((a, b) => a.localeCompare(b));

  const cutoffMs = range === '7d'
    ? nowMs - 7 * 86400_000
    : range === '30d'
      ? nowMs - 30 * 86400_000
      : 0;

  const convIds = new Set();
  const activeDays = new Set();
  const dailyMap = new Map();
  const modelMap = new Map();

  let messages = 0;
  let totalTokens = 0;
  let mainTokens = 0;
  let subTokens = 0;
  let cacheReadSum = 0;
  let promptSum = 0;

  for (const r of allRows) {
    if (!r) continue;
    const ts = Number(r.timestampMs || 0);
    if (cutoffMs > 0 && ts < cutoffMs) continue;
    if (project && project !== 'all') {
      const pName = String(r.projectName || '').trim() || '(No Project)';
      if (pName !== project) continue;
    }

    const inTok = Math.max(0, Number(r.inputTokens) || 0);
    const cacheTok = Math.max(0, Number(r.cacheReadTokens) || 0);
    const outTok = Math.max(0, Number(r.outputTokens) || 0);
    const rowTok = inTok + cacheTok + outTok;

    if (r.conversationId) convIds.add(String(r.conversationId));
    if (!isAuxRecord(r)) messages += 1;

    totalTokens += rowTok;
    if (isSubagentRecord(r)) subTokens += rowTok;
    else mainTokens += rowTok;

    if (inTok + cacheTok > 0) {
      cacheReadSum += cacheTok;
      promptSum += inTok + cacheTok;
    }

    if (ts > 0) {
      const dk = localDayKey(ts);
      activeDays.add(dk);
      let dEntry = dailyMap.get(dk);
      if (!dEntry) {
        dEntry = { date: dk, calls: 0, tokens: 0 };
        dailyMap.set(dk, dEntry);
      }
      dEntry.calls += 1;
      dEntry.tokens += rowTok;
    }

    const modelName = cleanModelName(r.model);
    if (modelName && modelName !== 'Unknown') {
      let mEntry = modelMap.get(modelName);
      if (!mEntry) {
        mEntry = {
          name: modelName,
          camp: detectModelCamp(modelName),
          calls: 0,
          tokens: 0,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          tpsSum: 0,
          tpsCount: 0,
        };
        modelMap.set(modelName, mEntry);
      }
      mEntry.calls += 1;
      mEntry.tokens += rowTok;
      mEntry.inputTokens += inTok;
      mEntry.cacheReadTokens += cacheTok;
      mEntry.outputTokens += outTok;
      const tps = Number(r.tps || 0);
      if (Number.isFinite(tps) && tps > 0) {
        mEntry.tpsSum += tps;
        mEntry.tpsCount += 1;
      }
    }
  }

  const models = [...modelMap.values()]
    .map(m => ({
      name: m.name,
      camp: m.camp,
      calls: m.calls,
      tokens: m.tokens,
      share: totalTokens > 0 ? m.tokens / totalTokens : 0,
      cacheHitRate: (m.inputTokens + m.cacheReadTokens) > 0
        ? (m.cacheReadTokens / (m.inputTokens + m.cacheReadTokens)) * 100
        : 0,
      avgTps: m.tpsCount > 0 ? m.tpsSum / m.tpsCount : 0,
    }))
    .sort((a, b) => b.tokens - a.tokens);

  const favoriteModel = models[0]?.name || '—';
  const cacheHitRate = promptSum > 0 ? (cacheReadSum / promptSum) * 100 : 0;
  const mainPct = totalTokens > 0 ? Math.round((mainTokens / totalTokens) * 100) : 100;
  const subPct = Math.max(0, 100 - mainPct);

  // Build 24-week (168-day) heatmap aligned so last column ends on Saturday of current week
  const today = new Date(nowMs);
  today.setHours(12, 0, 0, 0);
  const endOfWeekOffset = 6 - today.getDay(); // 0=Sun..6=Sat
  const endDate = new Date(today.getTime() + endOfWeekOffset * 86400_000);
  const weeks = 24;
  const totalCells = weeks * 7;
  const startDate = new Date(endDate.getTime() - (totalCells - 1) * 86400_000);

  let maxDayTokens = 0;
  const rawCells = [];
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(startDate.getTime() + i * 86400_000);
    const dk = localDayKey(dt.getTime());
    const future = dt.getTime() > today.getTime() + 43200_000;
    const hit = !future ? dailyMap.get(dk) : null;
    const tok = hit ? hit.tokens : 0;
    if (tok > maxDayTokens) maxDayTokens = tok;
    rawCells.push({
      date: dk,
      calls: hit ? hit.calls : 0,
      tokens: tok,
      future,
    });
  }

  const heatmap = rawCells.map(c => {
    let level = 0;
    if (!c.future && c.tokens > 0 && maxDayTokens > 0) {
      const ratio = c.tokens / maxDayTokens;
      level = ratio >= 0.72 ? 4 : ratio >= 0.42 ? 3 : ratio >= 0.18 ? 2 : 1;
    }
    return { ...c, level };
  });

  const quotas = buildQuotasSnapshot(nowMs);

  return {
    generatedAt: nowMs,
    project,
    range,
    projects,
    sessions: convIds.size,
    messages,
    totalTokens,
    mainPct,
    subPct,
    activeDays: activeDays.size,
    cacheHitRate,
    favoriteModel,
    heatmap,
    models: models.slice(0, 12),
    quotas,
  };
}
