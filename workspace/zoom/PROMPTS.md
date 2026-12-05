# Prompts for "Richard, All the Way Down"

Eight paintings for the infinite-zoom piece, written for GPT-Image-2.6 following
OpenAI's image prompting guide (labelled sections, numbered reference roles,
visible details, explicit constraints, one character sheet reused across scenes).

## Settings for every request

| Setting | Value |
|---|---|
| model | `gpt-image-2.6-sunburst` |
| endpoint | image edit (`client.images.edit`), because every request carries reference images |
| size | `1536x1024` (3:2 landscape) |
| quality | `high` |
| complexity | leave at the default (`high`) |
| background | `opaque` |
| output_format | `png` |

Do not send `input_fidelity`.

## Order of work

1. **Step A: the cast sheet.** One image that fixes how the three people look. Check it before anything else.
2. **Step B: the eight scenes.** Each request = the SHARED BLOCK + one SCENE BLOCK, with the same reference images attached every time.
3. **Step C: the centre close-ups.** One extra image per scene so the zoom stays sharp.

Generate two or three versions of each and keep the best. Fix problems with a
short follow-up edit ("Change only X. Keep everything else unchanged."), not by
rewriting the whole prompt.

## Reference images to attach (same order every time)

- **Image 1:** your style sheet (`style-sheet.webp`). Role: drawing style, and how Richard looks.
- **Image 2:** your front photo (`face.jpg`). Role: Richard's real face, for likeness only.
- **Image 3:** the necklace design (`necklace.webp`). Role: the pendant.
- **Image 4:** the cast sheet from Step A (from Step B onwards). Role: how Dad, Mom and the cubs look.

---

## Step A: cast sheet

Attach images 1, 2 and 3.

```text
Create a character reference sheet for an illustrated story, in exactly the drawing style of image 1.

REFERENCE ROLES
- Image 1: the style to match (anime key-art illustration: clean dark-plum line art, soft cel shading with painted transitions, visible dry-brush texture, deep violet brushed background) and the design of the main character, Richard.
- Image 2: a photo of the real Richard. Use it only to make the illustrated Richard's face resemble him more closely: his face shape, straight brows, eye shape, nose and mouth. Keep him stylised and good-looking in the style of image 1. Do not paste or trace the photo.
- Image 3: his necklace. A silver pendant: a horned dragon coiled over an infinity loop, a small moon-pearl in the centre, a four-point star below.

LAYOUT
One landscape sheet on the violet brushed background, three people standing side by side, full body visible, feet included, with a head close-up above each, and two bear cubs at the right.

RICHARD (centre)
18 years old, 183 cm, the tallest of the three, slim. Tousled wavy black hair with a layered fringe, as in image 1. Pale sage-green zip jacket with a stand collar, dark navy wide-leg trousers, white sneakers. The silver dragon pendant from image 3 on a fine chain, worn outside the jacket. Draw his head twice: once without glasses, once with round thin black wire glasses.

DAD (left)
His father, about 50, 175 cm, slim and handsome, clearly related to Richard: a slightly long face like his. Short neat straight black hair. Thin rectangular glasses. A teal overshirt open over a cream tee, dark trousers. A warm, proud smile, looking towards Richard.

MOM (right)
His mother, about 48, 168 cm, elegant and beautiful, with a rounder, softer face. Straight black hair in a chin-length bob with a fringe. Thin round-oval glasses. A rust-orange long coat over a cream turtleneck, dark trousers. A big loving smile, looking towards Richard.

POLAR BEAR CUBS (far right)
Two polar bear cubs, very fluffy and cute: round heads, small ROUND ears, a short bear muzzle with a black nose, dark button eyes, thick white fur drawn in soft pointed tufts, a very short tail. One sitting, one reaching up with a paw. They are bears, not dogs or foxes: no pointed ears, no long bushy tail.

CONSTRAINTS
- Height order must read clearly: Richard tallest, Dad a little shorter, Mom shortest.
- The three faces must be clearly three different people.
- Same line weight, shading and brush texture as image 1 across the whole sheet.
- No text, no labels, no numbers, no logos, no watermark.
```

