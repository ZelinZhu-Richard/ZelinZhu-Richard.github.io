// The sentences the fox's language model learns from: written for this game, from lists and patterns, with no outside
// dataset. corpus(seed) returns [{ text, feeling, trick }]. The sentences it is tested on (tests/phrases.mjs) were
// written separately, and train.mjs refuses to start if one of them is also in here.
import { random } from '../random.js';

export const TRICK_WORDS = {
  jump: ['jump', 'jump up', 'hop', 'leap', 'bounce', 'jump high', 'do a jump', 'hop up', 'go up', 'leap up', 'jumping', 'hopping', 'do a hop', 'spring up', 'jump over', 'pounce', 'up up', 'boing', 'a leap', 'a jump', 'bounce around', 'skip'],
  spin: ['spin', 'spin around', 'turn around', 'twirl', 'rotate', 'whirl', 'do a spin', 'turn', 'go around', 'chase your tail', 'spinning', 'twirling', 'do a twirl', 'pirouette', 'turn in a circle', 'go in circles', 'circle', 'a twirl', 'a spin', 'swirl', 'roll around', 'do a 360'],
  sit: ['sit', 'sit down', 'have a seat', 'take a seat', 'sitting', 'sit still', 'sit nicely', 'park it', 'sit pretty', 'be seated', 'a sit', 'bum down', 'stay put', 'sit for me', 'squat', 'do a sit', 'stay'],
  howl: ['howl', 'sing', 'howl at the moon', 'make some noise', 'howling', 'sing for me', 'call out', 'speak', 'bark', 'yowl', 'sing a song', 'cry out', 'awoo', 'do a howl', 'a howl', 'shout', 'use your voice', 'singing', 'yell', 'be loud', 'yip'],
  sleep: ['sleep', 'go to sleep', 'lie down', 'nap', 'take a nap', 'rest', 'curl up', 'sleeping', 'lay down', 'have a nap', 'play dead', 'snooze', 'go to bed', 'close your eyes', 'a nap', 'doze off', 'doze', 'night night', 'down', 'get some rest'],
};
const PRAISE = ['good', 'yes', 'yeah', 'yep', 'yay', 'great', 'nice', 'perfect', 'amazing', 'awesome', 'brilliant', 'correct', 'right', 'exactly', 'well done', 'good job', 'great job', 'nice one', 'good fox', 'good boy', 'good girl', 'clever fox', 'smart fox', 'that is it', "that's it", 'you got it', 'spot on', 'love it', 'i love it', 'i love that', 'lovely', 'beautiful', 'excellent', 'wonderful', 'fantastic', 'bravo', 'wow', 'woohoo', 'hooray', 'cool', 'sweet', 'that was right', 'that is right', "that's right", 'that is correct', 'that was perfect', 'that was great', 'that one', 'that was good', 'way to go', 'nailed it', 'you nailed it', 'keep doing that', 'do that again', 'more of that', 'just like that', 'yes that one', 'so good', 'very good', 'very nice', 'super', 'thank you', 'thanks', 'good stuff', 'ok good', 'you did it', 'i like it', 'i like that', 'impressive', 'what a star', 'best fox', 'best fox ever', 'yes please', 'yup', 'ya', 'yess', 'yesss', 'gj', 'ty', 'ooh nice', 'better', 'much better', 'finally', 'now you get it', 'you understood', 'you learned it', 'well played', 'neat', 'adorable', 'so cute', 'cute', 'bingo', 'indeed', 'true', 'hell yeah', 'heck yes', 'sure', 'okay', 'ok', 'fab', 'terrific', 'proud of you', 'here is a treat', 'treat for you', 'have a treat', 'you deserve a treat', 'you are right', 'you are learning', 'good work', 'great work', 'legend', 'genius'];
const PRAISE_NOT = ['not bad', 'not bad at all', "that's not bad", 'no mistakes', 'nothing wrong with that', "can't complain", 'no problem', 'could not be better', "couldn't be better", 'never better', "don't stop", 'do not stop', "don't change a thing", 'do not change anything', 'never change', 'not wrong', "you're not wrong", 'no notes', "that's not wrong", "wasn't bad"];
const SCOLD = ['no', 'nope', 'nah', 'bad', 'wrong', 'incorrect', 'not that', 'not that one', 'no not that', 'stop', 'stop it', 'stop that', 'bad fox', 'silly fox', 'that is wrong', "that's wrong", 'that was wrong', 'that is not it', "that's not it", 'not it', 'not right', 'not quite', 'not good', 'not great', 'not correct', 'not what i asked', 'not what i meant', "that's not what i asked for", "that's not what i wanted", "i didn't ask for that", 'i did not mean that', "don't do that", 'do not do that', 'never do that', 'never do that again', "don't do that again", 'try again', 'try something else', 'something else', 'do something else', 'another one', 'a different one', 'different trick', 'no way', 'terrible', 'awful', 'horrible', 'worse', 'ugh', 'oh no', 'hmm no', 'uh no', 'noo', 'nooo', 'boo', 'fail', 'you failed', 'i hate it', 'i hate that', "i don't like it", "i don't like that", 'i do not like that', 'nice try but no', 'good try but no', 'close but no', 'almost', 'almost but no', 'nearly', 'that is bad', "that's bad", 'that was bad', 'that was awful', 'very bad', 'so bad', 'no good', 'no treat', 'no treat for you', 'mistake', 'that was a mistake', 'false', 'negative', 'not again', 'please stop', 'quit it', 'cut it out', 'disappointing', 'yuck', 'rubbish', 'trash', 'dumb', 'stupid', 'you got it wrong', 'you are wrong', 'i said no', 'absolutely not', 'definitely not', 'no thanks', 'no thank you', 'not even close', 'way off', "you're way off", 'not like that', 'less of that', "isn't right", "that isn't right", "that isn't it", "wasn't right", 'that was not right', 'not perfect', 'not nice', 'not amazing', 'no no no', 'no no', 'not cool', 'not ok', 'not okay', 'not better', 'not yes'];
const OTHER = ['hello', 'hi', 'hi fox', 'hey', 'hey there', 'what is this', 'who are you', 'what is your name', 'the sky is blue', 'it is raining', 'how does this work', 'what do i do', 'one two three', 'testing', 'test', 'asdf', 'qwerty', 'i am hungry', 'pizza', 'tomorrow', 'maybe', 'hmm', 'um', 'uh', 'er', 'what', 'why', 'where are you', 'look at this', 'watch this', 'watch my hand', 'look at my hand', 'fox', 'little fox', 'the moon', 'stars', 'what time is it', 'computer', 'my hand is tired', 'here we go', 'lets go', 'ready', 'are you ready', 'next', 'new sign', 'here is a new one', 'ok next one', 'i wonder', 'this is a game', 'machine learning', 'how old are you', 'what colour is that', 'i am richard', 'this is my friend', 'who made this', 'where is the button', 'blah blah', 'lorem ipsum', 'and then', 'so', 'the', 'a', 'it', 'and', 'you', 'is it', 'what are you doing', 'do you understand', 'can you hear me', 'think', 'remember this', 'i do not know', "i don't know", 'not sure', 'wait', 'hold on', 'let me think'];
const TAILS = ['', '', '', '', ' fox', ' please', ' buddy', ' little fox', ' again', ' now', ' my friend', ' haha', ' lol', ' then'];
const ASK = ['', '', '', '', 'please ', 'now ', 'can you ', 'could you ', 'i want you to ', 'i want ', 'do ', 'try to ', 'you should ', 'let us ', "let's ", 'this means ', 'this one means ', 'this sign means ', 'it means ', 'that means ', 'time to ', 'when i do this ', 'it should be ', 'i said ', 'i meant ', 'just ', 'go ', 'go and ', 'fox ', 'i asked for ', 'for this one ', 'try ', 'show me ', 'give me ', 'i would like ', 'the answer is ', 'it is ', "it's "];
const JOIN = [' ', ' ', ', ', ', ', '. ', '! ', ' - ', ' ... '];
// "no spin" is left out: it reads as "no, spin!" and the game settles it (teach() in game.js): said after a spin, it
// scolds the spin.
const NOT = ["don't ", 'do not ', 'never ', 'stop ', 'not ', 'please don\'t ', 'no more ', "i don't want ", 'i did not say ', "i didn't say ", "i didn't ask for ", 'you should not ', "you shouldn't ", 'not the ', 'not a ', "it's not ", 'it is not ', "that's not ", "this doesn't mean ", 'this is not ', "don't you ", 'quit ', 'enough '];
const INSTEAD = ['', '', 'you should ', 'i want ', 'i meant ', 'it should be ', 'try ', 'do ', 'please ', 'it means ', 'this one is ', 'that was supposed to be ', 'i wanted ', 'you need to ', 'i asked you to ', 'just '];
const NICE = ['nice ', 'good ', 'great ', 'perfect ', 'lovely ', 'beautiful ', 'amazing ', 'awesome ', 'what a ', 'what a great ', 'what a nice ', 'excellent ', 'i love that ', 'i love the ', 'i love your ', 'cool ', 'that was a good ', 'that was a great ', 'best ', 'yes that is a '];
const NASTY = ['bad ', 'terrible ', 'awful ', 'ugly ', 'i hate that ', 'i hate the ', 'wrong ', 'what a bad ', 'that was a bad '];

