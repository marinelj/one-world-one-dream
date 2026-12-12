# The two test clips: dream, storyboard, and exact prompt

**Who wrote the storyboards:** Claude (Opus 5.5) in the "Explore dream-to-video clip pipeline" thread, by hand, on 2026-12-08, following the same rules the pipeline gives Claude (`dreamclip/lib/rules.mjs`). They were **not** made by a live Claude API call: this cloud session has no Anthropic API key, so the automatic "dream text -> Claude API -> storyboard" step has not run for real yet (only in offline tests).

**Who wrote the final prompt:** the code (`dreamclip/lib/prompt.mjs`) turned each storyboard into one text prompt, word for word, with no extra AI step. HappyWan received exactly the prompt below.

**The dreams:** two of the game's 1,000 made-up sample dreams (`data/dreams.json`, marked mock), not a real person's dream.

## Falling cliff, giant wave

Clip: `cliff-wave.mp4`. Tone: eerie. 20 s.

### Original dream text

> Last night I had this dream. I was standing at the edge of a cliff and the ground just gave way. I fell for a very long time. Then, a huge wave rose from the sea, taller than any building, and everyone on the beach just watched. My whole body jerked and I woke up. I woke up with my heart racing. This is the 35th time I have had this dream.

### Storyboard

**Look:** Cinematic and photoreal, cold desaturated blue-grey palette, low overcast light, drifting sea mist, wide 24 mm lens, fine grain.

**Stays the same:** One coastline: a tall dark-grey basalt cliff with wind-flattened green grass on top, a wide grey sand beach, a dark green-grey sea. People on the beach: about forty adults and children in ordinary everyday clothes (coats, jeans, sweaters). Overcast late-afternoon sky.

**Sound:** Wind and sea all the way through, getting louder until the wake-up. No music.

| Shot | Time | Dream words | On screen | Camera | Sound | Starts with |
|---|---|---|---|---|---|---|
| 1 | 0-4 s | I was standing at the edge of a cliff | The grassy edge of the cliff a step ahead, then a sheer drop of a hundred metres to grey water churning against black rocks. Wind flattens the grass in waves. | Standing still at the edge, then a slow tilt down into the drop. | Strong gusting wind, surf booming far below. | opening |
| 2 | 4-6.5 s | and the ground just gave way. | Cracks race through the turf right under the view; the edge breaks off in a slab of earth and stone and tips forward into the drop. | A sudden lurch forward and down as the ground goes. | A sharp crack, a rumble of falling rock, a short gasp. | cut |
| 3 | 6.5-11.5 s | I fell for a very long time. | Falling face-down along the endless black cliff wall. Rock streams upward in a blur, loose stones tumble alongside, and the grey sea far below never gets any closer. | Continuous downward fall with a slow spin, the cliff always on one side. | Roaring wind that never changes pitch. | cut |
| 4 | 11.5-17 s | Then, a huge wave rose from the sea, taller than any building, and everyone on the beach just watched. | Suddenly standing on the wide grey beach among the people. Out at sea a single wave rises, a dark green wall of water taller than any building, its top lost in mist and blotting out the sky. All the people stand completely still in a long line, faces calm and blank, watching it. Nobody runs. | At eye height among the people, tilting slowly up the face of the wave. | A deep roar of water growing louder and lower; from the people, nothing at all. | cut |
| 5 | 17-20 s | My whole body jerked and I woke up. I woke up with my heart racing. | The crest of the wave curls over the view and everything goes dark; a violent jolt; then a dim bedroom ceiling in grey pre-dawn light. | A hard jerk, then the ceiling view shaking slightly with each fast breath. | A crash of water cut off into silence, then a fast pounding heartbeat and heavy breathing. | cut |

Lines of the dream not filmed: the opening line and "This is the Nth time I have had this dream" (not part of the dream itself).

### Exact request sent to HappyWan

Model `happywan`, resolution 720P, ratio 16:9, duration 20 s, audio on, no watermark.