---

## Step B: the SHARED BLOCK

Paste this at the top of every scene prompt. Attach images 1, 2, 3 and 4.

```text
Create one painting from a series. Every painting in the series must look like it was made by the same illustrator.

REFERENCE ROLES
- Image 1: the drawing style to match exactly, and the design of the main character, Richard.
- Image 2: a photo of the real Richard, for likeness of his face only. Keep him stylised as in image 1.
- Image 3: his necklace pendant.
- Image 4: the cast sheet. Use it for how Richard, his Dad, his Mom and the polar bear cubs look. Do not redesign anyone.

STYLE
Anime key-art illustration with a painterly finish: clean, confident dark-plum line art, soft two-to-three-tone cel shading with painted transitions, visible dry-brush texture in clothing, sky and backgrounds. Rich saturated colour: deep indigo and violet shadows, cyan-green aurora light, warm orange and gold lamps. Cinematic composition with clear depth: a foreground element, the people, and a far background. Lively, warm and fun; full of small things to discover.

RICHARD (the main character in every painting)
18 years old, 183 cm, slim. Tousled wavy black hair with a layered fringe. A slender face with a gentle confident expression. He ALWAYS wears his silver dragon-and-infinity pendant (image 3) on a fine chain, visible outside his clothes. He must be the first thing the eye lands on.

THE DOOR (most important layout rule)
Each painting has one object, named below, placed at the EXACT CENTRE of the image, facing the viewer straight on, not tilted and not in perspective. Its opening is about one fifth of the image width. Paint its rim or frame with care and detail. Fill the inside of the opening with a single flat, empty, deep indigo colour (#1b1a33): no picture, no reflection, no highlight, no objects crossing it. Nothing may overlap the opening. Keep the main character beside or around the centre, never covering it.

CONSTRAINTS FOR EVERY PAINTING
- Landscape 3:2. The whole frame is filled edge to edge; no border, no vignette frame.
- No text, letters, numerals, logos, brand marks, watermarks or signatures anywhere. Screens show only abstract charts and shapes.
- Natural hands with five fingers. No extra limbs. No duplicated people.
- Same faces, proportions and outfits as image 4 for the family. Do not redesign the characters.
```

---

## Step B: the eight SCENE BLOCKS

### Scene 1: Finland

```text
SCENE 1: A FAMILY SELFIE UNDER THE NORTHERN LIGHTS, FINNISH LAPLAND, NIGHT

Composition: the picture IS the selfie, seen from the phone's point of view. Three people close together, framed from the waist up, in the lower two thirds of the image. Richard is in the middle and tallest, his right arm stretched towards the viewer and slightly up, as if holding the phone that takes this picture; his hand and forearm are large and foreshortened in the lower left corner.

Richard: no glasses, a huge open laugh, head tilted. A sage-green ski parka with a cream fleece collar, the silver pendant outside it, a knitted orange hat pushed back so his fringe shows. His MIRRORED SKI GOGGLES are pushed up on his forehead, on the front of the hat.

THE DOOR: the single wide lens of the ski goggles on his forehead. It sits at the exact centre of the image, facing straight at the viewer, about one fifth of the image width, with a detailed white and iridescent frame and strap. The lens is the flat indigo fill.

Dad (on Richard's left) and Mom (on his right), as in image 4 but in winter clothes: Dad in a mustard knitted hat and dark parka, Mom in a red-and-white knitted hat with a pompom and a plum coat. Both wear their glasses, lean their heads in against Richard, laugh, and have an arm round him. They clearly adore him.

Polar bears: Mom holds one fluffy polar bear cub in her arms; it looks at the camera. A second cub sits in the snow at the left, reaching a paw up at a ski pole. Far back on the snow, small, the mother polar bear walks and watches.

Setting: deep snow, snow-loaded spruce trees framing both edges, a small log cabin with warm lit windows far back on the left, three pairs of bright skis and poles planted upright in the snow. Overhead, huge curtains of cyan-green aurora with violet upper fringes fill the sky, with stars. Aurora light rims their hats and shoulders in green; the cabin gives one small warm glow.

Hidden details: one curl of the aurora in the upper left is shaped faintly like a Chinese dragon. A skewer of seven grilled pieces is stuck upright in the snow like a tiny flag.
```

