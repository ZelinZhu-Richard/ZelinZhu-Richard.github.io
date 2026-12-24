// Commonplace: the quotes and methods I keep, one object per book in the library (/blog/commonplace/). README.md has the steps.
//
// id: lowercase letters, digits and hyphens. The entry's address is /blog/commonplace/#<id>.
// kind: 'quote' (someone's exact words), 'method' (how someone works or decides, put in my own words) or
//   'thought' (my own; it needs no person and no source).
// topic: one of TOPICS below. title: a few words; it is stamped on the book's cover.
// person, and optionally role: whose it is. source: { title, url, year } (year may be left out).
// text: the quote, or the method in a sentence or two. Plain text; an array for more than one paragraph.
// steps: optional, a method's steps, in order. note: optional, my own take on it.
// added: 'YYYY-MM-DD', the day I shelved it.

// The shelves, in the order you walk past them. A topic with no entries yet has no shelf.
export const TOPICS = [
  { id: 'ideas', name: 'Finding ideas', line: 'Where good companies come from.' },
  { id: 'building', name: 'Building', line: 'First users, and a market that wants the thing.' },
  { id: 'deciding', name: 'Deciding', line: 'Moving quickly without all the facts.' },
  { id: 'research', name: 'Research', line: 'Choosing problems, and training models carefully.' },
  { id: 'working', name: 'Working', line: 'What to spend effort on.' },
];