```text
A dream, seen through the dreamer's own eyes. One continuous dream film, 5 shots, 20 seconds in total.
Look: Cinematic and photoreal, cold desaturated blue-grey palette, low overcast light, drifting sea mist, wide 24 mm lens, fine grain.
Mood (eerie): Nightmare: dark, cold light, deep shadows, threat close by, slow dread.
Keep the same in every shot: One coastline: a tall dark-grey basalt cliff with wind-flattened green grass on top, a wide grey sand beach, a dark green-grey sea. People on the beach: about forty adults and children in ordinary everyday clothes (coats, jeans, sweaters). Overcast late-afternoon sky.
Camera: first-person point of view at eye height, like the dreamer's own eyes. The dreamer's face and body are never shown; only their hands, when they touch or hold something.
Sound: Wind and sea all the way through, getting louder until the wake-up. No music.
Dream logic: places may change without travel, as written below. No subtitles, no captions, no on-screen text, no logos.

Shot 1 (0-4 s). Opening. Camera: Standing still at the edge, then a slow tilt down into the drop. On screen: The grassy edge of the cliff a step ahead, then a sheer drop of a hundred metres to grey water churning against black rocks. Wind flattens the grass in waves. Sound: Strong gusting wind, surf booming far below.
Shot 2 (4-6.5 s). Cut. Camera: A sudden lurch forward and down as the ground goes. On screen: Cracks race through the turf right under the view; the edge breaks off in a slab of earth and stone and tips forward into the drop. Sound: A sharp crack, a rumble of falling rock, a short gasp.
Shot 3 (6.5-11.5 s). Cut. Camera: Continuous downward fall with a slow spin, the cliff always on one side. On screen: Falling face-down along the endless black cliff wall. Rock streams upward in a blur, loose stones tumble alongside, and the grey sea far below never gets any closer. Sound: Roaring wind that never changes pitch.
Shot 4 (11.5-17 s). Cut. Camera: At eye height among the people, tilting slowly up the face of the wave. On screen: Suddenly standing on the wide grey beach among the people. Out at sea a single wave rises, a dark green wall of water taller than any building, its top lost in mist and blotting out the sky. All the people stand completely still in a long line, faces calm and blank, watching it. Nobody runs. Sound: A deep roar of water growing louder and lower; from the people, nothing at all.
Shot 5 (17-20 s). Cut. Camera: A hard jerk, then the ceiling view shaking slightly with each fast breath. On screen: The crest of the wave curls over the view and everything goes dark; a violent jolt; then a dim bedroom ceiling in grey pre-dawn light. Sound: A crash of water cut off into silence, then a fast pounding heartbeat and heavy breathing.
```

## Grandmother's kitchen, then flight

Clip: `grandmother-flying.mp4`. Tone: dusk. 20 s.

### Original dream text

> I dream this often. My late grandmother was cooking in her old kitchen. She told me not to worry and touched my face. Then, I discovered I could fly if I kicked hard enough. I flew over the rooftops of my town at night. I wanted to go back to sleep and stay there. This is the 40th time I have had this dream.

### Storyboard

**Look:** Cinematic and photoreal, 35 mm film with fine grain. Warm tungsten light indoors against deep blue night outside, soft glow around every lamp, shallow depth of field, gentle slow movement.

**Stays the same:** The grandmother: about 80, small and slightly bent, grey hair in a low bun, round wire glasses, navy wool cardigan over a faded flowered apron. Her kitchen: pale green painted cupboards, a white two-burner gas stove with a dented aluminium pot, a lace curtain over a small window, one bare warm bulb. The town: narrow streets of low two-storey houses with dark clay-tile roofs, brick chimneys, TV antennas, warm yellow windows, orange street lamps.

**Sound:** Close, quiet room sound in the kitchen; open night air and wind once flying. No music.

| Shot | Time | Dream words | On screen | Camera | Sound | Starts with |
|---|---|---|---|---|---|---|
| 1 | 0-5 s | My late grandmother was cooking in her old kitchen. | The grandmother stands at the gas stove with her back half turned, stirring the dented aluminium pot with a wooden spoon. Steam curls up into the warm light of the bare bulb. Blue night shows through the lace curtain. | From the kitchen doorway at eye height, stepping slowly into the room toward her. | Soft hiss of the gas flame, wooden spoon tapping the pot, a wall clock ticking. | opening |
| 2 | 5-10 s | She told me not to worry and touched my face. | She turns from the stove, wipes her hands on her apron and comes close, smiling through her round glasses. She says the words softly, then raises her right hand and touches the dreamer's cheek; her palm and wrinkled fingers fill the lower edge of the frame. | Still, looking slightly down at her face from close range; the image softens a little at the moment of the touch. | Her quiet voice: "Don't worry." The gas hiss fades away under it. | cut |
| 3 | 10-13.5 s | Then, I discovered I could fly if I kicked hard enough. | The warm kitchen melts into a dark street of low houses at night. Looking down at the pavement, the view jolts upward in three hard bursts; each burst lifts higher until the street lamps and the paving drop away below. | Looking down, jolting upward with each kick, the last one carrying the view above the roofline. | Three dull whooshes of air, a sharp surprised breath, wind rising. | dissolve |
| 4 | 13.5-17.5 s | I flew over the rooftops of my town at night. | Gliding just above dark clay-tile rooftops: brick chimneys, TV antennas and lit yellow windows pass underneath; orange street lamps trace the narrow streets below; a deep blue sky with a few stars above. | Smooth forward glide a few metres above the roofs, banking gently to the left. | Steady soft wind, a dog barking far away, the faint hum of a sleeping town. | cut |
| 5 | 17.5-20 s | I wanted to go back to sleep and stay there. | The rooftops and lights blur and brighten until they become pale early-morning light on a plain bedroom ceiling. The image holds still. | Still, looking straight up at the ceiling. | The wind fades to silence, then one slow, sad breath out. | fade to white |

