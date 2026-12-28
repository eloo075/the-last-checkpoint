# Mirror proxy

Tiny Fly Machine (shared-cpu-1x, 256MB, auto-stop) serving the static frontend
and reverse-proxying `/api/*` to the Sprite at
https://last-checkpoint-caprc.sprites.app — for networks where sprites.app
connections reset. Deploy: `flyctl deploy --remote-only --ha=false` in this dir.
