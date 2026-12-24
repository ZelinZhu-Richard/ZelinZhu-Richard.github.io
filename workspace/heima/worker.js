// The film off the page's thread: the homepage builds its own 3D scene while the intro plays.
import { startLoop } from './loop.js';

let loop = null;
const waiting = [];
self.onmessage = async ({ data: { call, args } }) => {
  if (call === 'start') {
    try {
      const made = await startLoop(args[0], args[1], event => self.postMessage(event));
      loop = made;
      for (const [name, values] of waiting.splice(0)) loop[name](...values);
    } catch (error) {
      self.postMessage({ type: 'error', message: String(error?.message || error) });
    }
  } else if (loop) loop[call](...args);
  else waiting.push([call, args]);
};