### Scene 2: Shanghai

```text
SCENE 2: RIDING A DRAGON OVER SHANGHAI, NIGHT, MYTHIC

Composition: a wide aerial night view. A long Chinese dragon (a 龙: serpentine body, deer-like antlers, flowing whiskers and mane, four clawed legs, scales in jade green and gold, no wings) flies in a great S-curve across the frame from the lower left towards the upper right. Richard rides on its neck, seen from the front three-quarter, full body visible.

Richard: no glasses, relaxed and delighted, one hand holding a horn, the other holding a skewer of six grilled pieces up to his mouth, mid-bite. Sage-green zip jacket flapping open in the wind over a white tee, dark trousers, white sneakers, the silver pendant swinging on its chain.

THE DOOR: the dragon's pearl (龙珠), a glowing sphere held in the dragon's front claw. It sits at the exact centre of the image, a perfect circle about one fifth of the image width, with a rim of soft golden flame and light. The inside of the pearl is the flat indigo fill.

Setting below: the Huangpu river curving through the frame with long broken reflections. On the far bank the Oriental Pearl Tower (three splayed legs, tall columns, large pink-lit spheres, long antenna) and the Lujiazui towers. On the near bank the Bund: a row of grand old stone buildings in warm lamp light, one with a square clock tower, one with a low dome. Small boats with lanterns. Thin night clouds the dragon weaves through. Deep indigo sky with stars.

Hidden details: a tiny polar bear plush is strapped to Richard's backpack. On the Bund promenade, two very small figures with glasses (his Dad and Mom) wave up at him. A street vendor's cart with a small grill glows on the promenade.
```

### Scene 3: the desk

```text
SCENE 3: TRAINING A MODEL AT HIS DESK, 2 A.M.

Composition: a cosy bedroom desk at night, seen from slightly behind and to the side of Richard, so we see his face in three-quarter view lit by the screens and the desk in front of him.

Richard: WEARING his round thin black wire glasses, focused with a small satisfied smile, chin resting on one hand, the other hand on the keyboard. A cream fleece jacket over a white tee, the silver pendant outside it.

THE DOOR: the screen of the open laptop in the middle of the desk. The screen sits at the exact centre of the image, facing the viewer straight on, a rounded rectangle about one fifth of the image width, with a thin dark bezel and a small play-button triangle shape below it (no text). The screen is the flat indigo fill.

Setting: two larger monitors left and right of the laptop glow with abstract falling loss curves and coloured scatter plots (no text or numbers). A brass armillary sphere on the desk. A warm desk lamp. A steaming cup of instant noodles with chopsticks. Sticky notes with only abstract squiggles. A window behind with a dark city and a sliver of moon. Books stacked on the floor. Warm lamp gold against cool screen blue and violet shadows.

Hidden details: a small polar bear plush sits against the left monitor. A framed photo of two people with glasses (Dad and Mom) stands by the lamp. A small dragon sticker (shape only) is on the laptop lid edge. A skewer with five grilled pieces rests across a plate beside the noodles.
```

### Scene 4: Chapel Hill

