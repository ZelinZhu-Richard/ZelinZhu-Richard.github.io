// The race's rules, with no page in them: the same start for both, fifteen seconds each.
export const SECONDS = 15;
export const STEPS_A_SECOND = 10;                                // slow on purpose, so the steps can be seen
export const better = (task, a, b) => (task.lower ? a < b : a > b);
export const reached = (task, score) => (task.lower ? score <= task.goal : score >= task.goal);
export const show = (task, score) => (!Number.isFinite(score) ? '∞' : task.lower ? score.toFixed(3) : `${score.toFixed(1)} s`);

/** The closing words, a headline and the numbers. you and algo: the scores; youTook and seconds: how long each had; steps: what backpropagation took. */
export function verdict(task, { you, youTook, algo, steps, seconds, weights }) {
  const what = task.lower ? 'loss' : 'balance time', took = `${steps} steps in ${seconds.toFixed(1)} s, all ${weights} numbers at once`;
  const scores = `Your ${what}: ${show(task, you)}. Backprop: ${show(task, algo)}, with ${took}.`;
  if (reached(task, you) && reached(task, algo)) return [youTook <= seconds ? 'You were faster.' : 'Backprop was faster.', `You both got it right: you in ${youTook.toFixed(1)} s, backprop with ${took}.`];
  if (show(task, you) === show(task, algo)) return ['A draw.', scores];
  return better(task, you, algo) ? ['You beat it.', scores] : ['Backprop wins.', scores];
}
