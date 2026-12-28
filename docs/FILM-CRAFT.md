# Film craft rules for every dream

General film-making knowledge that the film maker (`dreamclip/auto/`) uses for every dream, not only for one film. Each
rule has a short name, the reason, and the place in the code where it works. F1 to F11 are the same numbers as in the
director's instructions (`DIRECTOR_SYSTEM` in `dreamclip/auto/pipeline.py`).

**The order matters.** The film editor Walter Murch ranks what makes a good cut: first the feeling (51%), then the story
(23%), then the rhythm (10%), and only then the technical matters such as where the eye looks and where things stand
([source](https://wikis.utexas.edu/display/rtf318/Murch%27s+Rule+of+Six)). So when two rules fight, the feeling and the
dream's own words win.

| | Rule | Why | How the film maker does it |
|---|---|---|---|
| F1 | **One turning point.** Find the moment after which the dream is not the same, and build towards it | A 20-second film has room for one change | The storyboard must fill in `turn`: what changes, the picture before it and the picture after it. Without it, the free check sends the storyboard back |
| 4b | **One story.** Each scene causes the next one ("so", "but"), never only "and then" | Without a cause between them, pictures are a slide show | The storyboard must tell its `story` in 2-4 sentences. The dream's own linking actions (I climb in, I follow them, I run back) must happen on screen |
| 10b, 13 | **One unbroken shot, and a way from each picture to the next.** No cuts | The viewer travels through the dream. Where the video model finds no way between two pictures, it cuts, or melts one into the other, and people fade in like ghosts | Every scene has a `link`: one movement into the next picture. The free check sends back a missing link, a cut and a "dissolve". The film is made in 5 legs, see "Five legs, one shot" |
| 2a | **What the dreamer does is seen.** Each strong action gets its own seconds | A picture that shows an action as already done loses the most exciting second of the dream | The dreamer's actions are part of `coverage`, and the critic goes through the verbs of the dream one by one |
| 3c | **Carried.** When something carries the dreamer, a part of it is close in the lower picture and the ground is far below | A head that floats beside the view carries nobody | The still says from where the dreamer sits, and what is under them |
| 3a | **The view moves like a body.** To flee, turn round first, then run forwards. Looking back is one short glance. Hands and what they carry are in front, pursuers are behind, never both in one picture | Nobody runs backwards. A camera that does it breaks the feeling of being there | The free check reads the prompts for "backs away" and for hands in a look back. The film check measures if the view moves backwards |
| 4c | **A feeling of somebody else is an event:** calm, the moment they notice, what the whole body does | A stare or a raised chin can't be read | `must_see`, kind "feeling". The free check sends back a feeling that is only a face |
| 4d | **A relation is what one does to the other**, different from the others, at least twice | "It had a grudge against me" is a history, and one look has no history | `must_see`, kind "relation". The free check wants it in two scenes |
| 7a | **Who speaks in the dream is heard.** The words come from the dream, from the dreamer's answer, or are one short line that says only what the dream tells | A film where people only mumble is empty. A line that adds a reason is wrong too | The free check wants a line in quotes when somebody speaks, and takes lines out when nobody does or when the dream says that the words were not understood. The third question asks the dreamer for the words |
| F12 | **The strongest sentence is read in one look.** The thing itself, not a sign for it (sticks and string are signs too); a thing that isn't made yet stands beside the one object that everybody connects with it; many means to the edge of the picture; enough light; the view makes the dream's own movement (looks up) | It is the sentence that the dreamer tells first, so its picture may not need an explanation | `strongest` in the storyboard. The blind viewer (below) reads the storyboard, and the picture check asks if a stranger could say the sentence after two seconds |
| 14d | **Roll call.** Whoever is in one picture and not in the next one is seen going, and whoever is new is seen coming. Whoever stands at another spot is seen walking there. Whoever acted or spoke is seen walking away, or stays at the edge of the picture until the end: a view that only turns away makes them vanish | People who are suddenly there or gone are the first thing a viewer asks about | The free check compares `shows` of neighbouring pictures. The picture check looks for every name. The film check finds somebody who stands there from one frame to the next |
| 14e | **People keep their places, and the day goes forward.** From one picture to the next, seen from the same side, the same people stand in the same order from left to right. The hour never jumps back | Every picture is the end of one part of the film and the start of the next. When two people have changed places, the video must melt one into the other | The picture model gets the order in words. The picture check compares neighbours (defects 7 and 14). When the next view is only nearer, it can be cut out of the picture before it, which costs nothing and can't be wrong |
| 15 | **The viewer's test.** Every sentence of the dream is a question to a stranger: can you tell that this happened? | We know the story, so we see things that are not on the screen | `must_see` in the storyboard. The critic, the video text and the film check all read this one list |
| F2 | **One shot, one job.** Each picture gives one new fact or feeling | A shot that repeats the last one is lost time | Each picture has a `job`. Two pictures with the same job are sent back |
| F3 | **Set up, then pay off.** Show the "before" clearly, then the "after" from the same spot | We only see that something changed when everything else stayed the same | The "before" picture is given to the image model as the guide for the "after" picture. A thing that is left behind must be visible where it was left. A **discovery is held back**: no earlier picture shows it, and none shows its place empty |
| F4 | **Distance is emotion.** Wide for a place, a crowd or loneliness; close for a feeling or a threat | Shot size sets how near we feel to a person ([source](https://studiobinder.com/blog/ultimate-guide-to-camera-shots/)), and very close can feel like an invasion ([source](https://faculty.salisbury.edu/~axsharma/mywebs/efp/gramtv.html)) | Each picture has a `size`, and a film needs at least two sizes |
| F4a | **The view travels**, also in one place | Five pictures with the same house in the same corner are a photo with changing people | Each picture has a `view`: from where, to where, up or down. Only "before" and "after" may share one |
| F5 | **One fixed list.** Describe each face, outfit, house and object once, then repeat the same words. Only the look, never an action | The models remember nothing between two shots | `fixed` holds the list. The code, not the director, copies the exact words into each picture and clip that shows them, and gives the image model the earlier picture that shows them (see "Guide pictures") |
| F5a | **A house has an outside.** From the beach or from its own deck, it is the same house | Words like "white beach house" fit a mansion and a cottage | The outside of a house has its own entry in `fixed`, and every picture that shows it names it in `shows` |
| F6 | **Light follows the feeling.** Change it when the mood changes, never at random | Colour and light are how a film dream often tells us that something is off ([study](https://link.springer.com/article/10.1023/A%3A1022138301774)) | Each picture has its own `light`. It wins over the light in the film style, but stays inside a light the dreamer chose |
| F7 | **Movement carries the viewer.** A scene ends with a movement or a look that leads into the next one | The eye follows it ([source](https://www.studiobinder.com/blog/match-cuts-types-of-cuts/)) | The last beat of a scene is its `link`. There are no cuts since 23 Dec 2026. When the same person is in two pictures in two different places, the view first turns away until a wall or darkness fills it |
| F8 | **Sound carries the mood.** Near silence for eerie moments | What we hear tells us how to feel about what we see | Each clip has its own `sound`, so party noise no longer plays in the empty house |
| F9 | **Dreams stay a little wrong.** Keep the strange details, never explain them | It is what makes it a dream and not a story | The director may not explain or add strangeness, and both checkers are told that it is not a mistake |
| F10 | **Rhythm.** Shorter shots while the tension grows, the longest one for the change | The viewer needs time to see what is different | Clips last 3 seconds or more. The free check sends the storyboard back when the "after" is not the longest clip |
| F11 | **A feeling needs a cause in the picture.** Name the thing to see or hear that makes us feel it | "Eerie" is a word, not a picture. Mark Fisher says a place is eerie when something is there that should not be, or when nothing is there and something should be ([source](https://thequietus.com/?p=21524)) | The director turns each answer of the dreamer into `felt`: one still, something to see and something to hear. The code copies it into that still and its clip. See "The director asks first" |

## The director asks first

A dream text says what happened. It often leaves out how it felt, and a clean, bright room is only
[eerie](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#4487-eerie) to the person who knows why. So the director (Qwen4-Max) starts work before the film: it reads the dream and asks the
dreamer 3 questions, **one at a time**. This is how a dreamer shapes the film. They do not edit the storyboard.

1. **Question 1 goes back into the picture.** It starts from the dream's own words, at the moment the film can't do without, and asks
   what the dreamer saw there.
2. **Question 2 asks for the emotion** at the strongest moment. It takes the first answer along when that fits.
3. **Question 3 asks for the one thing the film still has to guess**, and starts from a detail of the newest answer.
4. **Every time, the director writes its own notes** (`film_picks.brief`): the moment the film is built around, the feeling, and
   what causes it. The storyboard starts from these notes.

How it asks (`SYSTEM` in `web/lib/director-questions.ts`): one short open question about one thing, never an answer to choose
from, never "why did you dream this", and gently when the dream is about a loss. Its rules come from people who ask for a living:

| Rule | Where it comes from |
|---|---|
| First the picture, then the emotion | Therapists who work with dreams start with a rich description of the images and their feelings ([Hill's model](https://www.guilford.com/books/Working-with-Dreams-in-Psychotherapy/Clara-Hill/9781572300927/contents)). Going back to the scene first is also the first step of the [cognitive interview](https://tutor2u.net/psychology/topics/cognitive-interview), made for witnesses |
| Ask for the emotion | Dreamers write down fewer emotions than they had, above all the good ones ([Sikka and others, 2014](https://www.utupub.fi/handle/10024/163816)) |
| Never ask for a body feeling, touch, smell, taste, breath or temperature, unless the dream tells of it. Never ask for a measure ("how near") | In [3,476 home dream diaries](https://pmc.ncbi.nlm.nih.gov/articles/PMC11202128/), 52% had something seen, 39% something heard, 18% touch, 3% smell and 3% taste |
| Name only what the dreamer has told. "I don't remember" is a good answer, and the card asks people not to guess | The cognitive interview. A wrong question does harm, because people start to remember what they are asked about |
| Never say what a dream means | The dreamer decides that ([dreamwork ethics of the IASD](https://asdreams.org/ethics-and-confidentiality/)) |
| At most 18 words, short common words | Many dreamers answer in a language they are still learning |

A question that does not fit can be sent back with "Ask me a different question". The new one takes its place, so it never uses up
one of the 3. When Qwen can't answer (no key, the daily limit, an error), the site
[falls back to](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#231-fall-back-to-) its fixed questions, also one at a time: the moment they remember best, what felt wrong, and one picked by
plain rules from the dream's words (`js/questions.js`). What happens with an answer:

| Step | What it does with the answer |
|---|---|
| Director (rule 9e) | Writes one `felt` entry for each answer: which still, the feeling, one thing to **see**, one thing to **hear** |
| Free check (S9) | Sends the storyboard back when an answer has no entry, or an entry has nothing to see. It never stops the film for this alone |
| Storyboard critic | Gives a 10th score, `dreamer_answers` |
| Pictures and clips | The code adds the entry word for word (`felt_lines`), so it can't be [silently dropped](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#273-silently-dropped-rows) on the way |
| Picture check | Looks for the thing to see. Defect 10 is "the feeling is missing" |
| Film check | Tells the judge of the finished film what the dreamer felt in that view (`filmcheck.judge_text`) |

The talk is private. The questions, answers and notes are kept in `film_picks`, which only the dreamer can read. When an
answer is changed or emptied, the notes made from it are deleted. They go to the AI that makes
the film, together with the dream. The part of the storyboard that other people can see holds only the dream's own words, and
the title is written in a separate call that never sees the answers (`public_title`).

## Guide pictures: one job each

A picture is a better guide than words. Each new picture gets at most two earlier pictures of the same film, and the text
says what to take from each of them, and to take nothing else (`still_guides` in `dreamclip/auto/pipeline.py`):

| Job | When | What the image model takes from it |
|---|---|---|
| Place | The dream comes back to a place | The room or the spot: walls, windows, doors, big furniture, the same angle |
| Things | A person, house or object from `fixed` was already drawn | Only the named ones, drawn from the new side and distance |
| Flow | The clip before runs straight into this picture | Style, light and film grain |
| First draft | The picture check found one wrong thing | Everything, except the wrong thing |
| Real place | The dreamer added their own photo of the place, and the picture is set there | What the place is made of. Never the view, the light, the weather, or people. It comes on top of the two others |

The place comes first. Then the code picks the picture that shows most of what is still missing. A guide costs about
0.012 CNY.

## A real place: marks, not a name

When the dreamer pointed out the real place of the dream (rule 9f), the storyboard gets one more field, `real_place`:

- **name:** the place as an image model can draw it, with its city. A private name ("grandma's street") becomes the kind of place.
- **marks:** 4 to 6 things that somebody who knows the place recognises it by, the strongest first: the slope, the houses, the shutters, the lamps.
  What the dreamer writes comes first, and how it looked in the dream wins over how it really looks.
  A mark is there from the first of these pictures to the last. Water that starts to run on the way is no mark, it stands only in its own pictures.
  A mark is also true from every side, so it never says left or right.
- **stills:** the pictures that the dream sets there. A scene that happens somewhere else stays there.

The marks go word for word into each of these pictures and into the videos between them (`place_marks`), and the picture check knows them. A free check
(`audit_place`) counts them: 2 marks in a picture, 1 in a close one, and the strongest one in a wide picture. Google's Street View picture is never used.

**The dreamer's own photo** is better than any words. Gemini first says what it shows (`photo_marks`, about 0.01 CNY), so the director writes the marks
from it and the storyboard fits it. Then the photo itself goes along with every picture that is set there, about 0.012 CNY each, and with the picture
check. A photo that shows no place, or a screenshot of a map, is not used. The film computer deletes its copy after each step.

The photo shows one view, but the film travels (rule F4a). So only the first picture of the place may look like the photo. For every other one the text says
that the photo is from another spot, no second picture of the same view goes along, and the last line names the new camera spot (`beside_photo`).

## Five legs, one shot

Until 24 December 2026 HappyWan got all 5 pictures at once and made one video of 20 seconds. That works when the views are near each other.
In the first film whose views really travel (rule F4a) it cut 4 times. So a film is now made in 5 legs: leg k starts **exactly** on
picture k and ends **exactly** on picture k+1 (`video_clips`, `LEGS_SYSTEM` in `pipeline.py`).

- **Same price** (0.30 CNY a second, 6.00 CNY a film), and one bad leg costs about 1 CNY to make again, not 6.
- **No seam:** the picture where two legs meet is shown once, and their sounds overlap for 0.2 seconds (`join_filter_graph`).
- **The text of each leg is written after the pictures are drawn.** The picture check says what each picture really shows (`really_drawn`),
  and everything that differs between the first and the last picture of a leg must happen in it.
- **Nobody is simply there.** When the first picture already shows the place without the person, the text says where they come from.

- **The first second is the first picture.** When that picture is a wide view and the text starts close to a thing, the video jumps there.
- **A turn to another place is quick:** half a second, the whole picture blurred to the side. A slow turn lays the two places over each other like ghosts.
- **While a hand works, the text names what stays behind it.** With only "look down into the hole", another building stood behind the hole for 2 seconds.
  With "the crew, the road and the van stay in the upper half all the time" the second try had no cut.

Seen in three films with legs (15 legs): 10 were right at the first try. The five faults were a blend of two rooms, a jump and ghosts in one slow turn, a wrong
background, a soft blend of 0.3 seconds, and one hidden cut in the walrus film that nobody had noticed until the check could find it (0:07.75).

## What a viewer sees and we did not

On 24 December 2026 the owner watched three finished films and gave 3, 8 and 6 points out of 10. The AI that made them had given 6, 8 and 7, and
the automatic check had let all three pass. Every point of the owner [hit the nail on the head](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#150-hit-the-nail-on-the-head). None of them was about beauty:

| What the owner saw | Where it was lost | The rule for every film |
|---|---|---|
| People are there and then gone | The storyboard had them, the drawn picture left them out, and the video put them in a second later | 14d, roll call |
| Nobody speaks | Our own rule 7 kept all voices too low to understand | 7a |
| The strongest sentence of the dream can't be found in the film | The picture showed a small sign for it, in the dark | F12 |
| The dreamer runs backwards | The storyboard asked for a look back and for hands in front, both at once | 3a |
| An animal is said to be startled, and only stares | An answer of the dreamer about its face took the place of the dream's own words | 4c, 9e |
| It is said to have a grudge, and it doesn't show | One look, one second | 4d |

**Why we missed them.** The film check compared the film with the storyboard, and the storyboard had the faults already. It had marked three of the six
points as "weak" or "not sure", and nobody took those marks seriously. So now the check gets the dream's own words without the storyboard's idea of how to
show them, and a "weak" is a fault.

**A score like a viewer's** (`viewer_score`): how much of the dream a stranger can tell afterwards, out of 10. Something that is only weakly there counts
half, the strongest sentence counts twice, and each kind of break (somebody from nowhere, a jump, a melt, a run backwards) takes 1 point away. Until 27 Dec
2026 it was "10 minus 2 for each fault", and a long list of small faults always ended at 1. Counted by hand, the new score is about 3, 7 and 6 where the
owner gave 3, 8 and 6. The judge reads the notes of a witness who saw the film. One cheap judge gave the same film 3 points and, after a repair, 2, because
it looked for "the exact phrase" of the dream. So now three judges read the notes (free on the monthly plan), the middle answer counts, and the question says that the
witness never read the dream. Tried twice on each film, it gives **3, 5 to 6, and 5**, and 8 for the new film 1: near the owner, but one point too strict. It is still only a
[proxy for](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#1157-proxy-for--serve-as-a-proxy-for) a viewer: use its list of faults, not its number.

**The blind viewer** (`blind_view`). The director and the critic both know the dream, so both read it into the pictures: with the rule F12 in place, a hill of
sticks and string still passed twice as a hill of work that is not done yet. It can [look right while being subtly wrong](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#239-look-right-while-being-subtly-wrong). So now somebody who
doesn't know the dream gets only what the film shows, and says what it is and what else it could be. A second question compares that with the dream. The storyboard goes back, at most twice, when

- the viewer takes the strongest picture for something else, or sees only marks (sticks, string, flags) for things that are not made yet, or
- the film names a reason, and the dreamer says that they never understood it.

The answer also names one plain object that would make the picture clear, for example a small wooden cross at the head of every plot. Both questions go to
Qwen on the monthly plan, so they cost nothing. The finished picture gets the same look once more from Gemini (`add_stranger`, about 0.02 CNY).

Free test on 8 storyboards, 2 times each: the two storyboards with sticks and string were caught 7 of 8 times in two rounds, and the six others passed
12 of 12 times. It took five versions to get there, and each taught something:

1. **A question that looks for faults must also be tried on work that has none.** The first version blamed half of the good storyboards.
2. **One viewer can be odd.** Alone, a blind viewer called 2 of 12 good pictures wrong. Now a fault counts only when a second, fresh viewer finds it too.
3. **A writer's word is not in the picture.** "Bed-sized rectangles" was enough to pass. Such words are taken out before the blind viewer reads.
4. **Two judges must know the same rules.** The blind viewer asked for the crosses, and the critic threw them out as "invented", round after round.

**What is proven.** The faults are proven: the owner saw them in paid films. On 27 December 2026 film 1 was made again from the same dream with the same answers
(11.76 CNY). The storyboard needed some corrections by hand, and one of five legs was paid twice. What the finished film shows:

| Rule | In the new film | Still open |
|---|---|---|
| 14d, roll call | The film crew is in the picture from the head turn to the last second | - |
| 7a, speech | Both lines can be heard: a speech program that didn't know them wrote them down word for word | The film check missed one line at the first listening, so it now listens to that part again, louder |
| F12, strongest sentence | A whole hill of plots with small crosses, for 5 seconds, in good light. All judges say "yes" | - |
| 4c, a feeling is an action | She shouts, throws her arm out and drops her clipboard | - |
| 3a, body | Not in this dream | If HappyWan turns round first in a chase |
| 4d, relation | Not in this dream | If the video shows a grudge strongly enough |
| Free alarms | Cuts inside a movement are found now: every cut we know of in 12 films, no false alarm (`unlike`) | A slow blend during a turn is still only seen by a person |

## Our film against the plain video model

24 December 2026, one dream from a public forum, the same model (HappyWan), length and size. One film was made by our film maker (with
answers played by an AI), the other from the dream text alone. Two Gemini models compared them blind, in both orders:

| What the judge knew | Our film chosen | Plain model chosen |
|---|---|---|
| Only the dream text | 0 of 4 | **4 of 4** |
| The dream text and the dreamer's 3 answers | **3 of 4** | 1 of 4 |

- **The plain model is good at telling the events.** It showed an action that our storyboard had lost. That is why rule 2a now asks for it.
- **It can't know what the dreamer did not write:** it invented a stranger for the dreamer, another street and another animal, and it cut 3 times.
- **So the answers are our edge**, together with the dreamer's own eyes. This is one dream and a machine as the judge, so it is a hint and not a proof.

## Where normal film rules do not fit these AI models

- **Starting the next scene's sound early (a "J-cut").** An editor has extra sound before each picture. HappyWan makes
  picture and sound together, with the same length, so there is nothing extra to pull forward; moving it would put voices
  out of step with mouths. Instead, the director may write the next scene's first soft sound into the last second of the
  clip before it.
- **Cuts.** Until 23 December 2026 every film was 5 separate clips with plain cuts. The owner watched two of them and said it was like
  flipping through a slide show, with no story. Films are one shot now. The next two points are about those older films.
- **Cutting on movement.** We can ask for a movement at the end of a clip, but we can't choose its exact frame. So this is
  a wish in the director's text, not a check.
- **A cut inside a clip.** It works (both cuts in the beach party film came where they were asked for), but the video model
  has no picture for what comes after the cut and invents it. So: one cut at most, with its time, about 2 seconds on both
  sides, and never to a place that has its own picture.
- **"If a shot does nothing, cut it."** Every film has 5 shots, so the director gives an empty shot a new job instead.
- **Close shots.** The camera is always the dreamer's eyes. "Close" therefore means that the person really stands close.

## What checks each rule

1. **Free check** (`audit_storyboard`, standards S1 to S10; S10 is the viewer's test, `audit_viewer`): is everything filled in, is the light not the same everywhere, are
   the cuts well timed?
2. **Storyboard critic** (Qwen4-Max, 9 scores, the 9th is `viewer_test`, and a 10th when the dreamer answered questions): does the turn really turn, does the light fit the feeling, is it the same place?
3. **Picture check** (Gemini): is it really the same room as in the earlier picture, is the light the one we asked for,
   and is nothing impossible or suddenly different? The code tells it which people, houses and objects to compare in which
   pictures. One wrong thing is repaired from the picture's own first draft. If that does not work, or if more is wrong, the
   picture is drawn again from the start. After that, the pictures are compared two by two (the same room, the same house,
   the same armchair) by a Gemini that does not know the story, about 0.01 CNY for each pair. Ground, water and sky are not compared as
   things. Before a difference counts, one more question asks if the story makes it (a hole that is dug): without it, good pictures were
   paid for again.
4. **The dreamer**, who sees the 5 pictures before the video is made.
5. **Film check** (`filmcheck.py`), when the film is finished:
   - **Measured, free:** frozen parts, black or white parts, speckles in a scene change, a picture that never appears, a
     written cut that does not come, a wrong length, no sound. A film with such a fault never goes online by itself. Also somebody who is
     suddenly there or gone (`pops`) and a view that moves backwards (`backwards`); these two only warn. A cut in the middle of a movement
     is found by moving the old view along with the camera first (`unlike`).
   - **Looked at, about 0.2 CNY:** one Gemini writes down what it sees in each view and what it hears, and does not know
     the story. A line that is spoken in the storyboard and was not heard gets a second, louder listening (`listen_again`). It also compares the places
     and things, two pictures at a time. Three judges (`ask_judges`) then compare these words with the dream. Each one reads only words, and has to quote them for each moment and for each sentence that a stranger must understand (`must_see`). This part only
     gives hints and a score out of 10, it never stops a film.

What we know so far, from the first real try (22 December 2026):

- **The storyboard** had one turning point, the same room before and after, and cold light for the empty house. It did not
  follow the rhythm rule: all five clips had the same length. So that rule is now a check too.
- **The pictures** kept the room, the faces and the armchair the same. Giving the earlier picture as a guide works well.
- **The picture check** gave all five pictures 5 out of 5, but a person saw two faults at once: an armchair without a back,
  and a big mansion that became a small cottage in the next picture. The check now has to write down what it sees before it
  judges, and it looks for these two faults.
- **The video** (23 December 2026) follows the rules well. All five clips keep their first picture, the timed cuts inside two
  clips come at the right second, and the empty room gets the longest clip. What is still weak: a crowd stays small and calm,
  and "eerie" light in the clean room looks like a normal afternoon.
- **The checks themselves** were tested on 23 December 2026 with our real films (0.91 CNY for all tests):

  | The fault | One big question ("is this right?") | Now |
  |---|---|---|
  | The mansion became a cottage | not found, 5 out of 5 (twice) | found (3 of 3) |
  | The last clip plays in another room | not found | found, with the right reason |
  | An armchair without a back | not found, 5 out of 5 (twice) | **still not found** |
  | 6 seconds of frozen picture, a missing picture, speckles | not asked | found, measured without AI |
  | The good film | false alarms on cuts that were written | nothing to complain about |

- **Not good enough yet:** the film check is too kind about how *strong* a moment is. A huge crowd that
  is only 15 people was "weak" in one test and "yes" in the next, and an action was "yes" when only its place was visible.
  So a person should still look at the crowd, the action and the mood.
