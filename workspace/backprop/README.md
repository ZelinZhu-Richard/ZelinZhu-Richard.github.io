# Beat Backprop

A neural network as a live figure at `/backprop/`, opened from Fun. One hidden layer of four, 30 to 67 numbers, and nothing hidden: every weight can be dragged, every slope is shown with the arithmetic behind it, and the functions that are running are printed under the figure.

`/backprop/?demo=1` lets backpropagation learn all three jobs in turn, in about 20 seconds.

## One network, three jobs

| Job | In | Out | Where the target comes from |
| --- | --- | --- | --- |
| See (computer vision) | nine pixels | vertical, horizontal or diagonal | a label |
| Read (language) | one word of your sentence | the next word | the sentence itself |
| Act (reinforcement learning) | a cart-pole's position, speed, tilt and spin | push left or right | its own move, weighted by how long the pole stayed up afterwards (REINFORCE) |

`net.js` has the whole network: `forward`, `loss`, `backward`, `update`. All three jobs run it unchanged. `tasks.js` has the jobs, `race.js` the rules of the race, `app.js` the page.

## What is shown

- **Step** does one example: forward, loss, backward, update. The maths follows the chosen weight. The page does this by itself (autoplay) until something is touched, except for reduced motion.
- **Run** uses all the examples at each step (for the pole, eight rounds), ten steps a second so they can be seen.
- **Check** moves the chosen weight by 0.0001 each way and measures the loss again. That slope should match the one from backpropagation; the tests check every weight of all three jobs.
- **Race**: 15 seconds by hand, then backpropagation from the same random weights. A turn ends early when the job is done; if both finish, the faster one wins.
- Keys: 1 to 3 for the job, R to race, right arrow to step, Space to run, N for new weights, A for autoplay. "keys on" turns them off.
- The dotted line for Read is the best any guess from one word can do on that sentence (its conditional entropy).

The pole's score is the mean of six fixed starts, ten seconds at most, taking the likelier push each time. New weights for the pole are drawn again until they fall within two seconds, so there is something to learn.

## Limits

It learns very small things, with plain gradient descent. REINFORCE is noisy: the pole's score jumps about, and now and then 15 seconds is not enough. A learning rate that is too high makes it blow up, which is worth seeing.
