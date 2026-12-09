# OneDream handoff (2026-12-09)

Written by Claude for Antigravity (agy), who takes over the project from here.

## Standing rules (read first)

1. **Paid calls:** before ANY paid API call (HappyWan / Model Studio, fal, Claude API, anything billed), tell the user what will run and the expected cost, then wait for an explicit "yes" written after that notice. Each new paid run needs its own yes. No "test" create calls either.
2. **Never commit keys or `.env` files.** `dreamclip/.env` is gitignored. Keys live only on the machine that uses them (fal key: `~/.config/fal/key`).
3. The user writes in non-native English: keep replies short and simple.
4. Asset rules (GLB without Draco, 1 m units, +Z facing, `assets/*`, `assets/manifest.json`) are in `ANTIGRAVITY.md`.

## Which branch to use

**`claude/project-thread-77166a`** = everything below merged together + this file. Start here.

| Branch | What it holds |
|---|---|
| `main` | The dream-globe game (MVP, requirements 1-12), shared walk engine `js/walk.js`, T2/T4/T5 assets, T6 stand-in objects (`js/objects.js`). Tag `interactive-3d-v1` = commit 10b4e32 (saved game). |
| `claude/project-thread-q90e53` | `dreamclip/`: dream text -> Claude storyboard -> HappyWan video. `make.mjs` CLI (needs `--yes` before paid calls), `server.mjs`, `npm test` (offline). Storyboards in `dreamclip/storyboards/`. |
| `claude/project-thread-nlnhpj` | Cliff dream 3D game: `cliffdream.html`, `js/cliffdream.js`, `js/cliff-audio.js`, `assets/cliff/` (shot stills + `clip-480.mp4`, the cliff video). |
| `claude/project-thread-qmy19a` | Merges the two above + masked-street game (`maskdream.html`, `js/maskdream.js`, `assets/maskstreet/`) + 360° look-around in `js/walk.js`. |
| `agy/t2-trees`, `agy/t4-props`, `agy/t5-fx` | Your earlier asset tasks (already merged to main). |

## Artifacts (claude.ai links, private to the user)

- Main game: https://claude.ai/artifact/FxLKdMZbnLvpAS62cYHqEX
- Dream walk prototype: https://claude.ai/artifact/TUgc5hT3y55N8Y1BoiL8jn
- Dream to clip (storyboard step): https://claude.ai/artifact/4RJUvSxLRJSgqur93CdbNc
- Cliff dream game: https://claude.ai/artifact/WdijZ77pGTAXYgnmW5Ete1
- Masked street dream game: https://claude.ai/artifact/KUwNzqe5nPwERLk7EHopPq
- Product architecture plan (Claude Doc, not in the repo): https://claude.ai/artifact/E23BNgZhGzf7n3ydwTzxyV
  Summary: Next.js on Vercel, Supabase + pgvector, Inngest harness, one MCP server on Fly.io (storyboard / video / 3D game), videos in Cloudflare R2. Waiting for the user's review.

The full 720P/480P clips (cliff-wave, grandmother-flying, masked-street) are in the claude.ai project files, not in git. The repo has the 480P cliff clip at `assets/cliff/clip-480.mp4`.

## Open work for agy

1. Install the Blender skills: `git clone https://github.com/arjun988/blender-skills.git` and copy its `.claude/skills` into this repo's `.claude/skills/`.
2. Make a 3D video using only Three.js, Blender and Python code, with the cliff video (`assets/cliff/clip-480.mp4`, stills in `assets/cliff/`) as the reference. Free tools only; any paid call follows rule 1.
3. Still pending from before: T1 fal textures (waits for the fal key) and T6 nightly dream-object models (see `ANTIGRAVITY.md`).
