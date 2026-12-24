# One World, One Dream

A browser game where people share their real night dreams on a 3D globe and find who, anywhere in the world, had the same dream.

**Taking over the project?** Read [HANDOFF.md](HANDOFF.md) first: rules, a map of every folder, where things stand and next steps.

**Running the site?** Your own steps (accounts, keys, a domain for China, turning dream films on) are in [docs/OWNER-STEPS.md](docs/OWNER-STEPS.md).

**What we learned:** the project summary and a dated log of lessons are in [docs/LEARNING-LOG.md](docs/LEARNING-LOG.md). Add a new entry when you learn something.

## What is in the MVP

- **3D night globe** (Three.js): dotted continents, atmosphere glow, star field, one glowing orb per dream at city level. Orbs twinkle, fade over a month, and grow with how often a dream repeats. Drag, scroll or pinch to explore; click a light to read it.
- **Dream composer**: free text, symbols, main colour, who was there, objects, feelings, weather, body signals, a "how many times" counter, nearest big city, and an optional connection to one of your earlier dreams.
- **One sentence, one dream**: type one line and Claude writes the whole dream and fills the composer. Without Claude, a simple local version is used.
- **Who has the same dream as me?**: the default view after posting. Matching uses shared symbols, feelings, objects, people and words, so a dream in Chinese can match one in Spanish. Matches light up and light threads connect them on the globe.
- **Automatic translation**: dreams show in the reader's language (choose in "Me"), with the original one tap away. The 1,000 sample dreams are rebuilt exactly from parallel hand-written phrases; user dreams are translated by Claude when available, otherwise a Translate link is shown.
- **Meanings**: 17 symbol cards with readings from 周公解梦, Islamic (Ibn Sirin), Jungian, Freudian, folk and Indigenous traditions, and sleep science. Framed as cultural perspectives, not predictions.
- **Health notes**: 10 dream patterns that can be linked to health (acting out dreams, choking dreams, sleep paralysis, recurring trauma nightmares, night sweats, and more). General information only, with a clear "not medical advice" notice. Dreams that match a pattern get a health note chip.
- **People**: likes, comments, messages to the dreamer (inbox in "Me"), "Connect" to link any dream to one of yours, "dreamt N times" counter with "I had it again +1", and a list of similar dreamers on every dream.
- **1,000 sample dreams** in 10 languages (English, 中文, Español, Français, Português, العربية, हिन्दी, 日本語, Русский, Kiswahili) from 120 cities, in 5 writing styles.
- **Privacy**: anonymous dream names, city-level places only, no exact location. Emails, phone numbers and links are blocked in posts.

## Run it

It is a static site. Serve the folder and open it:

```
python3 -m http.server 8000
# open http://localhost:8000
```

Opened like this, your dreams, likes and comments are saved in your browser only. Published as a Claude artifact, the page uses the artifact's shared database, so every visitor sees the same dreams, likes, comments, messages and connections, and Claude powers "One sentence, one dream", tagging and translation.

## The website (web/)

`web/` is the real website: Next.js on Vercel, with Supabase for accounts and the shared dream database.
It shows this same game (the files in `js/`, `data/` and `assets/` are copied in at build time), so a change
to the game shows up in the artifacts and on the website. Setup steps, pages and the database are in
[web/README.md](web/README.md); the database itself is in [supabase/migrations](supabase/migrations).

## Files

- `index.html`: layout and styles
- `js/globe.js`: the 3D globe, orbs, threads and camera
- `js/app.js`: the interface
- `js/store.js`: shared database with a local fallback
- `js/match.js`: auto-tagging, similarity and health-note matching
- `js/recs.js`: "same dream" recommender (similarity + collaborative filtering) and its sort choices
- `js/kb.js`: symbols, cultural meanings, composer vocabulary, health notes
- `js/phrases.js`: the 10-language dream phrases used for the sample dreams and their translations
- `scripts/generate-dreams.mjs`: makes `data/dreams.json` (run `node scripts/generate-dreams.mjs`)
- `data/land.json`: land dots made from Natural Earth (world-atlas 110m)
- `js/three.min.js`: Three.js r149

## Next ideas

Dream diorama ("dive into" a dream as a small 3D scene), a time slider to replay the world's dreams, moderation queue and reports, and sign-in for dreams across devices.

## Dream walk (storyboard v2)

`dreamwalk.html` + `js/walk.js` is a playable first-person storyboard for the dream films:
you are the camera (the dreamer never appears), one input (hold Space or the screen) moves you forward,
and a tone slider (Sunny, Dusk, Uncanny, Eerie) drives sky, fog, light, colour grading, grain and sound.
Three dreams: The chase, Teeth, Flying. Nightmares include blood and jump scares.

The look (2026-12-24) comes from four files that load in this order:

| File | What it does |
| --- | --- |
| `js/walk-art.js` | Sky, light and fog, ground, grass, trees, water, and the loader for models and materials |
| `js/walk-cast.js` | People, animals, things, weather creatures |
| `js/walk-places.js` | The 37 places: outdoors, town and city, rooms, car, train |
| `js/walk.js` | The engine: reads the dream script, builds one place at a time, walking, events, picture effects |

Models and materials are in `assets/walk/`; sources and licences are in `assets/walk/CREDITS.md`. The cliff and masked-street
games still use the engine from before, kept as `js/walk-classic.js`. Add `?dw=low` or `?dw=high` to the address to force the phone or the
laptop quality.
