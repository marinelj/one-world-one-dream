# Dream to clip (exploration)

A second way to show a dream, next to the interactive 3D dream walk: the dreamer types the dream as plain text, Claude writes a storyboard, and Alibaba's **HappyWan** video model films it as one short clip with sound. Nothing is interactive.

```
dream text ──► Claude (storyboard: timed shots, in the dream's own order)
           ──► one multi-shot prompt ──► HappyWan (Model Studio, async task)
           ──► poll every 15 s ──► clip.mp4 (download at once: the link lasts 24 h)
```

The interactive 3D game is untouched. Its last state is tagged `interactive-3d-v1` (commit 10b4e32), and a full git bundle plus a zip sit in the project files under `one-world-one-dream/snapshots/`.

## Run it

```
cd dreamclip
npm install
cp .env.example .env      # then fill in the keys
npm start                 # http://localhost:8790
```

Or from the command line:

```
node make.mjs "I was standing at the edge of a cliff and the ground gave way..."
node make.mjs --file dream.txt --seconds 25
node make.mjs --storyboard storyboards/cliff-wave.json        # skip Claude
node make.mjs --storyboard storyboards/cliff-wave.json --dry-run   # storyboard, prompt and cost only
node make.mjs --resume <task_id> --out out/<folder>           # task still rendering
```

Options: `--model happywan | happywan-prime | happywan-prime-us | happyhorse-1.1-t2v | wan2.7-t2v`, `--res 480P | 720P | 1080P`, `--ratio 16:9 | 9:16 | 1:1 | ...`, `--seconds 5..45`, `--no-pov` (allow the dreamer on screen).

Each run saves `dream.txt`, `storyboard.json`, `prompt.txt`, `request.json`, `task.json`, `result.json` and `clip.mp4` in `out/<title>-<time>/`.

`npm test` runs everything against fake Claude and fake Model Studio servers. It spends nothing.

## Keys

- **Claude**: `ANTHROPIC_API_KEY`, or `ant auth login` once on your machine. Model `claude-opus-5-5`, structured output, with the server-side refusal fallback turned on.
- **HappyWan**: an Alibaba Cloud Model Studio API key. The docs ask for the workspace host `https://{workspace}.{region}.maas.aliyuncs.com`, but a China (Beijing) key also works on `https://dashscope.aliyuncs.com` with no workspace id (tested 2026-12-08). Set `DASHSCOPE_BASE_URL` to that host, or set `DASHSCOPE_WORKSPACE_ID` and `DASHSCOPE_REGION`. The key only works in its own region: a Beijing key gets `InvalidApiKey` on the Singapore hosts.
- Do not test a key with a create call: the API accepts the task first and checks parameters later. To test a key for free, ask for a made-up task id (`GET /api/v1/tasks/<any id>` answers `UNKNOWN` when the key is good).
- If your shell already sets `ANTHROPIC_BASE_URL` for something else, unset it before running.

## Cost (2026-12-08; check the console)

China (Beijing) and other regions: happywan 0.30 / 0.60 / 1.20 CNY per second at 480P / 720P / 1080P (about $0.04 / $0.08 / $0.17). Singapore:

| Model | 480P | 720P | 1080P |
|---|---|---|---|
| happywan | $0.05/s | $0.10/s | $0.20/s |
| happywan-prime (faster) | $0.068/s | $0.14/s | $0.28/s |

A 20-second clip at 720P on `happywan` is about **$2**. Failed tasks are not billed. No free quota. A storyboard from Claude costs a few cents.

## The storyboard rules

Kept from the dream walk (see `lib/rules.mjs`):

1. Follow the dream in its order; every event, person, object and colour appears; nothing new is invented.
2. Each shot quotes the dream words it shows (`from_dream`), so you can check the order at a glance.
3. First person: the camera is the dreamer's eyes, the dreamer is never on screen (hands only).
4. Dream jumps stay jumps (cut, morph, dissolve), no invented travel.
5. One tone: sunny, dusk, uncanny or eerie. Nightmares stay frightening.
6. Sound per shot; spoken words only when the dream gives them; no music unless dreamt.

## Files

- `lib/rules.mjs`: storyboard rules, shape and clean-up (shared by Node and the page)
- `lib/prompt.mjs`: storyboard to video prompt, model table, prices
- `lib/storyboard.mjs`: Claude API call (Node)
- `lib/happywan.mjs`: Model Studio video API client (create, poll, download)
- `make.mjs`: command line
- `server.mjs` + `public/index.html`: the page (keys stay on the server)
- `storyboards/`: two sample storyboards from the game's sample dreams
- `test/run.mjs`: offline tests

## Open questions

- Gore: the game's rule is that nightmares stay unfiltered. Alibaba runs its own content checks, so very graphic shots may be refused (`DataInspectionFailed`); the clip then fails and nothing is billed.
- Where clients use it: the published Claude artifact cannot call other hosts, so the video step needs this small server (or a hosted version of it) holding the keys.
