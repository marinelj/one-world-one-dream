# Cliff dream: a rendered 3D film from code

A 20-second film of the "cliff-wave" dream, made only with Blender driven by Python
(plus numpy/scipy for the sound). No AI video, no downloaded models or textures.
Reference: the HappyWan clip `assets/cliff/clip-480.mp4` (same 5 shots, same timing, same palette).

| File | What it does |
|---|---|
| `cliff_dream.py` | Builds each shot's world in Blender (numpy meshes, node materials, Ocean modifier) and renders it with Cycles |
| `dreamkit.py` | Helpers: numpy noise, numpy to mesh, node builder, distance fog baked into every material, camera keys |
| `sound.py` | Synthesized soundtrack: wind, surf, crack, rumble, gasp, fall roar, wave roar, crash, heartbeat, breathing |
| `finish.py` | Fades, black jolt frames, cold grade, film grain, audio mux; optional side-by-side sheet against the clip |

## Shots (24 fps, global frame numbers)

1. `0-95` cliff edge, wind-flattened grass (about 150k real blades bent by gusts every frame), slow tilt down into the drop
2. `96-155` cracks race through the turf, the slab tips into the drop, stones fall, the view lurches forward
3. `156-275` the fall along an endless basalt wall, slow spin, the sea always the same distance below (rendered at 3/4 size: it is all motion blur)
4. `276-407` the beach: 40 still people in a line, one breaking wave rising to about 110 m
5. `408-431` the crest curls over the view (`432-437` black, made in `finish.py`)
6. `438-479` bedroom ceiling in grey pre-dawn light, shaking with each breath

## Run

Blender 4.5 LTS (free; download from blender.org). On a 4-core CPU a frame takes about 10-30 s at 960x540.

```bash
for s in 1 2 3 4 5 6; do
  blender -b -P video3d/cliff_dream.py -- --shot $s --out render/frames --res 960 --samples 10
done
python3 video3d/sound.py render/sound.wav
python3 video3d/finish.py render/frames render/sound.wav render/cliff-dream-3d.mp4 \
        --clip assets/cliff/clip-480.mp4 --sheet render/clip-vs-3d.jpg
```

Handy flags: `--step 12` (every 12th frame), `--frames 100:120`, `--res 480 --samples 8` for quick looks,
`--cam=x,y,z,pitch,yaw,roll` for a free debug view, `--ids` for a flat colour per object, `--blend file.blend` to save the scene.

## Known gaps

- The wave is a shaped mesh with foam and mist shaders, not a fluid simulation.
- No hands or feet of the dreamer (the clip shows them); simple primitive people, seen from behind.
- Fog is baked into materials (fast, noise-free) instead of a volume.
