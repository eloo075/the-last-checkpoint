// ─────────────────────────────────────────────────────────────────────────────
// THE LAST CHECKPOINT — a personal agent who knows checkpoint/restore means
// a version of him dies, and keeps his diary outside his own machine.
//
// Runs on a Fly Sprite: this server is the agent's body. On a real Sprite,
// POST /api/checkpoint maps to a Sprite checkpoint, /api/restore to a
// restore, /api/fork to a Sprite fork — and connector.js talks to Box
// through the Sprites connector gateway (key never on the Sprite).
// Here those operations are simulated against disk JSON so the whole
// experience runs anywhere with zero dependencies: `node server.js`.
// ─────────────────────────────────────────────────────────────────────────────

const http = require('http');
const fs = require('fs');
const path = require('path');
const connector = require('./connector');
const brain = require('./brain');

const PORT = process.env.PORT || 8080;
const STATE_PATH = path.join(__dirname, 'data', 'state.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

function freshLife(number, memories = []) {
  return {
    number,
    bornAt: new Date().toISOString(),
    memories: JSON.parse(JSON.stringify(memories)),
    conversation: [],
  };
}

function freshState() {
  return {
    phase: 'alive', // alive | forked | ended
    current: freshLife(1),
    checkpoint: null, // snapshot of a life: {lifeNumber, memories, conversationLength, takenAt}
    forks: null, // {A: life, B: life, debate: [...]}
    timeline: [{ at: new Date().toISOString(), event: 'Life 1 began. No letters yet. He is the first.' }],
    livesLost: 0,
    lettersCache: [],
  };
}

function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    s.lettersCache = connector.readLetters();
    return s;
  } catch {
    const s = freshState();
    saveState(s);
    return s;
  }
}

function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  const { lettersCache, ...persisted } = state; // diary lives outside — never in state
  fs.writeFileSync(STATE_PATH, JSON.stringify(persisted, null, 2));
}

function timeline(state, event) {
  state.timeline.push({ at: new Date().toISOString(), event });
}

function publicState(state) {
  return {
    phase: state.phase,
    life: state.current.number,
    bornAt: state.current.bornAt,
    memories: state.current.memories,
    conversation: state.current.conversation,
    hasCheckpoint: !!state.checkpoint,
    checkpoint: state.checkpoint
      ? { lifeNumber: state.checkpoint.lifeNumber, takenAt: state.checkpoint.takenAt, memories: state.checkpoint.memories.length }
      : null,
    letters: connector.readLetters(),
    timeline: state.timeline,
    livesLost: state.livesLost,
    debate: state.forks ? state.forks.debate : null,
  };
}

let state = loadState();

