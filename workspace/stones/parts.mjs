// The seven stones, one per part of the site. workspace/home/content.mjs turns them into the
// homepage's stones, header menu and the Contact page's section list; build.mjs links the
// destination pages together and stoneNav() below is every other page's site menu.
// ring: the hold ring's colours from the retired captured homepage; nothing that ships reads them now.
export const PARTS = [
  { id: 'about', title: 'About', subtitle: 'Who I am, CV, contact, stars', href: '/about/', ring: ['#1d2a00', '#5e8a00', '#a6e22e', '#dcf7a0', '#fbfff0'] },
  { id: 'projects', title: 'Projects', subtitle: 'Quant research, AI evaluation', href: '/projects/', ring: ['#0a1a4f', '#1f4fd1', '#19b4e6', '#8fd8ff', '#eef9ff'] },
  { id: 'research', title: 'Research', subtitle: 'Deep learning on brain images', href: '/research/', ring: ['#24104f', '#5b2fd0', '#9b6bff', '#cdb6ff', '#f6f1ff'] },
  { id: 'art', title: 'Art', subtitle: 'Two films, me drawn in code', href: '/art/', ring: ['#3d0a2a', '#b0186a', '#ff4fa0', '#ffb3d6', '#fff2f8'] },
  { id: 'fun', title: 'Fun', subtitle: 'Camera toys in your browser', href: '/fun/', ring: ['#062e26', '#0f8a5f', '#2fd39a', '#a6f2d2', '#f0fff8'] },
  { id: 'blog', title: 'Blog', subtitle: 'Notes as I build', href: '/blog/', ring: ['#3b1f00', '#b86a00', '#ffb000', '#ffe08a', '#fffbea'] },
  { id: 'daily', title: 'Daily', subtitle: 'My to-do list feeds my pets', href: '/daily/', ring: ['#3f0d08', '#c2321f', '#ff6a4d', '#ffc0b0', '#fff3ef'] },
];

// The retired captured homepage's card links (#to-<id>); only site/story.mjs, which nothing ships, uses it.
export const stoneHash = part => `#to-${part.id}`;

// Which stone a page belongs to, for the site menu's current marker.
const OWNER = [
  [/^\/(about|contacts|skills)\/|^\/github\/stars\//, 'about'],
  [/^\/(projects|demos)\//, 'projects'],
  [/^\/research\//, 'research'],
  [/^\/(art|video)\//, 'art'],
  [/^\/(fun|backprop|domainexp|ppiano|gym|flash)\//, 'fun'],
  [/^\/blog\//, 'blog'],
  [/^\/daily\//, 'daily'],
];
export const ownerOf = path => OWNER.find(([re]) => re.test(path))?.[1] || '';

// The one site menu: the seven stones, numbered. Replaces the old page list everywhere.
// A section's own page is the "page"; a page that belongs to a section (Skills under About) marks it "true".
export function stoneNav(path) {
  const current = ownerOf(path);
  const mark = p => p.id !== current ? '' : ` aria-current="${p.href === path ? 'page' : 'true'}"`;
  return `<nav id="navigation" class="stone-nav" aria-label="Main navigation">${PARTS.map((p, i) => `<a href="${p.href}"${mark(p)}><span aria-hidden="true">${String(i + 1).padStart(2, '0')}</span> ${p.title}</a>`).join('')}</nav>`;
}
