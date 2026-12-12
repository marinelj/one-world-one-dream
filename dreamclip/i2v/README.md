# HappyWan first-frame test (Nano Banana 3 shots as start frames)

Question: does starting each HappyWan clip from an approved Nano Banana 3 still give a better clip than text only?

- `frames/` the 3 Nano Banana 3 API shots (2720x1530) resized to 1920x1080.
- `plan.json` 3 first-frame clips that follow the same 20 s storyboard as `../storyboards/cliff-wave.json`:
  seg1-edge 7 s (shots 1-2), seg2-fall 5 s (shot 3), seg3-wave 8 s (shots 4-5). Joined with hard cuts.
- `run_i2v.py` stdlib runner. Dry run by default; billed run needs `--yes --max-cny N`; never resubmits a segment
  that already has a task id in `out/tasks.json`. Key file `~/.config/dashscope/key`; an `sk-sp-` (Token Plan) key
  goes to the Token Plan host, any other Beijing key to `dashscope.aliyuncs.com`.

Cost (happywan, 480P, Beijing list price 0.30 CNY/s, output seconds only, failed tasks free): 20 s = 6.00 CNY.