Lines of the dream not filmed: the opening line and "This is the Nth time I have had this dream" (not part of the dream itself).

### Exact request sent to HappyWan

Model `happywan`, resolution 720P, ratio 16:9, duration 20 s, audio on, no watermark.

```text
A dream, seen through the dreamer's own eyes. One continuous dream film, 5 shots, 20 seconds in total.
Look: Cinematic and photoreal, 35 mm film with fine grain. Warm tungsten light indoors against deep blue night outside, soft glow around every lamp, shallow depth of field, gentle slow movement.
Mood (dusk): Wistful and quiet: low golden-violet light, long shadows, slow movement.
Keep the same in every shot: The grandmother: about 80, small and slightly bent, grey hair in a low bun, round wire glasses, navy wool cardigan over a faded flowered apron. Her kitchen: pale green painted cupboards, a white two-burner gas stove with a dented aluminium pot, a lace curtain over a small window, one bare warm bulb. The town: narrow streets of low two-storey houses with dark clay-tile roofs, brick chimneys, TV antennas, warm yellow windows, orange street lamps.
Camera: first-person point of view at eye height, like the dreamer's own eyes. The dreamer's face and body are never shown; only their hands, when they touch or hold something.
Sound: Close, quiet room sound in the kitchen; open night air and wind once flying. No music.
Dream logic: places may change without travel, as written below. No subtitles, no captions, no on-screen text, no logos.

Shot 1 (0-5 s). Opening. Camera: From the kitchen doorway at eye height, stepping slowly into the room toward her. On screen: The grandmother stands at the gas stove with her back half turned, stirring the dented aluminium pot with a wooden spoon. Steam curls up into the warm light of the bare bulb. Blue night shows through the lace curtain. Sound: Soft hiss of the gas flame, wooden spoon tapping the pot, a wall clock ticking.
Shot 2 (5-10 s). Cut. Camera: Still, looking slightly down at her face from close range; the image softens a little at the moment of the touch. On screen: She turns from the stove, wipes her hands on her apron and comes close, smiling through her round glasses. She says the words softly, then raises her right hand and touches the dreamer's cheek; her palm and wrinkled fingers fill the lower edge of the frame. Sound: Her quiet voice: "Don't worry." The gas hiss fades away under it.
Shot 3 (10-13.5 s). Dissolve. Camera: Looking down, jolting upward with each kick, the last one carrying the view above the roofline. On screen: The warm kitchen melts into a dark street of low houses at night. Looking down at the pavement, the view jolts upward in three hard bursts; each burst lifts higher until the street lamps and the paving drop away below. Sound: Three dull whooshes of air, a sharp surprised breath, wind rising.
Shot 4 (13.5-17.5 s). Cut. Camera: Smooth forward glide a few metres above the roofs, banking gently to the left. On screen: Gliding just above dark clay-tile rooftops: brick chimneys, TV antennas and lit yellow windows pass underneath; orange street lamps trace the narrow streets below; a deep blue sky with a few stars above. Sound: Steady soft wind, a dog barking far away, the faint hum of a sleeping town.
Shot 5 (17.5-20 s). Fade to white. Camera: Still, looking straight up at the ceiling. On screen: The rooftops and lights blur and brighten until they become pale early-morning light on a plain bedroom ceiling. The image holds still. Sound: The wind fades to silence, then one slow, sad breath out.
```