export const ENTRIES = [
  {
    id: 'live-in-the-future',
    kind: 'quote',
    topic: 'ideas',
    title: 'Live in the future',
    person: 'Paul Graham',
    role: 'Co-founder of Y Combinator',
    source: { title: 'How to Get Startup Ideas', url: 'https://paulgraham.com/startupideas.html', year: 2012 },
    text: 'Live in the future, then build what’s missing.',
    added: '2026-12-24',
  },
  {
    id: 'notice-dont-think-up',
    kind: 'method',
    topic: 'ideas',
    title: 'Notice, don’t invent',
    person: 'Paul Graham',
    role: 'Co-founder of Y Combinator',
    source: { title: 'How to Get Startup Ideas', url: 'https://paulgraham.com/startupideas.html', year: 2012 },
    text: 'The best startup ideas are noticed, not brainstormed. Look at problems first, preferably your own.',
    steps: [
      'Start from a problem you have yourself.',
      'Check that somebody wants it solved badly, even if that is only a few people.',
      'Prefer a small group with an urgent need to a large one that is mildly interested.',
    ],
    added: '2026-12-24',
  },
  {
    id: 'recruit-users-by-hand',
    kind: 'method',
    topic: 'building',
    title: 'Recruit users by hand',
    person: 'Paul Graham',
    role: 'Co-founder of Y Combinator',
    source: { title: 'Do Things that Don’t Scale', url: 'https://paulgraham.com/ds.html', year: 2013 },
    text: 'Startups take off because the founders push them. At the start, do the work that could never be automated.',
    steps: [
      'Go and get the first users yourself, one at a time.',
      'Give them a far better experience than a big company could.',
      'Learn from them directly, then move to less manual ways as you grow. Keep the care.',
    ],
    added: '2026-12-24',
  },
  {
    id: 'market-first',
    kind: 'method',
    topic: 'building',
    title: 'Market comes first',
    person: 'Marc Andreessen',
    role: 'Co-founder of Netscape and Andreessen Horowitz',
    source: { title: 'The only thing that matters', url: 'https://pmarchive.com/guide_to_startups_part4.html', year: 2007 },
    text: 'Of team, product and market, the market matters most. A startup’s life has two parts, before product/market fit and after it.',
    steps: [
      'Ask which part you are in.',
      'Before the fit, do whatever it takes to reach it: change the product, the people or the market.',
      'Leave the other worries until after.',
    ],
    added: '2026-12-24',
  },
  {
    id: 'two-way-doors',
    kind: 'method',
    topic: 'deciding',
    title: 'Two-way doors',
    person: 'Jeff Bezos',
    role: 'Founder of Amazon',
    source: { title: '2016 Letter to Shareholders', url: 'https://www.aboutamazon.com/news/company-news/2016-letter-to-shareholders', year: 2017 },
    text: 'Many decisions can be undone. Those are two-way doors, and they don’t need a heavy process.',
    steps: [
      'Ask what it costs to walk back through the door.',
      'If it is cheap, decide quickly and with few people.',
      'Save the slow, careful process for the doors that only open one way.',
    ],
    added: '2026-12-24',
  },
  {
    id: 'seventy-percent',
    kind: 'method',
    topic: 'deciding',
    title: 'Decide at 70%',
    person: 'Jeff Bezos',
    role: 'Founder of Amazon',
    source: { title: '2016 Letter to Shareholders', url: 'https://www.aboutamazon.com/news/company-news/2016-letter-to-shareholders', year: 2017 },
    text: 'Make most decisions with about 70% of the information you wish you had. Waiting for 90% usually means you are being slow.',
    steps: [
      'Decide at around 70%.',
      'Get good at noticing a wrong call and correcting it, so that being wrong is cheap.',
      'When the team can’t agree, disagree and commit anyway.',
    ],
    added: '2026-12-24',
  },
  {
    id: 'important-problems',
    kind: 'method',
    topic: 'research',
    title: 'Important problems',
    person: 'Richard Hamming',
    role: 'Mathematician at Bell Labs',
    source: { title: 'You and Your Research', url: 'https://www.cs.virginia.edu/~robins/YouAndYourResearch.html', year: 1986 },
    text: 'Ask what the important problems in your field are, then ask why you aren’t working on one of them.',
    steps: [
      'Keep a list of the important problems in your field.',
      'Count a problem as important only if you have a reasonable way to attack it. Big consequences are not enough.',
      'Keep your door open. The interruptions cost time, but they tell you what matters.',
    ],
    added: '2026-12-24',
  },
  {
    id: 'friday-afternoons',
    kind: 'method',
    topic: 'research',
    title: 'Friday afternoons',
    person: 'Richard Hamming',
    role: 'Mathematician at Bell Labs',
    source: { title: 'You and Your Research', url: 'https://www.cs.virginia.edu/~robins/YouAndYourResearch.html', year: 1986 },
    text: 'For years Hamming kept Friday afternoons for big questions only: where the field was going and what would change it.',
    steps: [
      'Block a fixed time each week.',
      'Talk and think only about the large questions in it.',
    ],
    added: '2026-12-24',
  },
  {
    id: 'training-recipe',
    kind: 'method',
    topic: 'research',
    title: 'A training recipe',
    person: 'Andrej Karpathy',
    role: 'AI researcher',
    source: { title: 'A Recipe for Training Neural Networks', url: 'https://karpathy.github.io/2019/04/25/recipe/', year: 2019 },
    text: 'Neural networks fail silently, so build up from something simple and check every step.',
    steps: [
      'Spend hours looking at the data before writing any model code.',
      'Set up the whole train and evaluate loop with a simple baseline.',
      'Overfit a single batch to prove that the model can learn.',
      'Then regularize and tune, adding one piece of complexity at a time.',
    ],
    added: '2026-12-24',
  },
  {
    id: 'compound-yourself',
    kind: 'method',
    topic: 'working',
    title: 'Compound yourself',
    person: 'Sam Altman',
    role: 'CEO of OpenAI',
    source: { title: 'How To Be Successful', url: 'https://blog.samaltman.com/how-to-be-successful' },
    text: 'Look for work where each unit of effort returns more than the last one did.',
    steps: [
      'Prefer work whose results build on each other.',
      'Spend real time choosing what to work on. It matters more than the number of hours.',
    ],
    added: '2026-12-24',
  },
];
