# Nano Banana 3 cliff shots

Three stills made from the cliff-wave dream clip (frames at 3.0 s, 7.5 s, 15.5 s in `refs/`).

- Route A: `make_shots.py` calls the Gemini API model `gemini-nano-banana-3` (2K, 16:9). Billed (~$0.07 per shot). Reads the key from `~/.config/gemini/key`; needs `--yes`.
- Route B: Antigravity's built-in `image-generator` subagent, same frames and prompts (`prompts.json`).

Outputs land in `out/` (A) and `out-agy/` (B), not committed.