```text
SCENE 4: LEADING A DISCUSSION, CHAPEL HILL, AUTUMN AFTERNOON

Composition: a bright seminar room. Richard stands at a whiteboard on the left third, turned towards a table of six students who lean in, listening, laughing and raising hands. Full bodies visible for Richard and the nearest students.

Richard: WEARING his round thin black wire glasses, confident and animated, one arm pointing at the board with a marker, the other hand open towards the group. Sage-green zip jacket, dark trousers, white sneakers, the silver pendant outside the jacket.

THE DOOR: a classroom globe (地球仪) standing on the table. It sits at the exact centre of the image, a perfect circle facing the viewer, about one fifth of the image width, on a brass stand with a meridian arc. The globe's sphere is the flat indigo fill.

Setting: the whiteboard is covered in logic symbols, arrows, trees and graphs drawn as abstract marks (no readable words or numbers). Tall windows show a blue sky, red and gold autumn trees, and a small white domed rotunda with columns (the Old Well) on a brick path. Sunlight falls across the table. Daylight palette: Carolina blue, warm wood, autumn orange.

Hidden details: one student has a small polar bear keychain on a backpack. Through the window, two small figures with glasses (Dad and Mom) walk on the brick path. A dragon kite is caught in a tree outside. A skewer with four grilled pieces lies on a napkin on the table.
```

### Scene 5: San Francisco

```text
SCENE 5: SAN FRANCISCO, GOLDEN HOUR

Composition: Richard stands on a hilltop lookout in the foreground, framed from the knees up, slightly left of centre, turned three-quarters towards the viewer. Behind him the Golden Gate Bridge spans the frame, its red towers rising out of gold-lit fog, with the bay and the hills beyond.

Richard: no glasses, a wide easy smile, wind in his hair. Sage-green zip jacket, a backpack on one shoulder, the silver pendant outside the jacket. His right hand holds his phone up towards the viewer at chest height, showing us the screen.

THE DOOR: the screen of the phone in his hand. It sits at the exact centre of the image, facing the viewer straight on, an upright rounded rectangle about one eighth of the image width and one third of the image height, with a thin dark bezel. The screen is the flat indigo fill. His fingers grip the phone's edges naturally and do not cross the screen.

Setting: golden late-afternoon light, long shadows, fog pouring through the bridge. A cable car climbs a steep street on the right. Rows of painted houses step down the hill. Gulls. Warm gold and orange against cool blue shadow.

Hidden details: a cloud over the bridge is shaped like a polar bear. A dragon kite flies above the bay. A sticker of two smiling faces with glasses (Dad and Mom) is on the back of his backpack strap. A skewer with three grilled pieces sticks out of the backpack's side pocket.
```

### Scene 6: the garage

```text
SCENE 6: BUILDING HIS STARTUP IN A GARAGE, NIGHT

Composition: the inside of a cluttered garage workshop. Richard sits on a stool at a long workbench, seen from the side and slightly behind, turned to grin at the viewer over his shoulder. A very large monitor stands in the middle of the bench.

Richard: WEARING his round thin black wire glasses, excited, sleeves pushed up, one hand on a keyboard. Sage-green zip jacket tied round his waist, white tee, the silver pendant visible.

On the big monitor: a busy swarm of dozens of tiny round cartoon agents (simple little helper figures with dots for eyes) working together: carrying blocks, passing glowing notes, climbing ladders between floating panels, all joined by thin glowing lines to one shared glowing core. No text or numbers. ONE of the tiny agents, at the centre of the screen, looks like Richard: black tousled hair, round glasses and a tiny silver pendant, sitting at its own tiny desk.

THE DOOR: the tiny desk monitor of the agent that looks like Richard. It sits at the exact centre of the image, facing the viewer straight on, a rounded rectangle about one fifth of the image width, with a simple glowing frame; the Richard-agent sits just below it looking up at it. The inside is the flat indigo fill.

Setting: the garage door half open to a night street. Shelves of tools, cables, three open laptops, a whiteboard with an abstract diagram of one circle joined to many small circles and one big circle (no words). Pizza boxes, a bicycle, string lights. Warm work lamps against blue screen light.

Hidden details: a polar bear sticker (shape only) on one laptop lid. A video-call window on a side laptop shows two small faces with glasses (Dad and Mom) waving. A paper dragon hangs from the string lights. An empty instant-noodle cup with chopsticks. A skewer with two grilled pieces rests on a plate.
```

