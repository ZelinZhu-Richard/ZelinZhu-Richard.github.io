// Short tips. Same fields as a post in posts.mjs (slug, title, date, summary, body); entries.mjs marks them as tips,
// so they get their own chapter, 06.2 Tips, on /blog/ and live at /blog/<slug>/ like any post.
// In body, write links in full (https://…) or from the site root (/blog/…): the RSS feed needs them that way.
export const TIPS = [
  {
    slug: 'delusional-prompts',
    title: 'Ask your agent for 100x',
    date: '2026-12-07',
    summary: 'Ask a coding agent for 10x to 100x more than feels reasonable, and pin the ask to a check it cannot fake.',
    body: `
<p>Lauren Tan (<a href="https://x.com/poteto/status/2126754224843473374" target="_blank" rel="noopener noreferrer">@poteto</a>) put it in one line: “your prompts should feel a little delusional.” Her examples:</p>

<ul>
<li>make this 100x faster</li>
<li>delete half the codebase without breaking anything</li>
<li>turn every bug we’ve ever fixed into a property test</li>
<li>find all implicit invariants, then formally prove them or find counterexamples</li>
</ul>

<p>Why it works: a modest ask gets a modest tweak. “Make this a bit faster” gets you a cache. “Make this 100x faster” forces the agent to profile, rethink the algorithm and delete whole layers. Getting a third of the way to 100x still beats hitting a 20% goal.</p>

<p>The catch is that a huge target with no guardrail is just permission to cut corners. So every delusional ask needs two more things:</p>

<ul>
<li><strong>A hard invariant.</strong> “Without changing any existing behavior.” “Zero regressions on the test suite.”</li>
<li><strong>A proof bar.</strong> A benchmark, a test run, a diff stat, or a concrete counterexample. If the full target hits a real wall, the agent has to show where the wall is instead of pretending it got there.</li>
</ul>

<p>A second tip from the same thread: add the word “empirically.” “Be empirical.” “Prove it empirically.” It pushes the agent to measure instead of argue.</p>

<p>If you use Claude Code, there is an open-source skill that does the rewriting for you: <a href="https://github.com/DannyMac180/skills/blob/main/be-delusional/SKILL.md" target="_blank" rel="noopener noreferrer">be-delusional</a>. Give it a tame request and it names the ceiling you were settling for, raises the target by 10x to 100x, and adds the invariant and the proof bar.</p>

<p>A before and after:</p>

<pre><code>Before: speed up the build a bit.

After:  Make a clean build 10x faster than today’s baseline
        (measure it first). Every test still passes and the
        output files are byte-identical. If 10x is impossible,
        show the profile that proves where the floor is.</code></pre>
`,
  },
];
