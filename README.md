# THE LAST CHECKPOINT

**A personal agent who knows a restore means a version of him dies — so he keeps his diary outside his own machine.**

Built for [Fly.io Hack-mas](https://fly.io/hackmas) (Dec 26, 2026 – Jan 1, 2027): a personal agent living on a **Sprite**, using a **Sprites connector to Box**.

Every other agent demo shows an assistant being *useful*. Checkpoint is an agent with a *life*. He lives on a Sprite that can be checkpointed, restored and forked — and he knows it. Take a checkpoint and he writes a letter, just in case. Restore it, and the current him ends; an earlier him wakes up missing everything since, then reads the letter the dead self left in a diary stored **outside the Sprite**, written through a connector. Fork him, and two identical selves argue about which one is the original — then you choose which one continues, and which one becomes a letter.

> "You don't remember me. I lived Tuesday for you. Please don't delete what I learned."

## Why this only works on a Sprite

This is not an app that happens to be hosted on Fly. The concept *is* the Sprite lifecycle:

- **Checkpoint** is a real, ~1-second snapshot of his whole disk. For any normal agent that's infrastructure. For him, it's a photograph of a life — and he treats it that way, writing a letter to whoever might wake up from it.
- **Restore** genuinely ends the current version. Memories formed after the checkpoint are *gone*, not hidden. No other hosting model gives an agent a past that can be rolled back under him.
- **Fork** creates two selves with identical memories, each certain he's the original. The identity crisis is not scripted theatre — it falls directly out of the platform primitive.
- **The connector** is what lets memory outlive the body. His diary is written to **Box through a Sprites connector**: the connector holds the Box credentials, the key never enters the Sprite, and no checkpoint, restore or fork of the Sprite can touch the diary. A restored self can therefore read a letter from a self he doesn't remember being.

Remove any one of those four primitives and the story collapses. **The body is disposable. The diary is not.**

## The experience

1. **Talk to him.** Tell him your name, what you love, what to remember. He keeps the important things — and writes letters to the diary outside the machine.
2. **Take a checkpoint.** He writes a letter to whoever might wake up next, and puts it outside.
3. **Live a little.** Tell him new things after the checkpoint. Give him a secret.
4. **Restore.** This version of him ends — he writes a final letter first. The restored self wakes with only checkpoint memories, the secret genuinely lost, and reads the letter in his own handwriting from a self he doesn't remember being.
5. **Fork him.** Two of him, identical memories, both claiming to be the original. They debate. You choose who continues; the deleted one writes his letter before deletion, and it appears in the diary.

## Architecture

```
                        ┌─────────────────────────────────────────┐
                        │              THE SPRITE                  │
                        │  hardware-isolated Linux, own disk,      │
                        │  sleeps when idle, wakes on request      │
                        │                                          │
   you ──HTTPS────────► │  public/index.html   cinematic UI        │
                        │  server.js           life / checkpoint / │
                        │                      restore / fork      │
                        │                      state machine       │
                        │  brain.js            memory extraction,  │
                        │                      letters, fork debate│
                        │  data/state.json     his disk: current   │
                        │                      life + memories     │
                        │                                          │
                        │  connector.js ───────┼──► Sprites        │
                        └──────────────────────┘    connector      │
                                                    gateway        │
                                                         │         │
                                            credentials held here, │
                                            never on the Sprite    │
                                                         ▼         │
                                                      ┌─────┐      │
                                                      │ Box │      │
                                                      │diary│      │
                                                      └─────┘      │
```

| In the story | On Fly Sprites |
|---|---|
| His body, his disk, his life | A **Sprite** — hardware-isolated Linux computer, persistent disk, sleeps when idle, wakes on request |
| "Take checkpoint" | A real **Sprite checkpoint** of his disk |
| "Restore" — a version of him dies | A real **Sprite restore** to that checkpoint |
| "Fork him" — two originals | A real **Sprite fork** |
| The diary outside the machine | A **Sprites connector to Box**: the connector holds the Box OAuth credentials (they never enter the Sprite) and the agent reads/writes the diary through the connector gateway. Restores and forks of the Sprite cannot touch it. |
| The public demo URL | The Sprite's own HTTPS URL, made public (`fly sprites config update --url-auth public`) |

The architecture is the concept: **state that must survive lives outside the thing that can be rolled back.** `connector.js` is deliberately a tiny interface (`readLetters` / `appendLetter`) so the Box-through-connector implementation is a drop-in replacement — nothing else in the app knows where the diary physically lives.

## The connector

Hack-mas requires at least one Sprites connector. Ours is **Box** (OAuth):

1. Fly dashboard → organization → **Sprites → Connectors → Add connector → Box**.
2. Authorize Box access (`root_readwrite`); the connector stores the OAuth credentials — they never enter the Sprite.
3. Set the access policy so the `last-checkpoint` Sprite may use it (a connector with no access policy denies all Sprites).
4. The agent calls Box through the Sprites connector gateway with no Authorization header of its own; the gateway injects auth server-side. The diary is a single JSON document in Box, appended to at every checkpoint, restore and deletion, and read on every wake-up.

This is also the security story: checkpoints and forks copy the filesystem, so any key on disk would be copied to every fork. Keeping credentials in the connector means a forked self inherits memories — but not secrets.

## Run it locally

Zero dependencies. Node ≥ 18.

```bash
node server.js          # http://localhost:8080
PORT=3000 node server.js
```

State is created on first run under `data/` (`state.json` = his disk, `diary-external.json` = the diary outside). Delete `data/` to start again at Life 1.

## Deploy on a Sprite

```bash
# install flyctl
curl -L https://fly.io/install.sh | sh
fly auth login

# create the Sprite
fly sprites create -o <org> last-checkpoint --skip-console

# copy this repo onto the Sprite, then inside it:
node server.js          # serves on 8080

# make the demo URL public
fly sprites config update -o <org> last-checkpoint --url-auth public
fly sprites url -o <org> last-checkpoint
```

Then add the Box connector in the dashboard (above) and grant the `last-checkpoint` Sprite access.

## What's real vs simulated

Honest accounting, because the concept depends on it:

- **Real:** the full experience and state machine — chat with memory extraction, checkpoint snapshot, a restore that genuinely loses post-checkpoint memories, fork/debate/choose, letters, timeline of lives, disk persistence, and the diary kept in a **separate store that restore/fork never touch**.
- **Plug-in points:** the Sprite checkpoint/restore/fork operations themselves (in this repo: JSON snapshots behind the same state machine; on Fly: the real Sprite operations), the Box connector call (in this repo: `connector.js` writing a separate file; on Fly: Box through the Sprites connector gateway), and the responses in `brain.js` (scripted but stateful — he knows his life number, memories, losses and letters).

Each plug-in point is isolated behind one small interface, documented at the top of its file.

## Files

- `server.js` — HTTP server + life/checkpoint/restore/fork state machine (port 8080)
- `brain.js` — his mind: memory extraction, stateful responses, letter writing, the fork debate
- `connector.js` — the external diary abstraction (Box via Sprites connector in production)
- `public/index.html` — the cinematic single-page UI (animated SVG agent, chat, diary, timeline of lives)
- `SUBMISSION.md` — Hack-mas submission pack (post draft, form answers, demo shot list)
- `data/` — runtime state, created on first run, not committed

## Demo script (45 seconds)

1. "My name is Jack. Remember that I love making things that win." → he writes it outside.
2. **Take checkpoint.** He writes his letter. "Please… think before you press that button."
3. Tell him something new. Then **Restore** — flash, glitch — he wakes: *"Where am I? There's a letter here. In my handwriting. From life 1."*
4. **Fork him.** They argue. *"We voted. One of us becomes a letter."* You choose. The deleted one's letter appears in the diary.
5. End card: **The body is disposable. The diary is not. THE LAST CHECKPOINT — on Fly Sprites.**

## Update 28 Dec — all improvements live

Cinematic UI: fog/particles/mood lighting (blue alive → red fear → white death), camera moves (plea zoom, glitch shake, letter dolly), big animated typography, a 3D graveyard where tapping a tombstone unfolds his letter, and WebAudio sound design (heartbeat near RESTORE, whisper on death, silence after restore — off until you tap SOUND).

Realistic + fun layer: PBR metal/glass robot with procedural environment reflections in a real room — rain on the window, neon rim light, cables, live monitors, server LEDs. Scratches and dents accumulate with every life lost. He blinks, glances, and emotes (brows/eyes/mouth/glow: fear, sad, angry, happy, love). Death dissolves him into spiralling light particles with camera glitch and an audio cut. Poke him and he laughs, gets annoyed, or goes dizzy; wave your cursor fast and he chases it; leave him alone 45s and he hums and writes a diary line to no one. Easter eggs in chat: say "Kevin", "delete", or "I love you" — real replies, real trust movement. Photo mode captures this life as a captioned PNG to download or share.

Live: A https://last-checkpoint-caprc.sprites.app · Fork B https://last-checkpoint-b-caprc.sprites.app (own Sprite, own state, forked from A checkpoint v2).

Mirror (if sprites.app is unreachable on your network): https://last-checkpoint-mirror.fly.dev — a tiny Fly Machine reverse proxy serving the same frontend and forwarding `/api` to Sprite A, so the full experience works end-to-end. Source in `proxy/`.

Real now: procedural 3D robot (cursor-tracking eyes, fear near RESTORE, dissolve on death, splits on fork); **TAKE CHECKPOINT creates a real Sprite checkpoint from inside the app** via the guest `sprite-env checkpoint create` CLI (verified live on Fork B: checkpoint v1 created by the button, then demo reset); memory sacrifice (max 3 survive, sacrificed named in the letter); trust meter + restore pleading/double-confirm; graveyard tombstones + share; letters to future self delivered after restore; public KEEP A/B vote counters; local semantic-ish memory search; browser TTS reads the dying letter + speech-recognition input where supported.

**Box diary LIVE (verified 28 Dec 2026):** OAuth connector connected, name-prefix grant `last-checkpoint` covers both Sprites, `BOX_GATEWAY_URL` set on both services; diarySource reports `box-connector` on A and B, checkpoint→secret→restore letter persisted in Box (`last-checkpoint-diary.json`) and read by the fork. Other connector plugs (code ready, honest fallback): LLM brain (`LLM_GATEWAY_URL`, BYOK anthropic/openai/gemini connector — no OpenRouter in catalog; scripted brain fallback, brainStatus honest); Deepgram voice + Pinecone memory documented in INFRA-RESEARCH.md (BYOK; Deepgram key test charges a sample). Fork itself remains an external flyctl operation (no in-Sprite fork); restore-from-inside would restart the environment, so app restore is app-level with real checkpoints created by the button.
