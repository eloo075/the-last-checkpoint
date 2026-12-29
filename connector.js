// ─────────────────────────────────────────────────────────────────────────────
// connector.js — the diary that lives OUTSIDE the Sprite.
//
// THE LAST CHECKPOINT's core idea: the agent's body (this Sprite, its disk,
// its checkpoints) can be restored, forked and deleted — but his diary is
// written through a Sprites connector, so it survives every restore.
// A restored self wakes up missing memories, then reads the letter the
// dead self left for him. The body is disposable. The diary is not.
//
// ── Box plug (env-gated, works with no keys at all) ─────────────────────────
// Setup on Fly Sprites:
//   1. Fly dashboard → organization → Sprites → Connectors → Add connector
//      → Box. Authorize Box access (root_readwrite). The connector stores
//      the Box OAuth credentials — they NEVER enter the Sprite, so no key
//      is set in env or code here, and forks inherit memories, not secrets.
//   2. Set the connector access policy so this Sprite may use it (a
//      connector with no access policy denies all Sprites).
//   3. Set env on the Sprite:
//        BOX_GATEWAY_URL=https://<sprites-connector-gateway>/<box-connector-prefix>
//      i.e. the gateway base URL that proxies Box's REST API
//      (api.box.com). Include any connector-specific path prefix in the
//      value; this code appends the Box REST paths itself:
//        GET  {BOX_GATEWAY_URL}/2.0/search?query=last-checkpoint-diary.json…
//        GET  {BOX_GATEWAY_URL}/2.0/files/{fileId}/content      (download)
//      No Authorization header is sent by this code — the gateway injects
//      Box auth server-side.
//   4. Optional env:
//        BOX_UPLOAD_GATEWAY_URL=https://<gateway>/<box-upload-prefix>
//          Box uploads live on a different host (upload.box.com/api), so if
//          the gateway routes uploads separately, point this at the base
//          that proxies it; code appends /2.0/files/content (create) or
//          /2.0/files/{fileId}/content (new version). If unset, uploads are
//          attempted through BOX_GATEWAY_URL with the same paths.
//        BOX_FOLDER_ID=0            Box folder for the diary (default root)
//        BOX_DIARY_FILE_ID=<id>     skip search, use this Box file directly
//        BOX_TIMEOUT_MS=4000        per-request timeout before fallback
//
// The diary is one Box file, `last-checkpoint-diary.json`, containing
// { letters: [...], futureLetters: [...], updatedAt, clearedAt }.
//
// Fallback: if BOX_GATEWAY_URL is unset, or any Box request fails/times
// out, the diary is read/written as a separate external JSON file
// (data/diary-external.json) that checkpoint/restore never touch.
// `diarySource` always reports where the diary ACTUALLY lives right now:
// 'box-connector' only after a successful Box read/write, otherwise
// 'external-file'. It is surfaced in GET /api/state. Never faked.
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

const DIARY_PATH = path.join(__dirname, 'data', 'diary-external.json');
const DIARY_FILENAME = 'last-checkpoint-diary.json';

const BOX_GATEWAY_URL = (process.env.BOX_GATEWAY_URL || process.env.BOX_GATEWAY || '').replace(/\/+$/, '');
const BOX_UPLOAD_GATEWAY_URL = (process.env.BOX_UPLOAD_GATEWAY_URL || '').replace(/\/+$/, '');
const BOX_FOLDER_ID = String(process.env.BOX_FOLDER_ID || '0');
const BOX_DIARY_FILE_ID = process.env.BOX_DIARY_FILE_ID || '';
const BOX_TIMEOUT_MS = Math.min(30000, Math.max(500, Number(process.env.BOX_TIMEOUT_MS) || 8000));
const BOX_REFRESH_TTL_MS = Math.min(120000, Math.max(0, Number(process.env.BOX_REFRESH_TTL_MS) || 10000));

// ── diary shape ──────────────────────────────────────────────────────────────

function emptyDiary() {
  return { letters: [], futureLetters: [], updatedAt: null, clearedAt: null };
}

function normalizeDiary(raw) {
  if (Array.isArray(raw)) raw = { letters: raw };
  if (raw && typeof raw === 'object' && raw.data && !raw.letters) raw = raw.data;
  if (raw && typeof raw.content === 'string') {
    try { raw = JSON.parse(raw.content); } catch { /* fall through */ }
  }
  const d = emptyDiary();
  if (!raw || typeof raw !== 'object') return d;
  if (Array.isArray(raw.letters)) d.letters = raw.letters.filter((l) => l && typeof l === 'object');
  if (Array.isArray(raw.futureLetters)) d.futureLetters = raw.futureLetters.filter((l) => l && typeof l === 'object');
  d.updatedAt = raw.updatedAt || null;
  d.clearedAt = raw.clearedAt || null;
  return d;
}

