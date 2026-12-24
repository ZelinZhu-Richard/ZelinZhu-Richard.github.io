// A hand made of numbers: 21 landmarks from finger bends, laid out like MediaPipe's. The demo shows these to the fox in
// place of a camera, and the tests use them. It is a rough model, not a recording of a real hand.
const FINGERS = [
  { base: [-.34, -.94], lengths: [.42, .26, .22], lean: -.12 },
  { base: [-.06, -1], lengths: [.47, .3, .23], lean: -.02 },
  { base: [.2, -.93], lengths: [.43, .28, .22], lean: .08 },
  { base: [.42, -.78], lengths: [.33, .21, .2], lean: .2 },
];
export const HANDS = Object.freeze({
  open: { bends: [0, 0, 0, 0, 0], spread: 1 },
  fist: { bends: [1, 1, 1, 1, 1], spread: 0 },
  peace: { bends: [1, 0, 0, 1, 1], spread: 1.3 },
  point: { bends: [1, 0, 1, 1, 1], spread: 0 },
  horns: { bends: [1, 0, 1, 1, 0], spread: .6 },
  call: { bends: [0, 1, 1, 1, 0], spread: .8 },
  thumb: { bends: [0, 1, 1, 1, 1], spread: 0, turn: -Math.PI / 2 },
  three: { bends: [1, 0, 0, 0, 1], spread: .8 },
});

/** bends: thumb to little finger, 0 straight to 1 closed. turn: radians, clockwise. Units: the palm's length. */
export function hand({ bends, spread = 0, turn = 0, size = .28, at = [.5, .68], aspect = 1 }) {
  const p = [[0, 0, 0]];
  const t = bends[0];
  p.push([-.26, -.22, -.04], [-.46 + .12 * t, -.5, -.08], [-.68 + .46 * t, -.72 + .06 * t, -.12 - .1 * t], [-.86 + .92 * t, -.92 + .2 * t, -.12 - .16 * t]);
  FINGERS.forEach(({ base, lengths, lean }, i) => {
    let [x, y] = base, z = 0, bend = 0;
    const bent = bends[i + 1], way = lean + lean * spread * 1.6;
    p.push([x, y, z]);
    for (const [j, length] of lengths.entries()) {
      bend += bent * [1.35, 1.75, 1.1][j];
      const flat = Math.cos(bend) * length;
      x += Math.sin(way) * flat; y -= Math.cos(way) * flat; z -= Math.sin(bend) * length;
      p.push([x, y, z]);
    }
  });
  const c = Math.cos(turn), s = Math.sin(turn);
  const points = p.map(([x, y, z]) => ({ x: at[0] + (x * c - y * s) * size / aspect, y: at[1] + (x * s + y * c) * size, z: z * size }));
  return { points };
}
/** Which landmarks a drawn hand joins. */
export const BONES = Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]]);
