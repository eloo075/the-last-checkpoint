# THE LAST CHECKPOINT — Infra research

Researched 2026-12-28 ~13:29–13:32 UTC (14:29–14:32 Africa/Tunis), read-only.
No connector created, no payment/card touched, no checkpoint created/restored,
no config changed, nothing posted. Only file written: this report.
`flyctl` = `~/workspace/fly-hackmas-last-checkpoint/tools/bin/flyctl` (v0.5.42),
org `monique-salvator`, sprites `last-checkpoint` (A) + `last-checkpoint-b` (B, fork).

## TL;DR verdicts

1. **No connector is connected yet** — catalog: **136 available, 0 connections,
   0 restricted** for A; `info` shows `connectors: []` for both A and B.
   The Hack-mas "at least one Sprites connector" requirement is **not yet met**.
2. **No OpenRouter connector.** `connectors find openrouter` → `match: "none"`,
   next step is **Custom API** (`type=custom_api`, bring base URL + credential
   header). LLM options that do exist: `anthropic` (BYOK API key), `claude`
   (OAuth linked billing — needs a Claude **organization** with prepaid/invoiced
   billing; a Claude subscription alone **cannot** link), `openai` (BYOK),
   `gemini` (BYOK, AI Studio key), plus ~37 more ai-inference providers (below).
   `deepgram`, `pinecone` = BYOK API key. `box` = OAuth (`root_readwrite`).
3. **In-app REAL checkpoint: YES, feasible honestly.** Inside the sprite there is
   a first-class guest CLI, `sprite-env checkpoint create/list/get/restore/delete`,
   callable by the app process (same `sprite` user) with **no token in env**.
   `list`/`get` were proven live from inside; `create`/`restore` were **not**
   executed (read-only research), so the write path is documented-but-untested.
   Restore from inside will restart the environment and kill the app process
   mid-request — design for a dropped response. There is **no in-sprite fork**
   command; fork stays an external `flyctl` operation (already done for B).
4. **B needs almost no deploy work.** The fork already copied A's filesystem
   **and** its `http` service definition. B is `cold`, URL auth `sprite`
   (admins only), service exposure `authenticated`, no checkpoints, no
   connectors. To make B a public twin: **one config command + wake it**
   (below). No file push / chown / service register needed unless code changed
   after the fork point (A checkpoint `v2`, 2026-12-28T13:28:54Z).

---

## 1. Connectors catalog

Commands used:

```bash
F=~/workspace/fly-hackmas-last-checkpoint/tools/bin/flyctl
$F sprites connectors --help
$F sprites connectors list --help
$F sprites connectors find --help
$F sprites connectors list -o monique-salvator -s last-checkpoint --json
$F sprites connectors find -o monique-salvator -s last-checkpoint --json <query>
# queries run: openrouter anthropic openai deepgram pinecone box gemini
```

How it works (from `--help`): connectors call third-party APIs with credentials
the **organization** holds; the sprite never sees them. The gateway answers for
the calling sprite, so `list`/`find` run `sprite-env` inside the target sprite.
`list --json` = `GET <gateway>/v1/gateway/list` unchanged. Three buckets:
`connections` (usable now, each with `gateway_base_url`), `restricted`
(access policy denies; `manage_url`, `access_reason`), `available`
(set up from dashboard; `setup_url`). A connected HTTP connector is called at
its `gateway_base_url` **without an Authorization header** — the gateway
attaches the credential. Per-provider request examples:
`GET http://sprite.internal/v1/gateway/list?provider=<provider>` (from inside;
returns the full list plus a `provider` object with `examples`, `presentation`,
notices — verified for anthropic/claude/openai/gemini/deepgram/pinecone/box/custom_api).

Current state for A: `available: 136` (125 `api_key`, 11 `oauth`),
`connections: 0`, `restricted: 0`.

### Dashboard URL pattern (how Jack adds any of them)

```
https://fly.io/dashboard/monique-salvator/sprites/connectors/new?type=<provider>&sprite=last-checkpoint
```

i.e. Fly dashboard → org `monique-salvator` → Sprites → Connectors → Add
connector → pick type. The `&sprite=last-checkpoint` part is what the catalog
generates for A; for B use `&sprite=last-checkpoint-b`, or add B to the access
policy afterwards. **Critical step the catalog repeats for OAuth types:**
"No Sprites can use a new connection until you grant access" — after creating
the connection, set its access policy to allow `last-checkpoint` (and
`last-checkpoint-b` if the fork must read/write the same diary). A connection
with no grant shows up under `restricted`, not `connections`.