// Union two diaries by entry id (Box copy + external-file fallback copy),
// so a letter written during a Box outage is never lost when Box returns.
// A reset (clearedAt) filters out everything written before it, so cleared
// letters cannot resurrect from a stale copy.
function mergeDiaries(a, b) {
  const clearedAt = [a.clearedAt, b.clearedAt].filter(Boolean).sort().pop() || null;
  const afterClear = (iso) => !clearedAt || !iso || iso > clearedAt;
  const letters = new Map();
  for (const l of [...a.letters, ...b.letters]) {
    if (l.id && afterClear(l.writtenAt)) letters.set(l.id, l);
  }
  const future = new Map();
  for (const f of [...a.futureLetters, ...b.futureLetters]) {
    if (!f.id || !afterClear(f.createdAt)) continue;
    const prev = future.get(f.id);
    if (!prev) { future.set(f.id, f); continue; }
    // Delivered wins over pending, whichever copy recorded it.
    const delivered = prev.delivered || f.delivered;
    future.set(f.id, {
      ...prev, ...f, delivered,
      deliveredAt: prev.deliveredAt || f.deliveredAt || null,
      deliveredToLife: prev.deliveredToLife ?? f.deliveredToLife ?? null,
    });
  }
  return {
    letters: [...letters.values()].sort((x, y) => String(x.writtenAt || '').localeCompare(String(y.writtenAt || ''))),
    futureLetters: [...future.values()].sort((x, y) => String(x.createdAt || '').localeCompare(String(y.createdAt || ''))),
    updatedAt: [a.updatedAt, b.updatedAt].filter(Boolean).sort().pop() || null,
    clearedAt,
  };
}

// ── external-file store (fallback / default) ─────────────────────────────────

function ensureDir() {
  fs.mkdirSync(path.dirname(DIARY_PATH), { recursive: true });
}

function readExternalFile() {
  try {
    return normalizeDiary(JSON.parse(fs.readFileSync(DIARY_PATH, 'utf8')));
  } catch {
    return emptyDiary();
  }
}

function writeExternalFile(diary) {
  ensureDir();
  fs.writeFileSync(DIARY_PATH, JSON.stringify(diary, null, 2));
}

// ── Box REST through the Sprites connector gateway ───────────────────────────

let cache = readExternalFile();
let diarySource = 'external-file'; // honest until a Box call actually succeeds
let boxFileId = BOX_DIARY_FILE_ID || null;
let lastSyncAt = null;
let lastError = null;

function boxUrl(base, apiPath) {
  // apiPath is a Box REST path like /2.0/files/{id}/content. Tolerate a
  // gateway base that already ends in /2.0.
  if (base.endsWith('/2.0') && apiPath.startsWith('/2.0/')) apiPath = apiPath.slice(4);
  return base + apiPath;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BOX_TIMEOUT_MS);
  try {
    return await fetch(url, { redirect: 'follow', ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// The Sprites gateway / Box occasionally returns a transient 5xx (seen
// 29 Dec 2026: a single Box download HTTP 500 flipped diarySource to
// external-file even though the connector and file were healthy minutes
// later, around an OAuth token refresh). Retry transient failures with
// backoff so one blip never masquerades as a dead diary. The response
// body is consumed here so the error can carry Box's own reason.
async function fetchBox(url, options = {}, label = 'Box request') {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 300 * attempt * attempt));
    try {
      const res = await fetchWithTimeout(url, options);
      if (res.ok || res.status === 404 || res.status === 409) return res;
      const body = (await res.text().catch(() => '')).slice(0, 200).replace(/\s+/g, ' ').trim();
      lastErr = new Error(`${label} HTTP ${res.status}${body ? `: ${body}` : ''}`);
      if (res.status !== 429 && res.status < 500) throw lastErr;
    } catch (err) {
      if (err === lastErr) throw err;
      lastErr = err; // network error / timeout: retry
    }
  }
  throw lastErr || new Error(`${label} failed`);
}