### Scene 7: the lab

```text
SCENE 7: LEADING AN ENGINEERING LAB

Composition: a modern research and engineering lab, bright and busy. Richard stands at the head of a large workbench in the left-centre, full body visible, addressing a team of seven engineers who gather round, some holding tablets, one adjusting a robot arm, one soldering, two laughing.

Richard: WEARING his round thin black wire glasses, calm and in charge, one hand resting on a prototype device on the bench, the other gesturing towards the wall display. Sage-green zip jacket open over a white tee, dark trousers, white sneakers, the silver pendant visible.

THE DOOR: a large wall display behind the bench. It sits at the exact centre of the image, facing the viewer straight on, a rounded rectangle about one fifth of the image width, with a slim metal frame, and a glowing green forecast curve rising along its bottom and right edges just outside the opening. The inside is the flat indigo fill.

Setting: racks of machines with small blinking lights, a robot arm, a light table with image plates and a brass loupe, 3D printers, a pin-board wall of abstract charts and photos (no text). Glass walls with a night city beyond. Clean white and steel with cyan-green screen light and warm task lamps.

Hidden details: a small polar bear plush sits on top of a machine rack. A framed photo of Dad and Mom is on a shelf. The robot arm's end has a tiny dragon-head clip. A skewer with one grilled piece left sits in a mug of pens.
```

### Scene 8: the trading floor

```text
SCENE 8: WINNING BIG ON THE TRADING FLOOR, NIGHT

Composition: a hedge-fund trading floor seen from a low angle. Richard is in mid-air in the left third, full body visible, feet off the ground, jumping above his rolling desk chair.

Richard: no glasses. Body arched back, both fists thrown high, knees tucked, head back in a shout of pure joy. White shirt with rolled sleeves, a loosened aurora-green tie flying sideways, dark trousers, the silver pendant flung up on its chain and catching the light.

THE DOOR: a snow globe paperweight on the nearest desk. It sits at the exact centre of the image, facing the viewer, a perfect glass circle about one fifth of the image width, on a small dark wooden base, with a thin bright rim. The inside of the glass is the flat indigo fill (no snow scene, no highlight across it).

Around him: eight colleagues of different ages and looks celebrate: arms up, two hugging, one standing on a desk, one staring at a screen with an open mouth. Papers fly through the air, his chair rolls away backwards, a coffee cup tips over. Rows of monitors all glow GREEN with rising abstract charts and candlesticks (no text or numbers). A wall of screens at the back. Tall windows with a night city. Warm desk lamps against green screen light and indigo night.

Hidden details: a small polar bear plush sits on top of a monitor on the right. A framed photo of Dad and Mom stands on the desk on the left. A green dragon figurine stands beside the snow globe. One screen at the back shows a tiny cartoon street vendor holding skewers. A bare wooden skewer stick stands in a pen cup.
```

---

## Step C: centre close-ups (one per scene)

The zoom dives into the middle of each painting, so the middle needs more
detail than one 1536-pixel image holds. For each finished scene: crop the
central third of the image (the middle 512 x 341 pixels), enlarge that crop to
1536 x 1024, attach it as image 1 with the full scene as image 2, and send:

```text
Image 1 is an enlarged crop of the centre of the painting in image 2. Repaint image 1 at full detail and sharpness in exactly the same style, so it looks like a close-up painted by the same illustrator.

Keep the layout, shapes, colours, positions and every object exactly where they are. Keep the door object's opening at the exact centre, the same size and shape, filled with the same flat deep indigo (#1b1a33).

Add only finer detail: cleaner line art, brush texture, fabric folds, hair strands, small reflections on rims and frames.

Do not move, add or remove anything. Do not change faces or expressions. No text, numerals, logos or watermarks.
```

