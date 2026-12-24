# The Lamps She Left On: a dream film made only with code

A 41-second film of one dream, in one unbroken shot: Blender (as a Python module), numpy and scipy. No picture AI, no video
AI, no downloaded models, textures or sounds. Cost: 0.

| File | What it does |
|---|---|
| `story.py` | The one source of truth: the boat's way, the camera's way, the second each lamp lights. Picture and sound both read it |
| `textures.py` | Paints the wallpaper, floor boards, old photographs, moon, night sky and morning sky |
| `scene.py` | Builds the two worlds in Blender and renders every frame with Cycles. The red doorway is a Ray Portal: the morning is really there, 1000 m away |
| `grade.py` | Exposure (the eye gets used to the light), glow, AgX film look, vignette |
| `sound.py` | Water, steps, clock, door, choir, and a lullaby. Every lamp plays one note of it |
| `finish.py` | Calms the last render noise, Full HD, film grain, title, fade, sound |

```bash
pip install bpy pillow scipy opencolorio OpenEXR            # Blender 5.3 needs Python 3.13
python textures.py tex
python scene.py --tex tex --out frames --samples 6  # 984 frames, 7-18 s each on 4 CPU cores; starts again where it stopped
python sound.py sound.wav
python finish.py frames sound.wav film.mp4 --font a-serif-font.ttf
```

Quick looks: `--res 480 --samples 3 --step 12` (82 small frames in about 2 minutes), then `python grade.py sheet.jpg frames/*.exr`.
Big pictures: `--res 1920 --samples 32 --list 60,228,312`.
