# Spotify: Favourite songs

Richard's public playlist, in Spotify's own embedded player, loaded only when a visitor asks for it. It is on the Fun page (`/fun/#songs`, the Favourite songs chapter) and, through the homepage's music chip, on the homepage (`workspace/home`, which reads the same config).

## Files

| File | Ships at | What it does |
| --- | --- | --- |
| `config.mjs` | `/spotify/config.mjs` | `PLAYLIST_ID`, `EMBED_URL` and `PLAYLIST_URL`. It is the one place the site names the playlist. The addresses are written out in full. |
| `widget.js` | `/spotify/widget.js` | Wires every `[data-spotify]` placeholder. Imports `EMBED_URL` from `./config.mjs`. No dependencies. |
| `widget.css` | `/spotify/widget.css` | The card, the buttons and the player's size, on the instrument look's tokens. |
| `card.mjs` | (build time only) | `spotifyCard({ id, size })`: the placeholder's markup and the plain link under it. `site/pages.mjs` puts it in Fun's chapter. |
| `build.mjs` | | `buildSpotify(output)` copies the three shipped files. `tools/build.mjs` calls it. |

The tests are in `tests/spotify.test.mjs`, because `npm test` already runs `tests/*.test.mjs`. If they move to `workspace/spotify/tests/`, add that folder to the `test` script in `package.json`.

## How it behaves

- Before the press, nothing comes from Spotify: no iframe, no script, no image, no preconnect. The placeholder's markup names no Spotify address. Only the plain link names one.
- "Load player" ships with the `hidden` attribute. `widget.js` shows it. Without JavaScript, the button stays hidden, a `<noscript>` line points to the link, and "Open playlist in Spotify ↗" works.
- On a press, the iframe goes into the card's slot: 352px tall (`data-spotify="full"`, with the track list) or 152px (`"compact"`), full width, no border, `color-scheme: light` (`widget.css`: if Spotify's page declares no colour scheme, the two match and the frame stays transparent at its rounded corners). Focus moves to the player. "Hide player" removes the iframe, which stops playback, and gives focus back to "Load player".
- The iframe's attributes come from `playerAttributes()` and are always these: `src` (the config's embed address), `title="Spotify playlist: Richard's favourite songs"`, `width="100%"`, `height`, `loading="lazy"`, `allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"` and `referrerpolicy="strict-origin-when-cross-origin"`.
- The widget makes no request of its own, sets no cookie and stores nothing. Once it is loaded, the player is Spotify's page, under Spotify's terms (`THIRD_PARTY.md`).

## The contract with the homepage

`workspace/home` uses the same three constants: its `content.mjs` imports this file into `homeContent().spotify`, so there are no copies, and a change here makes the homepage's release stale until `npm run home` is run again. The homepage's card (`MusicChip.vue`) makes its iframe only on "Load player", with the same attributes (152px, or 352px with "Show tracks"), and has the same note as Fun's card, which describes its "Load player". Once the app runs, its "Music" chip is a button with no address (so pressing it never points the browser at Spotify); hiding the card keeps a loaded player playing, and its Close button removes it. Both players have the plain link "Open playlist in Spotify" under them. On Fun it carries the site's new-tab mark (↗ and "(opens in a new tab)", from `link()`); on the homepage it is a same-tab link like the homepage's other links, and without JavaScript the homepage's "Music" chip is itself the plain link (its accessible name is "Music: open playlist in Spotify"; its visible text stays "Music"). `tests/spotify.test.mjs` checks that the two agree: the constants, the words and the note, the iframe's title, allow list, referrer policy and heights, and the released chip and bundle.

## Changing the playlist

Edit `config.mjs` only. From a share link (the playlist's address followed by a query of its own), copy the 22-character id and nothing else. The share link's own parameters (`si`, `pt`) identify who shared it and must never be published. Keep the embed's query as it is (`?utm_source=generator&theme=0`). `tools/verify.mjs` fails the build if any of this changes shape.

## What is checked, and where

That the iframe is made only when "Load player" is pressed is a matter of timing, which a file check cannot see: `tests/spotify.test.mjs` drives `widget.js` on its own markup, and `workspace/home/tests/music-chip.test.mjs` checks that the homepage's iframe is in the `v-else` of "Load player". `tools/verify.mjs` holds the shape around it, so that nothing else can reach Spotify. Spotify is the one other host a page may reach, and only for this player:

- The config has a 22-character id, the embed address with exactly `?utm_source=generator&theme=0`, and the playlist address with no query. The shipped `spotify/config.mjs` is the source file, byte for byte.
- Only `spotify/widget.js` may import the config: no other module, and no page, can load it. The widget's one import is `./config.mjs`; it creates only its iframe and buttons, sets one `src` (the config's `EMBED_URL`), and makes no request of its own (no `fetch`, image, script, link, dynamic `import()`, or address set by property).
- In code, only `spotify/config.mjs` and the homepage's bundle (`_home/`) may write the two addresses, as whole strings, and the bundle only as its content's `embedUrl` and `playlistUrl`. Nothing may name any other Spotify address, except an `href` in data (a link the visitor follows, such as a palette entry). Comments in hand-written code may name it. On the instrument pages, the config's two addresses are the second exception to "nothing the look runs names another host". Daily's Supabase origin is the first.
- Built HTML, read as the browser reads it (character references decoded), names Spotify only in a plain link: `https://open.spotify.com/...` or `https://www.spotify.com/...` (its privacy policy, say), with no query; a fragment is fine. A Spotify iframe, `<link>` (preconnect, preload, stylesheet), script or image fails the build, and so does one in the blog's feed. A share link's `si` or `pt` fails on any Spotify address, and in the widget, the config and the bundle as any string that starts such a parameter. Spotify in a stylesheet, a data file or another text file (an SVG, a web manifest, a source map) fails too.
- Only `spotify/widget.js` and the homepage's bundle may make an iframe; an inline script that makes one fails.
- A page loads `/spotify/widget.js` (with or without a `?v=` query) exactly when it has a placeholder.
- A page with the player and a Content-Security-Policy must allow frames from `https://open.spotify.com` (or a path of it the embed is under, such as `/embed/`) and nowhere else. A page without the player must not allow frames from Spotify, nor from any host (`*`, a bare scheme, a wildcard host, or no frame directive at all). Today no page with the player has a policy; Gym and HQ have one.
