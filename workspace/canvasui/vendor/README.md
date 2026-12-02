# Canvas UI, vendored

Two components from [Canvas UI](https://canvasui.dev/) by David Haz, used on the Research page as part of this website. They are loaded by `workspace/canvasui/adapter.js`, never directly.

| File | Component | Registry item | Upstream source file |
| --- | --- | --- | --- |
| `ripple.js` | Ripple (vanilla, WebGL 2) | https://canvasui.dev/r/ripple-vanilla.json | `components/canvasui/RippleVanilla.ts` (in the repository: `src/lib/Ripple/RippleVanilla.ts` plus its shared helpers, inlined by the registry) |
| `glass.js` | Glass (vanilla, WebGL 2) | https://canvasui.dev/r/glass-vanilla.json | `components/canvasui/GlassVanilla.ts` (in the repository: `src/lib/Glass/GlassVanilla.ts` plus its shared helpers) |

- Fetched: 2026-12-01 UTC, with `curl`, from the registry index https://canvasui.dev/r/registry.json (linked from https://canvasui.dev/llms.txt). The shadcn CLI was not used.
- Version: the registry carries no version. At the time of fetching, the upstream repository https://github.com/DavidHDev/canvas-ui was at commit `51a0c077cff39e0588bc124efe53c02007d5fd3c` (2026-11-26, "improve Blaze, Bubble, Cloth, Clouds"), package `canvasui` 0.1.0. The registry's file is that commit's source with its helper modules inlined.
- SHA-256 of the registry JSON as fetched: `ripple-vanilla.json` `7a83e6abd0af23d09c2549455df6f3f0ccee1d06a4aecc3020ffda4a12dcf7c7`, `glass-vanilla.json` `e1a3705ff5e4856cec05d2ef8bb0ff9add657d5e35c4fb96be072ccccf062d66`.
- Licence: MIT + Commons Clause License Condition v1.0, © 2026 David Haz. The full text is `LICENSE.md` here (the repository's `LICENSE.md` at that commit, byte for byte, SHA-256 `2a9a221a47f581d7984ca3a568e38fb17d5b6e43164db3f3482b4767c8e8e5b3`) and is repeated at the top of each file, as the licence asks. It allows use "as part of an application, website, or product", including commercially, and forbids selling, sublicensing or redistributing the components themselves, alone, in a bundle or ported. Here they ship only as part of this website.

## How the files were made

The registry ships TypeScript. Each file is that source with its type annotations removed by Node 22's own `module.stripTypeScriptTypes` (mode `strip`, which only deletes type syntax), then a whitespace tidy that was checked to change nothing but whitespace. No other tool touched them; `node --check` passes on both, and `tools/verify.mjs` checks them again in the build output.

## Local changes

- `ripple.js`: a `tint` option (and `uTint` uniform) colours the light on the wave crests in the overlay mode this site uses. Upstream draws it white. And a `maxPixelRatio` option caps the canvas's density (upstream: 2); the site draws its soft ring at 1, a quarter of the pixels on a 2x screen. Both marked "Local change" in the file.
- `glass.js`: none.

## How the site uses them

Only in overlay mode: the page's HTML stays where it is and the effect draws on a transparent canvas over it, which works in any browser with WebGL 2. Canvas UI's html-in-canvas mode (Chrome 157 and later) would move the page content inside a `<canvas>`; this site does not do that, so the HTML is never changed and is always what is read. See `workspace/canvasui/adapter.js` and `site/DESIGN.md` (Motion).
