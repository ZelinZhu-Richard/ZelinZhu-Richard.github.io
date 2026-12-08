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
  {
    slug: 'leverage-now',
    title: 'Five skills with leverage right now',
    icon: 'megaphone',
    date: '2026-12-07',
    summary: 'Building is cheap now. The leverage is in knowing the market, finding customers and getting attention.',
    body: `
<p>AI made building cheap. Anyone can ship an app in a weekend, so the app is no longer the hard part. The hard part is everything around it: knowing what to build, who it is for, and how they will ever hear about it. These are the five skills I think are worth mastering now.</p>

<ol>
<li><strong>Build your own knowledge base with deep research.</strong> Use AI deep-research workflows to learn marketing, copywriting, product design and how products break into a market. Save what you learn somewhere you can search and reuse, so every project starts from what the last one taught you.</li>
<li><strong>Find leads and watch competitors.</strong> Collect lists of likely customers, follow what competitors ship and how they price it, and build an outreach system that actually converts: the right person, a specific message, a follow-up. Respect each site’s terms and people’s inboxes; a message that reads like spam burns the lead.</li>
<li><strong>Make content to build an audience.</strong> Attention is the scarce resource. Writing, videos and posts about what you build keep paying off long after you publish them, and an audience is a distribution channel nobody can take away from you.</li>
<li><strong>Use communities like Reddit for free distribution.</strong> The people you want are already gathered in subreddits and forums. Be useful there first: answer questions, share what you learned, and mention your product only where it truly helps and the rules allow it.</li>
<li><strong>Get found through search.</strong> Programmatic SEO means generating many useful pages from structured data, one for each question people actually search for. Parasite SEO means publishing on sites that already rank well, such as Medium, LinkedIn or large forums, instead of waiting for your own domain to earn trust. Add backlink exchanges with relevant sites. One warning: search engines punish thin auto-generated pages and abuse of other sites’ reputation, so every page has to be worth reading on its own.</li>
</ol>

<p>None of this is code. That is the point.</p>
`,
  },
];