I can do the cropping, enlarging and file naming for you once the eight scenes exist.

---

## Checking each result

- Is the door dead centre, facing straight at you, with a clean flat indigo fill and nothing crossing it?
- Does Richard look like the cast sheet, with the pendant showing?
- Glasses: on in scenes 3, 4, 6 and 7; off in scenes 1, 2, 5 and 8.
- Scene 1: Richard tallest, then Dad, then Mom; the cubs are bears, not dogs or foxes.
- Any text, numbers or logos? Regenerate or remove with a follow-up edit.
- Hands: five fingers, natural grips.
- Hidden details present: the polar bear, the dragon, Dad and Mom, and the skewer count (7, 6, 5, 4, 3, 2, 1, bare stick).

## Where to put the files

Save the chosen images as `scene-1.png` to `scene-8.png` (and the close-ups as
`scene-1-centre.png` and so on) in `workspace/home/_dev/zoom/generated/`.

---

## Round 2: what to generate next

Status after the first batch: scenes 1, 4, 6 and 8 are accepted. Scene 3 needs
one edit. Scenes 2, 5 and 7 are still needed as full scenes.

### Fix for scene 8 (edit; attach scene 8 as image 1)

```text
Change only the young man in the pale green jacket who is being hugged in the middle of the picture, right of the woman in the orange coat. He looks like a second copy of the main character. Make him a clearly different colleague: short brown hair, a navy sweater, a different face. Keep his pose, the hug, and the man hugging him exactly as they are.

Do not change anything else: the jumping main character on the left, every other person, the snow globe and its flat dark fill, the desk, the screens, the lighting, the composition and the style all stay exactly the same. No text, numerals, logos or watermarks.
```

### Fix for scene 3 (edit; attach scene 3 as image 1, the cast sheet as image 2)

```text
Extend this picture to the left and slightly upward so the main character is fully in frame: his whole head with tousled black hair, both shoulders and his back are visible, seated at the desk. Keep his face, round wire glasses, cream fleece and pose as they are. Add his silver dragon-and-infinity pendant on a fine chain, visible on his chest. Add a small framed photo of his parents (two smiling people with glasses, as in image 2) on the desk beside the lamp.

Keep the laptop exactly as it is, its screen the same flat dark fill, now a little smaller in the frame because the view is wider. Keep the two monitors, the polar bear plush, the brass armillary, the noodle cup, the plate with the skewer of five pieces, the lamp, the window and the style unchanged. No text, numerals, logos or watermarks.
```

### Scenes 2, 5 and 7

Use the SHARED BLOCK plus the scene block above for each. Two additions that
address what went wrong in the first tries:

Add to scene 2:

```text
The door is the dragon's PEARL: a plain glowing sphere with a soft golden flame rim, held in the dragon's claw. It is not the necklace. Do not draw the pendant's infinity loop, star or silver dragon head around the pearl. The pendant appears only once, small, on the chain round Richard's neck. Show Richard's whole body and his head; do not crop his face.
```

Add to scene 7:

```text
Richard is STANDING and leading, full body visible, wearing his round thin black wire glasses and his pale sage-green zip jacket (not a grey hoodie), the silver pendant visible. The wall display (the door) is fully inside the frame with space above it. The skewer in the mug of pens has exactly ONE grilled piece left.
```

### Centre close-ups (Step C), replacing the first tries

The first close-ups were framed by the model, so they do not line up with their
scenes. Use the exact crops in
`workspace/home/_dev/zoom/generated/centre-inputs/` instead: attach
`scene-N-centre-input.png` as image 1 and the full scene as image 2, and send
the Step C prompt unchanged. The crops are centred on each door, wherever it
sits, so the doors no longer need to be at the exact centre of a scene.
