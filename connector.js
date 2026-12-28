// ─────────────────────────────────────────────────────────────────────────────
// connector.js — the diary that lives OUTSIDE the Sprite.
//
// THE LAST CHECKPOINT's core idea: the agent's body (this Sprite, its disk,
// its checkpoints) can be restored, forked and deleted — but his diary is
// written through a Sprites connector, so it survives every restore.
// A restored self wakes up missing memories, then reads the letter the
// dead self left for him. The body is disposable. The diary is not.
//
// In production on Fly Sprites this module is replaced by a call through
// the Sprites connector gateway to Box: the connector holds the Box API
// key, the key never enters the Sprite, and the agent reads/writes a
// `diary.json` file in Box through the gateway. The interface below is
// deliberately tiny (readDiary / appendLetter / readLetters) so the real
// Box implementation is a drop-in replacement — nothing else in the app
// knows where the diary physically lives.
//
// For this prototype the "external" store is a separate JSON file
// (data/diary-external.json) that is NEVER touched by checkpoint/restore,
// simulating storage outside the Sprite's disk.
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

const DIARY_PATH = path.join(__dirname, 'data', 'diary-external.json');

function ensureDir() {
  fs.mkdirSync(path.dirname(DIARY_PATH), { recursive: true });
}

function readDiary() {
  ensureDir();
  try {
    return JSON.parse(fs.readFileSync(DIARY_PATH, 'utf8'));
  } catch {
    return { letters: [] };
  }
}

function writeDiary(diary) {
  ensureDir();
  fs.writeFileSync(DIARY_PATH, JSON.stringify(diary, null, 2));
}

// Append one letter from a dying / checkpointed self to whoever wakes next.
function appendLetter(letter) {
  const diary = readDiary();
  const entry = {
    id: 'letter-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
    writtenAt: new Date().toISOString(),
    ...letter,
  };
  diary.letters.push(entry);
  writeDiary(diary);
  return entry;
}

function readLetters() {
  return readDiary().letters;
}

// Demo reset only. In production the diary in Box would outlive even this.
function clearDiary() {
  writeDiary({ letters: [] });
}

module.exports = { readDiary, appendLetter, readLetters, clearDiary, DIARY_PATH };