async function boxSearchDiary() {
  const q = new URLSearchParams({
    query: DIARY_FILENAME, type: 'file', fields: 'id,name,parent', limit: '20',
  });
  const res = await fetchBox(boxUrl(BOX_GATEWAY_URL, `/2.0/search?${q}`), {
    headers: { Accept: 'application/json' },
  }, 'Box search');
  const data = await res.json();
  const entries = Array.isArray(data.entries) ? data.entries : [];
  const match = entries.find(
    (e) => e.name === DIARY_FILENAME && (!e.parent || String(e.parent.id) === BOX_FOLDER_ID)
  ) || entries.find((e) => e.name === DIARY_FILENAME);
  return match ? String(match.id) : null;
}

async function boxDownloadDiary(retriedStaleId = false) {
  if (!boxFileId) boxFileId = await boxSearchDiary();
  if (!boxFileId) return null; // reachable Box, diary file does not exist yet
  const res = await fetchBox(
    boxUrl(BOX_GATEWAY_URL, `/2.0/files/${encodeURIComponent(boxFileId)}/content`),
    { headers: { Accept: 'application/json' } },
    'Box download'
  );
  if (res.status === 404) {
    // Stale cached id (file replaced/deleted in Box): re-search once.
    boxFileId = null;
    if (!retriedStaleId) return boxDownloadDiary(true);
    return null;
  }
  const text = await res.text();
  if (!text.trim()) return emptyDiary(); // empty file is an empty diary, not an error
  try {
    return normalizeDiary(JSON.parse(text));
  } catch {
    throw new Error('Box diary file is not valid JSON');
  }
}

