export const sunflowerPage = `<article class="film-page">
<header class="film-intro">
<div>
<p class="eyebrow">Film experiment · 2026</p>
<h1>Sunflower</h1>
</div>
<p class="film-deck">A vertical music edit made entirely in code: a masked hero swings across a city from sunset into night, climbs out of the clouds, and a sunflower forms in space.</p>
</header>
<figure class="film-player film-player--vertical">
<video controls playsinline preload="none" poster="/video/assets/sunflower-poster.jpg" width="1080" height="1920" aria-label="Sunflower, a short film by Richard Zhu" aria-describedby="sunflower-caption">
<source src="/video/assets/sunflower.mp4" type="video/mp4">
Your browser does not support embedded video. <a href="/video/assets/sunflower.mp4">Download Sunflower</a> to watch it.
</video>
<figcaption id="sunflower-caption">
<span>A figure in a red mask and a marigold scarf swings on web lines over a city at sunset and at night, then floats in space under a sunflower.</span>
<span>With sound · 0:51</span>
</figcaption>
</figure>
<dl class="film-specs" aria-label="Film details">
<div><dt>Made with</dt><dd>Blender, three.js</dd></div>
<div><dt>Length</dt><dd>51 s</dd></div>
<div><dt>Frames</dt><dd>1,521 at 30 fps</dd></div>
<div><dt>Size</dt><dd>1080 × 1920</dd></div>
</dl>
<section class="film-story" aria-labelledby="sunflower-making-heading">
<div>
<p class="eyebrow">How it was made</p>
<h2 id="sunflower-making-heading">No footage, no generated images</h2>
</div>
<div class="film-copy">
<p class="project-lede">Every frame is rendered from code. There are no stock clips, no image models and no text-to-video model in it.</p>
<p>Blender renders the city and the figure in two passes. The city is procedural: towers with lit offices, a needle spire, streets, traffic and billboards. A three.js compositor adds the sky, the clouds, the web lines, the effects and the sunflower, and cuts it all to the beat of the song.</p>
<p>Claude Code was the production crew. Worker agents built each part, and critic agents that had never seen the project scored stills against seven professional edits of the same kind. Each round fixed what the critics and I flagged.</p>
<div class="actions">
<a href="/video/assets/sunflower.mp4" download="sunflower.mp4">Download MP4 <span class="film-download-size">29.4 MB</span></a>
</div>
</div>
</section>
<section class="film-story film-continuity" aria-labelledby="sunflower-lines-heading">
<div>
<p class="eyebrow">The hard part</p>
<h2 id="sunflower-lines-heading">Web lines that make sense</h2>
</div>
<div class="film-copy">
<p class="project-lede">The song has web-shot sounds in it. Each one fires a line from a raised hand on that frame.</p>
<p>A line that pulls has to point the way a real rope would pull. That direction comes from the figure’s own flight path, so every swing hangs from a building above him and every zip pulls him toward its anchor. Where nothing could pull, he fires a quick shot at what is ahead and lets go.</p>
<p>It is still a prototype. In the last round the critics scored the lines 7.4 and the masked head 6.8 out of 10, against about 8.5 for the reference edits. Back views where the mask shows no eyes, and thin lines over bright neon, are the next things to fix.</p>
</div>
</section>
<dl class="film-credits">
<div><dt>What I did</dt><dd>Concept, direction, the notes on every cut, and choosing what to fix next.</dd></div>
<div><dt>Tools</dt><dd>Blender (Cycles), three.js, Node.js, Python, FFmpeg, Claude Code.</dd></div>
<div><dt>Music</dt><dd>“Sunflower” by Post Malone and Swae Lee. A non-commercial fan edit; the mask is a homage to Spider-Man, with no affiliation with Marvel or Sony.</dd></div>
</dl>
<aside class="related"><p>More</p><a href="/art/">Art</a><a href="/video/">Neon Rain</a><a href="/contacts/">Contact</a></aside>
</article>`;