const SUBJECT = ['this is ', 'that is ', "that's ", 'that was ', 'it is ', "it's ", 'it was ', 'you are ', "you're ", 'you were ', 'this was ', 'what a ', 'such a ', 'omg ', 'wow ', 'oh ', 'i think that is ', 'everything is '];
const VERY = ['', '', '', 'so ', 'very ', 'really ', 'just ', 'super ', 'absolutely ', 'totally ', 'pretty '];
const GOOD = ['good', 'great', 'perfect', 'amazing', 'awesome', 'brilliant', 'correct', 'right', 'lovely', 'beautiful', 'excellent', 'wonderful', 'fantastic', 'cool', 'clever', 'smart', 'talented', 'incredible', 'superb', 'clever fox', 'good fox', 'smart little fox', 'talented fox', 'star', 'what i want', 'what i asked for', 'what i meant', 'the one', 'it'];
const BAD = ['bad', 'wrong', 'terrible', 'awful', 'horrible', 'incorrect', 'silly', 'lazy', 'stupid', 'ugly', 'useless', 'bad fox', 'silly fox', 'lazy fox', 'a mistake', 'not it', 'not right', 'not good', 'not the one', 'not what i want', 'not what i asked for'];
const LOVE = ['i love ', 'i really love ', 'i like ', 'i really like ', 'love ', 'i adore ', 'i enjoy '];
const HATE = ['i hate ', 'i really hate ', "i don't like ", 'i do not like ', "i don't want ", 'i dislike ', "i didn't want "];
const THING = ['it', 'this', 'that', 'this one', 'that one', 'you', 'that trick', 'this trick', 'what you did'];

