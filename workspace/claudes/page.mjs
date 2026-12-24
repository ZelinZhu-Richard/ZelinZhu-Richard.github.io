// The Claudes' markup on /art/ (site/pages.mjs): the Claude of the day under the intro and the wall of ten. Both read
// without JavaScript: the wall as still pictures (build.mjs draws them from the same scenes), the day's as the first.
import { escape } from '../../site/instrument.mjs';
import { SCENES } from './scenes.js';

export const CLAUDES_ASSETS = Object.freeze({ stylesheet: '/claudes/claudes.css', script: '/claudes/claudes.js' });
/** The stills' sizes in the scenes' own pixels, and how many image pixels each one gets. */
export const STILL = Object.freeze({ width: 96, height: 72, wide: 168, scale: 4 });
export const isWide = i => i === 0 || i === SCENES.length - 1;
const still = (scene, i, alt, lazy) => `<img src="/claudes/stills/${scene.id}.png" alt="${escape(alt)}" width="${(isWide(i) ? STILL.wide : STILL.width) * STILL.scale}" height="${STILL.height * STILL.scale}"${lazy ? ' loading="lazy"' : ''} decoding="async">`;

export const claudeOfTheDayBlock = () => `<div class="claude-day" data-claude-day data-reveal="rise">
<div class="claude-scene"><canvas aria-hidden="true"></canvas><noscript>${still(SCENES[0], 0, SCENES[0].alt, false)}</noscript></div>
<p>Claude of the day. <span data-claude-mood>There are ten, and they take turns.</span> <a href="#claudes">Meet all ten</a></p>
</div>`;

export const claudeWall = () => `<ul class="claude-wall" data-claudes>${SCENES.map((scene, i) => `<li data-claude="${scene.id}">
<button type="button" class="claude-scene">${still(scene, i, scene.alt, true)}<canvas aria-hidden="true"></canvas></button>
<p>${escape(scene.title)}<span data-claude-out></span></p>
</li>`).join('')}</ul>`;
