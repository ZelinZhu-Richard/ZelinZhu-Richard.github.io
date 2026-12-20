// Blog posts, newest or oldest in any order: the index sorts by date.
// slug: lowercase letters, digits and hyphens; the post lives at /blog/<slug>/.
// date: 'YYYY-MM-DD'. summary: one sentence for the index and the page description.
// body: the post itself as HTML you write (paragraphs, headings, links, images). It is not escaped.
// A callout: <aside class="callout"><img class="callout-icon" src="/blog/stickers/bulb.svg" alt="" width="32" height="32"><p>…</p></aside>.
// <blockquote> for a quote. h2 and h3 with an id are listed in the post's contents (from three of them).
// Optional: icon, a sticker's name (page.mjs STICKERS); stickers, { 'element-id': 'name' } for the margin beside a
// heading or a paragraph with that id; egg, { sticker, href, label }, a linked sticker after the last line.
// Locked (password) posts: `locked` instead of body; see seal.mjs and the README.
import neverAmbitious from './sealed/never-ambitious.mjs';

export const POSTS = [
  {
    // Locked: the words are in _private/never-ambitious.html (gitignored), sealed by `npm run seal`.
    slug: 'never-ambitious',
    title: 'I was never ambitious',
    date: '2026-12-16',
    icon: 'sprout',
    summary: 'Written at the age of 17, with strong emotion.',
    locked: neverAmbitious,
  },
  {
    slug: 'high-agency',
    title: 'The Anatomy of High Agency',
    date: '2026-12-08',
    icon: 'rocket',
    stickers: {
      'how-i-discovered-high-agency': 'gamepad',
      'basketball-and-bedwars': 'basketball',
      'the-five-components-of-high-agency': 'puzzle',
      'reliability-and-responsibility': 'shield',
      'resourcefulness': 'bulb',
      'initiative': 'megaphone',
      'judgment': 'compass',
      'adaptability': 'sprout',
      'agency-vs-ambition': 'telescope',
      'agency-vs-intelligence': 'atom',
      'agency-vs-productivity': 'hourglass',
      'high-agency-in-the-age-of-ai': 'sparkle',
      'the-dark-side-of-high-agency': 'moon',
      'developing-high-agency': 'dumbbell',
      'final-thoughts': 'flag',
    },
    // The easter egg after "I intend to find out.": George Mack's essay on high agency.
    egg: { sticker: 'egg', href: 'https://www.highagency.com/', label: 'High Agency in 30 Minutes, by George Mack' },
    summary: 'High agency is one of the scarcest resources in the world. What it is made of, how it differs from ambition, intelligence and productivity, and how to build it.',
    body: `
<p>I believe high agency is one of the scarcest resources in the world.</p>

<p>Much of life can be understood through supply and demand. Intelligence is valuable. Technical expertise is valuable. Capital, connections, and knowledge are valuable. But someone who can independently identify a meaningful problem, figure out how to solve it, take responsibility for the outcome, and consistently deliver is remarkably difficult to find.</p>

<p>If I had to choose the two qualities I value most in a person, I would probably choose high agency first and ambition second.</p>

<p>I believe high agency is one of the qualities that distinguish exceptional people from people who are simply smart.</p>

<h2 id="how-i-discovered-high-agency">How I Discovered High Agency</h2>

<p>Coming from an immigrant family, resourcefulness was initially more of a necessity than a choice.</p>

<p>My first couple of years in the United States were rough. I barely had friends, struggled to communicate fluently, and was unfamiliar with the environment. I had to figure things out from the ground up.</p>

<p id="basketball-and-bedwars">Eventually, I became comfortable. I made friends, played basketball, and spent considerable time playing video games. A fun fact is that I was even a top-100 Roblox BedWars player at one point.</p>

<p>But as I became comfortable, I started questioning the trajectory of my life.</p>

<p>Go to school. Finish assignments. Go home. Play games. Sleep. Repeat.</p>

<p>There was nothing inherently wrong with that lifestyle, but I realized that it was not the life I wanted to live.</p>

<p>The conventional educational path is designed to work reasonably well for millions of people. That makes sense from a macro perspective, but what is efficient for a population is not necessarily optimal for an individual.</p>

<p>I started asking myself a different question: what could I accomplish if I stopped treating the opportunities presented to me as the boundaries of what was possible?</p>

<p>Nobody told me to start a company. Nobody told me to conduct research, build products, enter competitions, attend networking events, or cold-message people I found interesting.</p>

<p>I simply started doing those things.</p>

<p>Some worked out. Others didn’t. But each experience expanded my understanding of what was possible and gave me resources, knowledge, or relationships that I could use in the future.</p>

<p>More importantly, I started enjoying the process itself. Meeting interesting people, exchanging ideas, learning unfamiliar subjects, and building things became intrinsically rewarding.</p>

<p>I believe I am capable of creating something genuinely meaningful in the world. Whether I eventually do remains to be seen. But that belief gives me a responsibility to try.</p>

<p>You only live once. I would rather discover the limits of my potential through action than spend my life wondering what could have happened.</p>

<h2 id="the-five-components-of-high-agency">The Five Components of High Agency</h2>

<p>I used to think high agency was primarily about moving fast, receiving feedback quickly, and continuously evolving.</p>

<p>Those things matter, but I now think of high agency as the interaction between five fundamental characteristics:</p>

<aside class="callout"><img class="callout-icon" src="/blog/stickers/sparkle.svg" alt="" width="32" height="32"><p><strong>High Agency = Reliability × Resourcefulness × Initiative × Judgment × Adaptability</strong></p></aside>

<p>This is not a mathematical equation in the literal sense. It is a mental model. I use multiplication because these qualities amplify one another, and a severe weakness in one can significantly undermine the others.</p>

<h3 id="reliability-and-responsibility">1. Reliability and Responsibility</h3>

<p>In a world where code is becoming increasingly cheap and AI is lowering the barriers to execution, what remains particularly valuable is trust and reputation.</p>

<p>Being reliable means being dependable and consistently following through on your commitments.</p>

<p>Being responsible means taking ownership of the outcome, including when things go wrong.</p>

<p>Anyone can make promises when they are excited about a new opportunity. The real test comes when the work becomes boring, difficult, inconvenient, or no longer personally rewarding.</p>

<p>I struggle with this myself.</p>

<p>Having ADHD, I can become intensely focused on problems that genuinely interest me. I often experience bursts of creativity and an overwhelming desire to explore new ideas. But I also procrastinate and struggle to focus on repetitive tasks.</p>

<p>Building a startup, however, is not exclusively about doing cool things. There are administrative tasks, uncomfortable conversations, tedious debugging sessions, customer outreach, and countless responsibilities that may not be intellectually stimulating.</p>

<p>They still need to get done.</p>

<p>Reliability means that your commitments cannot depend entirely on your current level of excitement.</p>

<p>A high-agency person is not necessarily someone who never makes mistakes. It is someone who acknowledges mistakes, communicates them, works to repair the damage, and learns from them.</p>

<p>There is a fundamental difference between completing a task and taking ownership of an outcome.</p>

<h3 id="resourcefulness">2. Resourcefulness</h3>

<p>Resourcefulness is the ability to find a way forward when the obvious path is unavailable.</p>

<p>It means treating constraints as problems to navigate rather than automatically accepting them as reasons to stop.</p>

<p>This is why I find the experiences of immigrants and people who voluntarily leave their comfort zones particularly interesting.</p>

<p>When you enter an unfamiliar environment without an established network, sufficient resources, or a clear roadmap, you often have to learn how to create opportunities for yourself.</p>

<p>You have to be the person who reaches out, builds relationships, learns the system, asks questions, and figures things out.</p>

<p>Of course, adversity does not automatically make someone resourceful. But it can create circumstances in which resourcefulness becomes particularly valuable.</p>

<p>A resourceful person does not necessarily try every conceivable solution. That would often be inefficient. They identify alternatives, recognize overlooked opportunities, and intelligently use the resources available to them.</p>

<p>When faced with a problem, instead of immediately asking why something cannot be done, they ask:</p>

<blockquote><p>What would have to be true for this to become possible?</p></blockquote>

<p>Sometimes the answer is acquiring a new skill. Sometimes it is finding the right person. Sometimes it is changing the approach entirely.</p>

<p>Resourcefulness is not about having everything you need. It is about recognizing what you can do with what you already have, and figuring out how to obtain what you don’t.</p>

<h3 id="initiative">3. Initiative</h3>

<p>Initiative is the willingness to take action without constantly waiting for instructions, permission, or perfect conditions.</p>

<p>One of the most liberating realizations I have had is that many things I assumed required an invitation actually required someone willing to ask.</p>

<p>You can reach out to researchers whose work interests you. You can build a product without someone assigning it to you. You can organize an event, start a project, learn a difficult subject, or attempt to solve a problem that nobody has asked you to solve.</p>

<p>Not every attempt will succeed. That is not the point.</p>

<p>The point is that you increase the number of opportunities available to you by taking action rather than remaining entirely dependent on opportunities that happen to appear.</p>

<p>Initiative also requires accepting reasonable risks, including rejection, embarrassment, uncertainty, and failure.</p>

<p>I would much rather experience the temporary discomfort of being rejected than permanently lose an opportunity because I was afraid to ask.</p>

<p>However, initiative without judgment can quickly become recklessness.</p>

<p>Taking action is valuable only insofar as it helps you achieve something worth achieving.</p>

<h3 id="judgment">4. Judgment</h3>

<p>Judgment is the ability to make good decisions under uncertainty.</p>

<p>It involves evaluating trade-offs, identifying meaningful problems, recognizing consequences, and understanding which actions deserve your limited time and resources.</p>

<p>Someone with exceptional initiative but terrible judgment can move incredibly fast in the wrong direction.</p>

<p>This is especially important for ambitious people because there will always be more interesting opportunities than you have time to pursue.</p>

<p>Not every problem deserves to be solved. Not every opportunity deserves to be pursued. Not every impressive achievement contributes meaningfully to your long-term goals.</p>

<p>Good judgment is knowing when to act, when to wait, when to ask for help, when to persist, and when to abandon an approach entirely.</p>

<p>As execution becomes cheaper, choosing what to execute becomes increasingly important.</p>

<p>Speed amplifies judgment, whether that judgment is good or bad.</p>

<h3 id="adaptability">5. Adaptability</h3>

<p>Adaptability is the ability to update your understanding and behavior when reality contradicts your expectations.</p>

<p>I believe strongly in the idea of treating myself as an evolving project.</p>

<p>Every experience, conversation, mistake, and piece of feedback represents an opportunity to improve my understanding of the world and how I operate within it.</p>

<p>High-agency people can remain deeply committed to an objective without becoming emotionally attached to a particular method of achieving it.</p>

<p>There is an important distinction between persistence and stubbornness.</p>

<p>Persistence means remaining committed to solving the problem.</p>

<p>Stubbornness means remaining committed to a particular solution after the evidence suggests that it no longer works.</p>

<p>The ability to recognize that you were wrong, update your assumptions, and continue moving forward is an enormous advantage.</p>

<p>Over sufficiently long periods, the ability to improve may matter more than your initial capabilities.</p>

<h2 id="agency-vs-ambition">Agency vs. Ambition</h2>

<p>I consider ambition and high agency two distinct but complementary qualities.</p>

<aside class="callout"><img class="callout-icon" src="/blog/stickers/compass.svg" alt="" width="32" height="32"><p><strong>Ambition determines how far you want to go. Agency determines how effectively you move toward that destination.</strong></p></aside>

<p>You can have extraordinary ambitions and very little agency. You can talk endlessly about building a revolutionary company, becoming a world-class researcher, or changing the world without taking meaningful steps toward any of those outcomes.</p>

<p>Conversely, someone can have extraordinary agency without particularly ambitious goals. They might be exceptionally effective at achieving whatever they set out to accomplish, but choose objectives that are relatively modest.</p>

<p>Neither characteristic automatically produces the other.</p>

<p>Ambition expands the scale of what you are willing to imagine. Agency increases your ability to transform that imagination into reality.</p>

<p>This is why I value their combination so highly.</p>

<p>But ambition must eventually accept accountability. If your goals are enormous while your daily actions remain unchanged, your ambition is not yet a strategy. It is an aspiration.</p>

<p>The bigger your ambitions, the more seriously you should examine whether your behavior is consistent with them.</p>

<h2 id="agency-vs-intelligence">Agency vs. Intelligence</h2>

<p>Suppose you have two people.</p>

<p>Person A is exceptionally intelligent but rarely acts without instructions.</p>

<p>Person B is moderately intelligent but independently identifies problems, acquires knowledge, takes risks, and consistently executes.</p>

<p>Who would you bet on over the next ten years?</p>

<p>I don’t think the answer is as obvious as it initially appears.</p>

<p>Intelligence matters. Certain problems require extraordinary analytical or intellectual capabilities, and pretending otherwise would be unrealistic.</p>

<p>If the difference in relevant intellectual ability is sufficiently large, I would not automatically bet against Person A. People can change, and someone with extraordinary intelligence who develops high agency may become exceptionally capable.</p>

<p>But that potential is conditional.</p>

<p>Recognizing what you could accomplish is not equivalent to actually accomplishing it. Intelligence can help someone discover the importance of agency, but awareness alone does not guarantee behavioral change.</p>

<p>Meanwhile, Person B is continuously expanding their capabilities through experience. They are discovering problems, developing skills, encountering feedback, building relationships, and accumulating practical knowledge.</p>

<p>Both individuals are evolving rather than remaining static.</p>

<p>That is what makes the comparison interesting.</p>

<p>Agency can help you develop intellectual capabilities because it gives you reasons to learn things independently. Intelligence can strengthen agency by improving your judgment, accelerating learning, and expanding your understanding of possible solutions.</p>

<p>Ultimately, the most interesting question is not whether intelligence or agency matters more.</p>

<p>It is what happens when exceptional intelligence is combined with exceptional agency.</p>

<h2 id="agency-vs-productivity">Agency vs. Productivity</h2>

<p>Working hard is not necessarily the same as exercising agency.</p>

<p>Someone could work twelve hours every day, complete dozens of tasks, and still make little meaningful progress toward their objectives.</p>

<p>However, I also don’t believe that every activity needs to produce an immediate, measurable outcome.</p>

<p>There is enormous value in intellectual exploration. Learning mathematics, economics, psychology, engineering, or seemingly unrelated subjects can eventually lead to insights that would have been impossible within a single discipline.</p>

<p>I admire polymaths for precisely this reason. Their advantage often comes from connecting knowledge across different domains.</p>

<p>But there is a distinction between productive exploration and intellectual procrastination.</p>

<p>Are you learning because you are genuinely expanding your capabilities and understanding? Or are you learning because it feels safer than confronting the difficult task in front of you?</p>

<p>I have certainly been guilty of the latter.</p>

<p>Researching an opportunity can feel productive. Designing an elaborate plan can feel productive. Building infrastructure for something you haven’t validated can feel productive.</p>

<p>None of those activities necessarily changes the outcome that matters.</p>

<p>Learning is an investment. It does not need to produce immediate returns, but eventually, it should expand your ability to understand, create, decide, or act.</p>

<p>A polymath is not simply someone who knows many things. It is someone who can connect those things in ways that generate new value.</p>

<p>Productivity measures how much you do.</p>

<p>Agency is concerned with what you actually make possible.</p>

<h2 id="high-agency-in-the-age-of-ai">High Agency in the Age of AI</h2>

<p>I believe artificial intelligence will make high agency even more valuable.</p>

<p>Historically, executing an idea often required substantial technical knowledge, capital, labor, or access to specialized resources.</p>

<p>AI is progressively reducing many of these barriers.</p>

<p>A single individual can increasingly conduct research, write software, analyze information, prototype products, and explore unfamiliar disciplines at a scale that would previously have required considerably more time or assistance.</p>

<p>But AI does not eliminate the need for judgment, taste, ownership, trust, or problem selection.</p>

<p>If anything, these qualities become more important as the supply of generated output increases.</p>

<p>When many people can generate software, who can identify a problem actually worth solving?</p>

<p>When many people can generate research ideas, who can distinguish meaningful insights from superficially impressive results?</p>

<p>When many people can generate a convincing product demonstration, who can deliver a reliable product that customers trust?</p>

<p>AI makes certain forms of execution cheaper. It does not make accountability obsolete.</p>

<p>I also believe AI has the potential to widen the gap between high-agency and low-agency individuals through compounding.</p>

<p>Imagine two people with access to identical AI capabilities.</p>

<p>One primarily uses AI to complete the tasks already assigned to them.</p>

<p>The other uses AI to acquire new skills, investigate unfamiliar problems, build products, test hypotheses, and expand the range of opportunities available to them.</p>

<p>The second person is not simply producing more output. They are potentially using each outcome as an input for their next opportunity.</p>

<p>Knowledge generates better questions. Experiments generate insights. Products generate feedback. Relationships generate access to new opportunities.</p>

<p>These advantages can reinforce one another.</p>

<p>Of course, AI can also help previously passive individuals become more independent by reducing the friction of getting started. The widening of the agency gap is not inevitable.</p>

<p>But access to leverage and the willingness to use that leverage effectively are fundamentally different things.</p>

<p>I view AI as an amplifier. Its value depends substantially on the person directing it, the problems they choose, and their willingness to evaluate and take responsibility for the results.</p>

<h2 id="the-dark-side-of-high-agency">The Dark Side of High Agency</h2>

<p>Can someone have too much agency?</p>

<p>I think there is an important distinction between maximizing your own agency and maximizing the collective agency of a team.</p>

<p>Imagine an exceptionally driven individual who takes control of every important decision, pursues every interesting opportunity, and assumes responsibility for everything.</p>

<p>Individually, they may appear incredibly effective.</p>

<p>But if their behavior prevents other team members from developing, contributing, making decisions, or taking ownership, they may actually reduce the effectiveness of the organization.</p>

<p>This is particularly dangerous in startups.</p>

<p>The objective is not for one individual to accumulate every opportunity, responsibility, or piece of credit. The objective is for the organization to succeed.</p>

<p>Initiative can become recklessness. Resourcefulness can become manipulation. Persistence can become stubbornness. Taking responsibility can become controlling behavior.</p>

<p>When the pursuit of personal agency consistently comes at the expense of everyone else’s ability to act, it begins to resemble selfishness rather than leadership.</p>

<p>A genuinely high-agency leader should expand the agency of the people around them.</p>

<p>They should create opportunities, share information, delegate meaningful responsibilities, and help others develop the confidence and capabilities necessary to act independently.</p>

<p>The ultimate form of agency may not be doing everything yourself, but building an environment in which extraordinary things can happen without depending entirely on you.</p>

<h2 id="developing-high-agency">Developing High Agency</h2>

<p>I do not believe there is a secret formula for becoming a high-agency person.</p>

<p>Some people may naturally possess personality traits that make initiative, curiosity, or risk-taking easier. But the behaviors underlying agency can also be practiced and developed.</p>

<p>The practical approach is to deliberately develop its individual components.</p>

<p><strong>Develop reliability</strong> by making realistic commitments and fulfilling them, particularly when the work becomes inconvenient.</p>

<p><strong>Develop resourcefulness</strong> by attempting to identify alternative solutions before concluding that something is impossible.</p>

<p><strong>Develop initiative</strong> by starting things before you feel entirely ready. Reach out to someone. Build something small. Investigate a question that nobody assigned you.</p>

<p><strong>Develop judgment</strong> by studying your decisions, evaluating their consequences, seeking disagreement, and understanding the opportunity costs of your choices.</p>

<p><strong>Develop adaptability</strong> by deliberately exposing yourself to unfamiliar environments, seeking feedback, and changing your approach when your assumptions prove incorrect.</p>

<p>You can practice all five through a single recurring exercise.</p>

<p>Choose a meaningful problem in your life that you have been avoiding. Define the outcome you want. Identify what you can do today with the resources you currently possess. Take action, observe the result, and adjust your approach until you either solve the problem or discover a compelling reason to pursue something else.</p>

<p>Then repeat.</p>

<p>For people like me, who struggle with procrastination and inconsistent attention, developing agency also means building systems that make execution less dependent on motivation.</p>

<p>High agency does not require pretending that your limitations do not exist. It requires understanding those limitations and finding effective ways to operate around them.</p>

<p>Rather than asking yourself how productive you were at the end of each day, consider asking:</p>

<blockquote><p>What became possible today because I took action?</p></blockquote>

<h2 id="final-thoughts">Final Thoughts</h2>

<p>I would rather work with someone who is curious, reliable, willing to learn, enjoyable to collaborate with, and willing to take reasonable risks than someone who possesses impressive credentials but refuses to step beyond the boundaries of their existing responsibilities.</p>

<p>What makes someone exceptional is not necessarily where they start. It is also the trajectory they create for themselves.</p>

<p>I cannot control every circumstance in my life. I cannot guarantee that my ambitions will become reality. I cannot predict how far my abilities will eventually take me.</p>

<p>But I can continuously expand the range of things I am capable of understanding, influencing, and creating.</p>

<p>I used to think high agency was about moving faster.</p>

<p>Now I think it is about gradually becoming someone who is capable of making more things happen, while developing the judgment to decide which things should happen in the first place.</p>

<p>Potential means very little if it remains potential forever.</p>

<p>I don’t know where the limits of mine are.</p>

<p>I intend to find out.</p>
`,
  },
];