const NAMES = Object.keys(TRICK_WORDS);
export const normal = text => text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

export function corpus(seed = 7, size = 26000) {
  const rand = random(seed);
  const pick = list => list[Math.floor(rand() * list.length)];
  const word = () => { const trick = pick(NAMES); return [trick, pick(TRICK_WORDS[trick])]; };
  const other = trick => { let t; do t = pick(NAMES); while (t === trick); return pick(TRICK_WORDS[t]); };
  // One slip of the finger, sometimes, in a longer word.
  const slip = text => {
    if (rand() > .18 || text.length < 6) return text;
    const at = 1 + Math.floor(rand() * (text.length - 3));
    if (/[\s,.!']/.test(text[at]) || /[\s,.!']/.test(text[at + 1])) return text;
    if (rand() < .35) return text.slice(0, at) + text[at] + text.slice(at);
    return rand() < .5 ? text.slice(0, at) + text[at + 1] + text[at] + text.slice(at + 2) : text.slice(0, at) + text.slice(at + 1);
  };
  const shapes = [
    [5, () => ({ text: pick(PRAISE) + pick(TAILS), feeling: 'praise', trick: 'none' })],
    [3, () => ({ text: pick(PRAISE) + pick(JOIN) + pick(PRAISE), feeling: 'praise', trick: 'none' })],
    [2, () => ({ text: pick(PRAISE_NOT) + pick(TAILS), feeling: 'praise', trick: 'none' })],
    [6, () => ({ text: pick(SCOLD) + pick(TAILS), feeling: 'scold', trick: 'none' })],
    [3, () => ({ text: pick(SCOLD) + pick(JOIN) + pick(SCOLD), feeling: 'scold', trick: 'none' })],
    [3, () => ({ text: pick(OTHER) + pick(TAILS), feeling: 'other', trick: 'none' })],
    [3, () => ({ text: pick(SUBJECT) + pick(VERY) + pick(GOOD) + pick(TAILS), feeling: 'praise', trick: 'none' })],
    [3, () => ({ text: pick(SUBJECT) + pick(VERY) + pick(BAD) + pick(TAILS), feeling: 'scold', trick: 'none' })],
    [1, () => ({ text: pick(LOVE) + pick(THING) + pick(TAILS), feeling: 'praise', trick: 'none' })],
    [1, () => ({ text: pick(HATE) + pick(THING) + pick(TAILS), feeling: 'scold', trick: 'none' })],
    [6, () => { const [trick, w] = word(); return { text: pick(ASK) + w + pick(TAILS), feeling: 'other', trick }; }],
    [8, () => { const [trick, w] = word(); return { text: pick(SCOLD) + pick(JOIN) + pick(INSTEAD) + w + pick(TAILS), feeling: 'scold', trick }; }],
    [5, () => { const [trick, w] = word(); return { text: pick(NOT) + other(trick) + pick(JOIN) + pick(INSTEAD) + w, feeling: 'scold', trick }; }],
    [2, () => { const [trick, w] = word(); return { text: `${pick(INSTEAD)}${w}${pick([', not ', ' not ', ' instead of ', ', no more ', " and don't "])}${other(trick)}`, feeling: 'scold', trick }; }],
    [2, () => { const [trick, w] = word(); return { text: pick(INSTEAD) + w + ' instead', feeling: 'scold', trick }; }],
    [5, () => { const [, w] = word(); return { text: pick(NOT) + w + pick(TAILS), feeling: 'scold', trick: 'none' }; }],
    [3, () => { const [trick, w] = word(); return { text: pick(PRAISE) + pick(JOIN) + pick(['', '', 'that is a ', 'that is the ', 'that means ', 'this means ', 'good ']) + w, feeling: 'praise', trick }; }],
    [4, () => { const [trick, w] = word(); return { text: pick(NICE) + w + pick(TAILS), feeling: 'praise', trick }; }],
    [1, () => { const [, w] = word(); return { text: pick(NASTY) + w + pick(TAILS), feeling: 'scold', trick: 'none' }; }],
  ];
  const total = shapes.reduce((sum, [n]) => sum + n, 0);
  return Array.from({ length: size }, () => {
    let roll = rand() * total;
    const made = shapes.find(([n]) => (roll -= n) < 0)[1]();
    return { ...made, text: slip(normal(made.text)) };
  });
}
