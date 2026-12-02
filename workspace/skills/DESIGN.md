# Skills page

Code-derived documentation for the narrow `/skills/` extension, imported from local snapshot `f159d04`. That snapshot records the product structure in `PRODUCT.md`; no separate visual comp was supplied. This surface continues the existing portfolio design.

## Content and ownership

| Source | Owns |
| --- | --- |
| `content.mjs` | `usedSkills`: each entry's stable `slug`, display `name`, `author`, one-sentence `description`, and upstream `repository` URL. |
| `page.mjs` | Page introduction, section headings, in-page navigation, entry markup, repository-link labels, and the authored-skills empty state. Content fields are HTML-escaped during rendering. |
| `style.css` | The skill rows and the jump links, and their instrument-look refinements (scoped under `html[data-look="instrument"]`). The opening and the chapters are the shared components in `public/portfolio.css`. |
| `../../public/portfolio.css` | Existing background, fonts, colors, page frame, actions, shared menu presentation, focus treatment, and reduced-motion behavior. |

The initial entry is **SkillSpector**, authored by **NVIDIA**, with upstream repository `https://github.com/NVIDIA/SkillSpector`. Its heading links to the stable permalink `/skills/#skillspector`. Repository links open a new tab with `noopener noreferrer`; the accessible link label announces that behavior.

The introduction links to `#skills-i-use` and `#skills-i-create`. Each section has a heading referenced by `aria-labelledby`. Used skills form an unordered list; each name is an `h3` beneath its section's `h2`.

“Skills I create” currently displays: “My own skills will appear here, with individual pages about how I design and test them.” It has no authored entries or detail-page links yet. Future supplied entries may link to `/skills/xxx/` writeups covering purpose, design, testing, and usage. Do not invent authored skills, completed writeups, capabilities, or validation claims; actual skill development belongs in its separate project.

## Visual continuity

December 2026: the page wears the night-instrument look (`site/DESIGN.md`), built from the shared markup in `site/instrument.mjs`: an opening (eyebrow "About · Agent skills", the giant title "Skills", the lede, the two jump links) beside the page's illustration (`/scenes/skills-hero.webp`), then two chapters, `01 Skills I use` and `02 Skills I create`, each with its giant numeral, pinned heading and a lead that fills in as it is read. The page scale in the left margin marks both. The skill rows stay dense: name (an `h3`, linked to its own row) and author on one line, the description muted at the reading measure, the repository as a chapter link with `↗`, hairlines between rows. The accent is the aurora green, for links, focus and the current place only.

Skill headings wrap their name and author as needed; names permit long-word wrapping. The body is a module-level string (`skillsPage`), as `site/pages.mjs` passes it to `frame()`.

## Responsive and interaction behavior

- **700px and below:** sections stack in one column with a 24px gap and 36px/48px vertical padding; introduction bottom padding becomes 48px. The shared frame uses 16px side gutters and its existing mobile menu.
- **701–1199px:** sections retain two columns; the shared menu button reveals an absolutely positioned navigation panel.
- **1200px and above:** the shared navigation displays inline. The main frame is capped at 1240px and 92% width.
- Section and entry anchors have a 32px scroll margin; the shared document supplies 40px scroll padding and smooth scrolling. Reduced-motion preferences switch scrolling to `auto`.
- Links and buttons inherit a visible 2px accent focus outline with a 4px offset. The existing skip link becomes visible on focus. In-page and repository navigation use native links; this page introduces no custom focus handling.

## Verification and disposition

The November 2, 2026 integration passed all 661 existing tests, the production build and `npm run verify`. Codex's built-in browser checked the page and affected detail-page navigation at 1440×900 and 390×844, including the mobile menu and SkillSpector permalink, with no observed console errors or horizontal overflow. These checks cover the imported static page and navigation; they do not constitute a new security review of the listed skill.

The page is linked from the shared detail-page navigation and sitemap. The captured homepage remains unchanged while ownership of that shared file is unresolved. Publication still requires Richard's approval. This document records the implemented scoped surface and does not expand the shared design system.