Verify after Jack says setup is done (do not ask him to paste any key into chat
or into the sprite):

```bash
$F sprites connectors find -o monique-salvator -s last-checkpoint --json box
$F sprites connectors list -o monique-salvator -s last-checkpoint --json
# want: match "connected", connector.gateway_base_url present
```

### The providers that matter here

| provider (type=) | Display name | Auth | Upstream | Jack's step |
|---|---|---|---|---|
| `box` | Box | **OAuth**, scope `root_readwrite` | `api.box.com` | Open setup URL → "Continue with Box" → approve file access → grant sprite access. Diary via gateway: `/2.0` for Box API, `/upload` for direct uploads on the connection URL; no Box token in sprite. Limits: upload ≤50 MiB (no chunked), download ≤64 MiB/response (Range for larger), delete/sharing/admin **not** forwarded. Refresh tokens expire after 60 days idle / single-use → reconnect with same Box account, grants preserved. Not folder-scoped: allowed sprites can read/upload wherever the Box account can. |
| `anthropic` | Anthropic | **API key · BYOK** | `api.anthropic.com` | Create API key in Anthropic Console (billed to that Anthropic account) → paste into the Fly dashboard setup page only → grant sprite access. Only Messages API (+token counting, batches) and `/v1/models` forwarded. Call: `POST <gateway_base_url>/v1/messages` with header `anthropic-version: 2023-06-01`, body e.g. `{"model":"claude-opus-4-8","max_tokens":1024,"messages":[...]}`. |
| `claude` | Claude (linked billing) | **OAuth** org link, scopes `billing:attribution, offline_access` | `api.anthropic.com` | Link a Claude **organization**: an Admin/Billing member approves on Claude's page, can set monthly spend cap for Fly.io. Org must pay Anthropic directly (prepaid credits or invoiced); marketplace-billed orgs refused; **subscription-only org cannot link** (so a personal Claude Pro sub does not qualify). Usage: `ANTHROPIC_BASE_URL=<gateway url>`, `ANTHROPIC_API_KEY=sprites` (placeholder; gateway swaps in real credential). Fly.io retention/rate limits/tier apply; org ZDR/BAA/CMEK/IP-allowlist do not. |
| `openai` | OpenAI | **API key · BYOK** | `api.openai.com` | Create **project** API key at platform.openai.com → paste in dashboard → grant access. Only `/v1/responses`, `/v1/chat/completions`, `/v1/embeddings`, `/v1/models` forwarded. `OPENAI_BASE_URL=<connector url>`, `OPENAI_API_KEY=<placeholder>`. |
| `gemini` | Google Gemini | **API key · BYOK** | `generativelanguage.googleapis.com` | Create key in Google AI Studio (aistudio.google.com) → paste in dashboard → grant access. Generation/streaming/token-counting/model-list forwarded; no Antigravity-subscription or Vertex access; bodies ≤32 MB, Files API not forwarded. Example: `POST /v1beta/models/gemini-3.1-pro-preview:generateContent`. `GOOGLE_GEMINI_BASE_URL=<connector url>`, `GEMINI_API_KEY=sprites` placeholder. |
| `deepgram` | Deepgram | **API key · BYOK**, media | `api.deepgram.com` | Create project key at console.deepgram.com → paste in dashboard → grant access. **Saving/replacing a key and each connection test run a ~18s sample transcription charged to the Deepgram account.** Supported: `POST /v1/listen` (prerecorded, e.g. `?model=nova-3`), `POST /v1/speak`, `POST /v2/speak` (HTTP TTS, buffered). **No WebSocket realtime / Voice Agent.** Bodies ≤32 MB, upstream timeout 120s. |
| `pinecone` | Pinecone | **API key · BYOK**, ai/search | `api.pinecone.io` | Create key that can list/describe indexes + do needed vector/document/inference ops (app.pinecone.io) → paste in dashboard → grant access. Paths like `GET /indexes`, `/indexes/<name>/query`, `/indexes/<name>/vectors/upsert`; gateway resolves the index host. Header `X-Pinecone-Api-Version: 2026-10` for schema/document ops (default 2025-10). Indexes can be created via connector, deleted only in Pinecone console; delete/reconfigure refused. Connection check only lists indexes. |
| `custom_api` | Custom API | API key (generic) | — (Jack supplies) | This is the **OpenRouter route**: setup URL `...new?type=custom_api&sprite=last-checkpoint`; Jack gives the API base URL (e.g. OpenRouter's) + which header the credential belongs in, and enters the key **in the dashboard only** — catalog's exact instruction: "Never ask them to paste the credential into this sprite." |
| `custom_mcp` | Custom MCP | OAuth | — | Connect any remote MCP server. |

`find` results verbatim (match / next step): `openrouter` → `none` → Custom API
URL above. `anthropic`, `openai`, `deepgram`, `pinecone`, `box`, `gemini` →
`available` → their `type=<provider>` setup URLs above, "The credential stays
off this sprite. Once the user says setup is done, run `sprite-env connectors
find` again with the same query."

### Full LLM / ai-inference list (41, all BYOK api_key except `claude`)

`claude` (oauth, linked billing), `anthropic`, `openai`, `gemini`, `meta`
(Muse Spark via Meta Model API, `api.meta.ai`), `bedrock` (Amazon Bedrock,
long-term API key, `bedrock-runtime.us-west-2.amazonaws.com`), `mistral`,
`cohere`, `cerebras`, `together_ai`, `fireworks`, `deepinfra`, `huggingface`
(`router.huggingface.co`), `ollama` (Ollama Cloud), `digitalocean`
(DigitalOcean Inference, model routing), `parasail`, `baseten` (ai-models),
`featherless`, `friendliai`, `novita_ai`, `nscale`, `siliconflow`, `venice`,
`replicate`, `perplexity`, `moonshot_ai` (Kimi), `minimax`, `zai` (GLM),
`stepfun`, `writer`, `sakana`, `subq`, `zerogpu` (Herogpu), `typesafe`,
`opencode_console`, `ampcode`, `jina_ai`, `liquid_ai`, `meshy`, `heygen`,
`recraft`. **Absent: OpenRouter, Groq, xAI** (not in the 136; use `custom_api`).

All 11 OAuth providers: `slack`, `slack_bot`, `github`, `gitlab`, `discourse`,
`link`, `descript`, `box`, `claude`, `custom_mcp`, `tavily_mcp`.
Everything else (125) is `api_key` BYOK entered in the dashboard.

Other catalog entries possibly useful later: `elevenlabs` (api_key, media),
`assemblyai`, `revai`, `fish_audio`, `speechify` (speech), `tavily`/`exa`/
`firecrawl`/`kagi` (search), `neon`/`supabase`/`upstash`/`tigris`/
`s3_object_store` (storage), `agentmail`/`resend` (email), `usable`
(memory/knowledge MCP), `mnemom` (agent trust/checkpoints), `fly`
(connect S2 sprites to the org's Fly private network, api_key).

---

## 2. Inside sprite A: env, gateway, metadata, self-checkpoint

Commands used:

```bash
$F sprites exec -o monique-salvator -s last-checkpoint -- env
$F sprites exec -o monique-salvator -s last-checkpoint -- sh -c 'id; ls -la /.sprite/; sprite-env --help; cat /etc/hosts; cat /etc/resolv.conf; ip route'
$F sprites exec -o monique-salvator -s last-checkpoint -- sh -c 'sprite-env info; sprite-env checkpoint help; sprite-env checkpoint list; sprite-env connectors help; sprite-env policy privileges get; sprite-env policy network get'
# + curl probes to http://sprite.internal/... and 169.254.169.254 (read-only GETs)
```

### Env (names only where sensitive — in fact there is nothing sensitive)

`env` inside A = 15 vars, **no token/key/secret of any kind, no gateway URL**:

```
BROWSER=/usr/local/bin/sprite-browser   COLORTERM=truecolor
DEBIAN_FRONTEND=noninteractive          FLY_COMPUTE_ID=last-checkpoint
FLY_ORG_ID=2113058                      HOME=/home/sprite
LANG=C.UTF-8  LC_ALL=C.UTF-8            PATH=/.sprite/bin:/home/sprite/.local/bin:... (mise shims)
RUSTUP_HOME=/usr/local/rustup           S2_HTTP_SOCKET=/.sprite/api.sock
SPRITE_ENV_SOCKET=/.sprite/api.sock     SPRITE_NAME=last-checkpoint
SPRITE_STORAGE_DRIVER=flyfs             TERM=xterm-256color
```

The running node service process (pid 283, `node server.js`, cwd
`/home/sprite/app`) has the same names minus build-tool vars. App runs as
`uid=1001(sprite)`; `/home/sprite/app` and `data/` owned `sprite:sprite`.

### Internal endpoints (identity = the sprite itself, no auth header)

- DNS: `sprite.internal` → `198.18.0.1`; nameserver `127.0.0.1`;
  `http--last-checkpoint--default.sprite.internal` → `198.18.0.2`.
  Default route via `172.16.63.177`, sprite `172.16.63.178/30`.
- `GET http://sprite.internal/v1/gateway/list` → 200, 100,090 bytes (the
  catalog above). `?provider=<p>` adds the `provider` examples object.
  Feedback endpoint advertised in the payload: `POST http://sprite.internal/v1/gateway/feedback`.
- `GET http://sprite.internal/checkpoints` → 200, A's checkpoint list
  (full `cp:...:v2` / `cp:...:v1` ids, `local_id`, `volume_id`).
  Same answer via unix socket: `curl --unix-socket /.sprite/api.sock http://sprite.internal/checkpoints`.
  `/.sprite/api.sock` is `srw-rw-rw-` root-owned; `SPRITE_ENV_SOCKET`/`S2_HTTP_SOCKET` point at it.
- `GET http://sprite.internal/` , `/v1/sprites`, `/v1/checkpoints`,
  `/v1/gateway` → 404 `{"error":{"code":"not_found",...}}`.
- **No cloud metadata endpoint**: `http://169.254.169.254/latest/meta-data/`
  → connection refused immediately.
- External Sprites API is `https://api.sprites.dev` (`flyctl sprites api`
  prints the URL it calls; it injects Jack's Fly login token — that token is
  **not** inside the sprite). Verified read-only:
  `GET /v1/sprites`, `GET /v1/sprites/last-checkpoint/checkpoints`
  (`flyctl sprites api -o monique-salvator -s last-checkpoint /checkpoints`).
  The app cannot call that API itself without a token being put on disk —
  which would be copied into every checkpoint/fork. Don't.

### The in-sprite CLI: `sprite-env` (guest CLI v0.1.0, `/.sprite/bin/sprite-env`)

Relevant surface from `sprite-env --help` / subcommand helps, all runnable as
the `sprite` user (proven for read paths):

```
sprite-env info                     # JSON: name, ref, cluster, services, current_checkpoint_id, version 2.0.24
sprite-env discover                 # JSON: connectors {available:136, connected:[], restricted:[]}, services, grants
sprite-env checkpoint [create] [checkpoint_id]
sprite-env checkpoint create --comment 'message'
sprite-env checkpoint list          # proven: returns v2 + v1 (life-1-deployed)
sprite-env checkpoint get <id>      # proven for v1
sprite-env checkpoint restore <id>
sprite-env checkpoint delete <id>
sprite-env connectors list|find <q>|get <connector_id>
sprite-env services list|get|create|delete|start|stop|restart|signal|logs
sprite-env policy network get       # proven: {"rules":[]}
sprite-env policy privileges get    # proven: {}
sprite-env sprite create|start|stop|exec|checkpoint|restore|destroy   # sibling-sprite ops (see caveat)
sprite-env stop|suspend|keep-awake --for <dur>|token attenuate ...
```

### Honest feasibility: app checkpointing itself

**Yes for checkpoint, yes-with-a-catch for restore, no for fork.**

- **Checkpoint create**: `execFile('sprite-env', ['checkpoint','create','--comment','life-N'])`
  from `server.js`. No credential needed; identity is the sprite. Flush
  `data/state.json` (and write the Box letter) **before** calling it, or the
  snapshot catches a half-written life. Parse stdout / re-run
  `sprite-env checkpoint list` to learn the new `vN` id (exact stdout format
  of `create` untested — research was read-only; test once deliberately).
- **Restore**: `sprite-env checkpoint restore <id>` exists, but restoring
  "replaces the writable filesystem overlay and restarts the environment,
  which ends active sessions" (flyctl help). The node process will die
  mid-request; the HTTP response likely never arrives. Correct UX: write the
  farewell letter to Box first, respond/flush, then fire restore and let the
  UI poll the public URL until the restored self answers. The restored sprite
  boots the checkpoint's filesystem — including the code and `data/state.json`
  as of the checkpoint — so post-checkpoint memories are genuinely gone and
  only the external diary (Box) carries the letter. That is the concept,
  for real.
- **Fork**: no `sprite-env fork`. `sprite-env sprite create <params_json>`
  exists (create/start/exec/checkpoint/restore/destroy siblings), but
  `policy privileges get` = `{}` and sibling creation from inside was not
  tested; do not build the demo on it. Fork = external
  `flyctl sprites fork -o monique-salvator -s last-checkpoint --name <name>`
  (checkpoints first unless `--checkpoint vN` given), which is exactly how B
  was made. In-app "fork" can honestly be: real B sprite (pre-forked) +
  in-app debate, or Jack runs one fork command live.
- **Abuse guard required**: A's URL is public and unauthenticated. If the
  public buttons trigger real checkpoint/restore, anyone can spam checkpoints
  or restore the agent away. Rate-limit, cap checkpoint count, require a
  confirm token/Jack-only mode for the real ops, or keep real ops behind a
  demo-mode flag. Checkpoint spam also grows storage (disk cap 100 GB).
- `POST http://sprite.internal/checkpoints` was **not** tested (would create
  state); use the CLI, which is the documented in-sprite surface.

---

## 3. Fork B vs A, and what deploy B still needs

Commands: `sprites list/info/config/services list/services status/url/checkpoint list`
for both, `-o monique-salvator --json` where available. B was **not** exec'd
into (that would wake it); filesystem/service inheritance is from fork
semantics + control-plane manifest.

| | A `last-checkpoint` | B `last-checkpoint-b` |
|---|---|---|
| ID | `8e8cfab3-42dd-4a38-be8a-9e233bb0d0bc` | `9fe58594-4c63-40dc-a063-8347a30ed1b3` |
| Created | 2026-12-28T13:19:16Z | 2026-12-28T13:28:56Z, `fork_origin: {checkpoint_id: "v2", source: default/last-checkpoint}`, `fork_depth: 1` |
| Status | `running` (last_running 13:25:15Z) | `cold` / discovery `stopped`, service runtime `vm_not_running` |
| Sprite URL | https://last-checkpoint-caprc.sprites.app | https://last-checkpoint-b-caprc.sprites.app |
| URL auth | `public` | `sprite`, private_access `admins` (only signed-in org admins) |
| http service | 8080/http, exposure `public`, desired `running`, restart `always`, argv `[/usr/local/share/mise/shims/node, server.js]`, cwd `/home/sprite/app`, runtime running+ready (restart_count 1, last_exit_status 1) | **same definition inherited**, exposure `authenticated`, grants `[]`, desired `running` but not running (VM cold) |
| Service public URL | https://http--last-checkpoint--default--monique-salvator.sprites.app | https://http--last-checkpoint-b--default--monique-salvator.sprites.app |
| Internal URL | `http://http--last-checkpoint--default.sprite.internal` | `http://http--last-checkpoint-b--default.sprite.internal` |
| Connectors | `[]` | `[]` |
| Checkpoints | v2, v1 (below) | none |
| Resources/config | 8 CPU / 8 GB RAM / 100 GB disk caps, image `ghcr.io/superfly/s2-default@sha256:9548be14…`, ephemeral_disk false, labels [] | identical |

Fork semantics (help): "Create a new sprite with its own copy of a checkpoint's
filesystem and services, and the source sprite's current config, labels and
network policy." Note the one thing **not** carried over in practice: A's
public URL grant — B came up private (`url_auth: sprite`, exposure
`authenticated`, no `url-public-*` grant). Treat public exposure as per-sprite,
never inherited.

So B's disk = A's disk at checkpoint `v2` (2026-12-28T13:28:54Z), including
`/home/sprite/app` (server.js/brain.js/connector.js/public/package.json) and
`data/state.json` as of that moment. The two selves are identical at v2 and
diverge from there — exactly the story.

### Deploy steps still needed for B (current code): just make it public + wake

```bash
F=~/workspace/fly-hackmas-last-checkpoint/tools/bin/flyctl
$F sprites config update -o monique-salvator last-checkpoint-b --url-auth public
$F sprites start -o monique-salvator -s last-checkpoint-b     # or just hit the URL / exec; it auto-starts
$F sprites url -o monique-salvator -s last-checkpoint-b       # expect Auth: public
$F sprites services status -o monique-salvator -s last-checkpoint-b http --json
```

**Not needed** for the current fork: file push, `chown sprite:sprite`,
`services register` — filesystem and service manifest were copied by the fork.

Only if code changes after v2 and B must match A, redeploy to B the same way
as A (push → chown → register/restart → public):

```bash
cd ~/workspace/fly-hackmas-last-checkpoint
$F sprites file push -o monique-salvator -s last-checkpoint-b -r server.js brain.js connector.js package.json public /home/sprite/app/
$F sprites exec -o monique-salvator -s last-checkpoint-b -- sh -c 'chown -R sprite:sprite /home/sprite/app'
$F sprites services register -o monique-salvator -s last-checkpoint-b http --port 8080 \
  --cwd /home/sprite/app --description "THE LAST CHECKPOINT personal agent" \
  -- /usr/local/share/mise/shims/node server.js
$F sprites config update -o monique-salvator last-checkpoint-b --url-auth public
```

(Careful: pushing code to B overwrites B's `data/` only if `data/` is pushed —
don't push `data/` if B's diverged memories must survive. Also a fresh push
makes B no longer a true fork of A; for the demo, fork again instead.)

Cross-sprite calls: sprites get **no access to one another by default**. A
cannot call B's `internal_url` until a grant exists, e.g.
`$F sprites grants create a-to-b -o monique-salvator --source last-checkpoint --target last-checkpoint-b/http`
(and the reverse for B→A). Or, once B is public, A can call B's public URL
like any client. No grant was created in this research.

Connector access for B: when Jack adds Box/LLM connectors, grant **both**
sprites in the access policy, or B's diary/brain will be `restricted` while
A's works — a fork that can't read the diary breaks the story.

---

## 4. Checkpoints, both sprites

```bash
$F sprites checkpoint list -o monique-salvator -s last-checkpoint [--json] [--include-auto]
$F sprites checkpoint list -o monique-salvator -s last-checkpoint-b [--json] [--include-auto]
```

A (`last-checkpoint`), newest first, no auto checkpoints hidden:

| ID | Created (UTC) | Comment |
|---|---|---|
| `v2` | 2026-12-28T13:28:54.577Z | — (this is B's fork origin; A's `current_checkpoint_id` = `cp:…:v2`) |
| `v1` | 2026-12-28T13:22:42.418Z | `life-1-deployed` |

B (`last-checkpoint-b`): **no checkpoints** (`[]`, also with `--include-auto`).

External API equivalents (Jack's login, not available inside the sprite):
`GET https://api.sprites.dev/v1/sprites/last-checkpoint/checkpoints` →
`[{"id":"v2",...,"is_auto":false},{"id":"v1","comment":"life-1-deployed",...}]`;
B → `[]`.

---

## Jack's next steps (in order)

1. **Add the Box connector** (the Hack-mas requirement + the diary):
   https://fly.io/dashboard/monique-salvator/sprites/connectors/new?type=box&sprite=last-checkpoint
   → Continue with Box → approve → **grant access to `last-checkpoint` and
   `last-checkpoint-b`** in the access policy. Then tell Jude; verify with
   `connectors find box --json` (want `connected` + `gateway_base_url`).
2. **Pick the brain connector** (one is enough): `gemini` (AI Studio key),
   `anthropic` (Console API key, billed), `openai` (project key), or
   `custom_api` for OpenRouter (base URL + header name + key, all entered in
   the dashboard). Not `claude` linked billing unless there's a Claude org
   with prepaid/invoiced billing — a Pro subscription won't link.
   Optional voice/memory: `deepgram` (note the charged ~18s test on key
   save), `pinecone`.
3. **Make B public** when the fork beat is wanted:
   `flyctl sprites config update -o monique-salvator last-checkpoint-b --url-auth public`
   then open https://last-checkpoint-b-caprc.sprites.app to wake it.
4. **Approve one deliberate test** of in-app `sprite-env checkpoint create`
   from the app (creates a real checkpoint) before wiring the public buttons
   to real checkpoint/restore, with rate-limit/confirm guards.

## What was NOT done / not verified

- No connector created, no key entered anywhere, no payment/card, no posting.
- `sprite-env checkpoint create/restore/delete` not executed (read-only brief);
  create stdout format + restore-from-inside behaviour are from help text.
- B not woken/exec'd; its filesystem contents are inferred from fork semantics
  + service manifest, not listed live.
- Gateway call shapes for connected connectors (`gateway_base_url` value,
  `usage_snippet`) can't be seen until a connection exists and is granted;
  shapes above are from `list?provider=` examples + help text.
- No token values appear in this report; none were found inside the sprite.