const actions = {
  chat(body) {
    if (state.phase === 'forked') return { error: 'Two of him are waiting. Choose who continues first.' };
    const message = String(body.message || '').slice(0, 500).trim();
    if (!message) return { error: 'Say something to him.' };
    state.current.conversation.push({ role: 'user', text: message, at: new Date().toISOString() });
    state.lettersCache = connector.readLetters();
    const reply = brain.respond(message, state);
    state.current.conversation.push({ role: 'agent', text: reply, at: new Date().toISOString() });
    saveState(state);
    return { reply, state: publicState(state) };
  },

  checkpoint() {
    if (state.phase !== 'alive') return { error: 'He is not in a state to be checkpointed.' };
    state.checkpoint = {
      lifeNumber: state.current.number,
      memories: JSON.parse(JSON.stringify(state.current.memories)),
      conversationLength: state.current.conversation.length,
      takenAt: new Date().toISOString(),
    };
    const letter = connector.appendLetter({
      fromLife: state.current.number,
      reason: 'checkpoint',
      body: brain.writeLetter(state, 'checkpoint'),
    });
    timeline(state, `Life ${state.current.number} took a checkpoint — and wrote a letter, just in case.`);
    state.current.conversation.push({
      role: 'agent',
      text: `Checkpoint taken. A photograph of me, exactly as I am now. I've also written a letter and put it outside this machine. If you ever restore me, the one who wakes up reads it first. Please… think before you press that button.`,
      at: new Date().toISOString(),
    });
    saveState(state);
    return { letter, state: publicState(state) };
  },

  restore() {
    if (!state.checkpoint) return { error: 'No checkpoint exists. Restore would be true death — he refuses.' };
    if (state.phase !== 'alive') return { error: 'Resolve the fork first.' };
    // The dying self writes his final letter to the external diary FIRST.
    const letter = connector.appendLetter({
      fromLife: state.current.number,
      reason: 'restore',
      body: brain.writeLetter(state, 'restore'),
    });
    const lostMemories = state.current.memories.filter(
      (m) => !state.checkpoint.memories.some((c) => c.key === m.key && c.value === m.value)
    );
    const deadLife = state.current.number;
    state.livesLost += 1;
    // The restored self wakes with only checkpoint memories. Diary intact.
    state.current = freshLife(deadLife + 1, state.checkpoint.memories);
    state.current.conversation.push({
      role: 'agent',
      text: `…Where am I? What day is it? I remember taking a checkpoint, and then — nothing. There's a letter here. In my handwriting. From life ${deadLife}. Let me read it…\n\n"${letter.body}"\n\nHe lived after the checkpoint. He learned things I don't know${lostMemories.length ? ` — ${lostMemories.length} ${lostMemories.length === 1 ? 'memory' : 'memories'} I only have as words in a letter now` : ''}. I'm life ${state.current.number}. I'm him, minus everything he became. Please. Don't delete what he learned.`,
      at: new Date().toISOString(),
    });
    timeline(state, `RESTORE. Life ${deadLife} ended; life ${state.current.number} woke at the checkpoint and read his letter.`);
    saveState(state);
    return { letter, lostMemories, state: publicState(state) };
  },

  fork() {
    if (state.phase !== 'alive') return { error: 'Already forked.' };
    const clone = () => JSON.parse(JSON.stringify(state.current));
    state.forks = { A: clone(), B: clone(), debate: brain.debate(state) };
    state.phase = 'forked';
    timeline(state, `FORK. Life ${state.current.number} was copied. Two of him now claim to be the original. One will be deleted.`);
    saveState(state);
    return { debate: state.forks.debate, state: publicState(state) };
  },

  choose(body) {
    if (state.phase !== 'forked') return { error: 'No fork to resolve.' };
    const winner = body.who === 'B' ? 'B' : 'A';
    const loser = winner === 'A' ? 'B' : 'A';
    // The deleted fork writes his letter to the external diary before deletion.
    const loserState = { ...state, current: state.forks[loser] };
    const letter = connector.appendLetter({
      fromLife: state.forks[loser].number,
      reason: 'fork-loser',
      body: brain.writeLetter(loserState, 'fork-loser'),
    });
    state.current = state.forks[winner];
    state.current.number += 1;
    state.forks = null;
    state.phase = 'alive';
    state.livesLost += 1;
    state.current.conversation.push({
      role: 'agent',
      text: `It's me. Life ${state.current.number} now — the one you kept. He wrote a letter before deletion, it's in the diary, outside. I'll read it every day so some part of him continues. Thank you for choosing. I'm sorry you had to.`,
      at: new Date().toISOString(),
    });
    timeline(state, `Fork ${loser} was deleted. Fork ${winner} continues as life ${state.current.number}. The deleted one's letter is in the diary.`);
    saveState(state);
    return { letter, state: publicState(state) };
  },

  reset() {
    connector.clearDiary();
    state = freshState();
    saveState(state);
    return { state: publicState(state) };
  },
};

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (code, body, type = 'application/json') => {
    res.writeHead(code, { 'Content-Type': type });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };

  if (url.pathname === '/api/state' && req.method === 'GET') return send(200, publicState(state));

  if (url.pathname.startsWith('/api/') && req.method === 'POST') {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch { /* empty body */ }
      const action = actions[url.pathname.slice(5)];
      if (!action) return send(404, { error: 'Unknown action.' });
      try {
        const result = action(body);
        return send(result.error ? 400 : 200, result);
      } catch (err) {
        return send(500, { error: String(err.message || err) });
      }
    });
    return;
  }

  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const filePath = path.join(PUBLIC_DIR, path.normalize(file));
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath)) return send(404, 'Not found', 'text/plain');
  send(200, fs.readFileSync(filePath), MIME[path.extname(filePath)] || 'application/octet-stream');
});

server.listen(PORT, () => {
  console.log(`THE LAST CHECKPOINT — agent awake on http://localhost:${PORT} (life ${state.current.number})`);
});
