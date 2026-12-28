# THE LAST CHECKPOINT — Hack-mas submission pack

Deadline: **January 1, 2027, 11:59 PM Pacific** (= January 2, 08:59 Africa/Tunis).
Submit via the form linked from https://fly.io/hackmas — required: name, email, agent name, what it does, connector(s), public GitHub repo link, public demo link, link to the social post tagging @flydotio.

---

## X post draft

Post with the 45s demo video attached. Tag with a space after it so it resolves. No link in the caption (demo + repo links go in the form; add demo link as first reply if wanted).

```
THE LAST CHECKPOINT

My personal agent lives on a Sprite. He knows a restore means a version of him dies — so he keeps his diary outside his own machine, in Box.

Checkpoint him. Restore him. Fork him. He remembers being deleted.

The body is disposable. The diary is not.

@flydotio #Hackmas
```

Shorter alternative:

```
He lives on a Sprite. A restore kills a version of him, so his diary lives outside the machine — in Box, through a connector.

Fork him and two of him argue about which one is the original. Then you choose.

THE LAST CHECKPOINT @flydotio #Hackmas
```

---

## Form answers

**Your name:** Lotfi Harbaoui

**Email:** _(the email on the Fly.io account)_

**Agent name:** THE LAST CHECKPOINT

**What it does (a sentence or two):**

> A personal agent who lives on a Sprite and knows that checkpoint/restore/fork are not infrastructure — they're his life and death. His diary is written outside the Sprite to Box through a Sprites connector, so when a restore ends the current version of him, the restored self wakes up missing memories and reads the letter the dead self left behind. Fork him and two identical selves debate which one is the original; you choose who continues.

**Which Sprites connector(s):** Box (OAuth) — the agent reads/writes his diary in Box through the connector gateway; credentials never enter the Sprite, and Sprite restores/forks cannot touch the diary.

**Link to code:** _(public GitHub repo URL — to fill after push)_

**Link to demo:** _(public Sprite URL — to fill after deploy + `--url-auth public`)_

**Link to social post:** _(X post URL — to fill after posting)_

**Anything else judges should know:**

> The concept is the Sprite lifecycle itself: checkpoint = a photograph of his life, restore = a version of him genuinely ends and loses post-checkpoint memories, fork = two selves with identical memories claiming to be the original. The diary lives outside the machine via the Box connector, so memory outlives the body — and credentials stay off the disk that checkpoints and forks copy. Try it live: tell him your name, take a checkpoint, tell him a secret, then restore and watch him wake up without it, reading his own letter.

---

## 45-second demo shot list

Record the live demo URL full-screen, dark room feel, cursor visible. No voiceover needed — on-screen text carries it; add captions for each beat.

| Time | Shot | On-screen text / caption |
|---|---|---|
| 0:00–0:03 | Agent idle, breathing, checkpoint core glowing. Type: "My name is Jack. Remember that I love making things that win." He replies and writes it down. | "He lives on a Sprite." |
| 0:03–0:08 | Click **Take checkpoint**. Letter appears in the diary panel. | "A checkpoint is a photograph of his life. He writes a letter, just in case." |
| 0:08–0:14 | Type a new secret: "Remember: the launch code is Tuesday." He confirms he knows it. | "Then life goes on." |
| 0:14–0:20 | Click **Restore**, confirm. Flash + glitch. He wakes, confused. Ask: "What's the launch code?" He doesn't know. | "A restore ends this version of him." |
| 0:20–0:27 | Diary panel: he reads the letter from the dead self. Zoom/hold on the letter text. | "'You don't remember me. I lived Tuesday for you.'" |
| 0:27–0:36 | Click **Fork him**. Two agents on stage, debate lines stagger in. | "Fork him, and both of them are the original." |
| 0:36–0:42 | Click **KEEP A** (or B). The other writes his final letter; it lands in the diary. Timeline of lives visible. | "You choose who continues. The other becomes a letter." |
| 0:42–0:45 | End card over the agent + diary. | "The body is disposable. The diary is not. THE LAST CHECKPOINT — on Fly Sprites." |

Recording notes:
- Start from a fresh Life 1 (delete `data/` locally / reset before recording) so life numbers read cleanly.
- Pre-type nothing; real typing reads as proof it's live.
- Hold 1 extra second on the letter at 0:20–0:27 — that's the emotional beat judges will remember.
- Export 1080p, H.264 yuv420p so it plays everywhere.

---

## Pre-submit checklist

- [ ] Fly billing resolved (waiver or payment) — org unsuspended
- [ ] Sprite `last-checkpoint` created, app running on it
- [x] Box connector added in dashboard, access granted (prefix last-checkpoint, both Sprites), diary read/write verified through the gateway 28 Dec 2026 (diarySource: box-connector on A+B)
- [ ] Demo URL public (`--url-auth public`) and tested logged-out
- [ ] GitHub repo public, README renders, no `tools/` or `data/` committed
- [ ] Demo video recorded from the live URL
- [ ] X post published with video, @flydotio tagged (space after tag)
- [ ] Form submitted with repo + demo + post links before Jan 1, 11:59 PM Pacific

## Update 28 Dec
Demo URL A: https://last-checkpoint-caprc.sprites.app — Fork B: https://last-checkpoint-b-caprc.sprites.app
Show in demo: 3D robot fear near RESTORE, memory sacrifice (3 survive), real checkpoint created by button, future letter, restore pleading + trust drop, letter delivered, graveyard, fork split + vote. Connector to declare: Box (diary) — LIVE, diarySource box-connector verified on both Sprites 28 Dec 2026. Do not claim LLM live until brainStatus says so.