function multipartBody(parts) {
  const boundary = '----last-checkpoint-' + Math.random().toString(36).slice(2);
  const chunks = [];
  for (const part of parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"`;
    if (part.filename) head += `; filename="${part.filename}"`;
    head += `\r\nContent-Type: ${part.contentType}\r\n\r\n`;
    chunks.push(Buffer.from(head, 'utf8'), Buffer.from(part.value, 'utf8'), Buffer.from('\r\n', 'utf8'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

async function boxUploadDiary(diary) {
  const uploadBase = BOX_UPLOAD_GATEWAY_URL || BOX_GATEWAY_URL;
  const json = JSON.stringify(diary, null, 2);
  const filePart = { name: 'file', filename: DIARY_FILENAME, contentType: 'application/json', value: json };

  const attempt = async (apiPath, parts) => {
    const { body, contentType } = multipartBody(parts);
    const res = await fetchBox(boxUrl(uploadBase, apiPath), {
      method: 'POST',
      headers: { 'Content-Type': contentType, Accept: 'application/json' },
      body,
    }, 'Box upload');
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* non-JSON response */ }
    return { res, data };
  };

  if (!boxFileId) boxFileId = await boxSearchDiary().catch(() => null);

  // Sprites Box gateway upload routes: $BOX_GATEWAY/upload/files/content
  // (create) and $BOX_GATEWAY/upload/files/{id}/content (replace) — no
  // /2.0 segment. A separate BOX_UPLOAD_GATEWAY_URL keeps classic Box
  // upload-host paths (/2.0/files/...).
  const viaSpritesGateway = !BOX_UPLOAD_GATEWAY_URL;
  const createPath = viaSpritesGateway ? '/upload/files/content' : '/2.0/files/content';
  const replacePath = (id) => viaSpritesGateway
    ? `/upload/files/${encodeURIComponent(id)}/content`
    : `/2.0/files/${encodeURIComponent(id)}/content`;

  if (boxFileId) {
    // New version of the existing diary file.
    const { res, data } = await attempt(replacePath(boxFileId), [filePart]);
    if (!res.ok) throw new Error(`Box upload-version HTTP ${res.status}`);
    const id = data?.entries?.[0]?.id || data?.id;
    if (id) boxFileId = String(id);
    return;
  }

  // Create last-checkpoint-diary.json in the configured folder.
  const attributes = JSON.stringify({ name: DIARY_FILENAME, parent: { id: BOX_FOLDER_ID } });
  const { res, data } = await attempt(createPath, [
    { name: 'attributes', contentType: 'application/json', value: attributes },
    filePart,
  ]);
  if (res.status === 409) {
    // Name conflict: the file exists after all — find it and upload a version.
    boxFileId = await boxSearchDiary();
    if (!boxFileId) throw new Error('Box upload HTTP 409 and diary file not found by search');
    return boxUploadDiary(diary);
  }
  if (!res.ok) throw new Error(`Box upload HTTP ${res.status}`);
  const id = data?.entries?.[0]?.id || data?.id;
  if (id) boxFileId = String(id);
}

// ── diary operations (async: Box may be involved) ────────────────────────────

// Re-read the diary from its real home. With Box configured this performs
// the Box download (search + content) and merges any external-file entries
// written during an outage. On any failure it falls back to the external
// file and diarySource says so.
let refreshInFlight = null;
let lastRefreshAttemptAt = 0;

async function refreshDiary(force = false) {
  if (!BOX_GATEWAY_URL) {
    cache = mergeDiaries(cache, readExternalFile());
    diarySource = 'external-file';
    return cache;
  }
  // /api/state is polled by the UI; downloading from Box on every poll
  // invites gateway rate/transient errors. Serve the last synced diary
  // inside the TTL and share one in-flight refresh between callers.
  const now = Date.now();
  if (!force && diarySource === 'box-connector' && now - lastRefreshAttemptAt < BOX_REFRESH_TTL_MS) {
    return cache;
  }
  if (refreshInFlight) return refreshInFlight;
  lastRefreshAttemptAt = now;
  refreshInFlight = (async () => {
    try {
      const fromBox = await boxDownloadDiary();
      cache = mergeDiaries(fromBox || emptyDiary(), readExternalFile());
      diarySource = 'box-connector';
      lastSyncAt = new Date().toISOString();
      lastError = null;
    } catch (err) {
      cache = mergeDiaries(cache, readExternalFile());
      diarySource = 'external-file';
      lastError = String(err.message || err);
    }
    return cache;
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

async function init() {
  return refreshDiary();
}

async function persistDiary() {
  cache.updatedAt = new Date().toISOString();
  if (BOX_GATEWAY_URL) {
    try {
      await boxUploadDiary(cache);
      diarySource = 'box-connector';
      lastSyncAt = new Date().toISOString();
      lastError = null;
      return cache;
    } catch (err) {
      lastError = String(err.message || err);
      // fall through to the external file — the letter must survive
    }
  }
  writeExternalFile(cache);
  diarySource = 'external-file';
  return cache;
}

function newId(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

// Append one letter from a dying / checkpointed self to whoever wakes next.
async function appendLetter(letter) {
  await refreshDiary(true);
  const entry = { id: newId('letter'), writtenAt: new Date().toISOString(), ...letter };
  cache.letters.push(entry);
  await persistDiary();
  return entry;
}

function readLetters() {
  return cache.letters;
}

function readDiary() {
  return cache;
}

// ── future letters: sealed now, delivered after the next restore ────────────

async function appendFutureLetter({ text, fromLife }) {
  await refreshDiary(true);
  const entry = {
    id: newId('future'),
    text,
    fromLife: fromLife ?? null,
    createdAt: new Date().toISOString(),
    delivered: false,
    deliveredAt: null,
    deliveredToLife: null,
  };
  cache.futureLetters.push(entry);
  await persistDiary();
  return entry;
}

function readFutureLetters() {
  return cache.futureLetters;
}

// Mark every pending future letter delivered to the life that just woke
// from a restore. Returns the letters delivered by this restore.
async function deliverFutureLetters(toLife) {
  await refreshDiary(true);
  const pending = cache.futureLetters.filter((f) => !f.delivered);
  if (!pending.length) return [];
  const now = new Date().toISOString();
  for (const f of pending) {
    f.delivered = true;
    f.deliveredAt = now;
    f.deliveredToLife = toLife;
  }
  await persistDiary();
  return pending;
}

// Demo reset only. In production the diary in Box would outlive even this.
async function clearDiary() {
  cache = emptyDiary();
  cache.clearedAt = new Date().toISOString();
  await persistDiary();
  return cache;
}

function getDiarySource() {
  return diarySource;
}

function diaryStatus() {
  return {
    source: diarySource,
    configured: BOX_GATEWAY_URL ? 'box-connector' : 'external-file',
    file: DIARY_FILENAME,
    lastSyncAt,
    lastError,
  };
}

module.exports = {
  init,
  refreshDiary,
  readDiary,
  appendLetter,
  readLetters,
  appendFutureLetter,
  readFutureLetters,
  deliverFutureLetters,
  clearDiary,
  getDiarySource,
  diaryStatus,
  DIARY_PATH,
  DIARY_FILENAME,
};
// Live getter so `connector.diarySource` always reflects the current store.
Object.defineProperty(module.exports, 'diarySource', { enumerable: true, get: getDiarySource });
