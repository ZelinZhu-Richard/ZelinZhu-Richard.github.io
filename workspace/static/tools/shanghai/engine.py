"""A small model of the page's engine (life.js), for the previews and for the still dragon: it runs an actor's
script in fixed time steps, as the page does, and says where the actor is, which frame it shows, how it is turned and
how visible it is. Nothing here ships; it only lets the tools judge what the page will show, without a browser.

What it models (life.js and the agreed additions, README.md "The scene contract"):

- walk, play, wait, hide, face, teleport, as life.js runs them (a walk's frames turn by distance, `stride`);
- path: {"do": "path", "via": [[x, y], ...], "speed", "cycle", "scale"?, "alpha"?}: the actor follows a Catmull-Rom
  curve from where it is through the via points at a steady speed along the curve; it faces the way it moves;
- alpha on any step: the actor's opacity eases (smoothstep) from what it was to the step's alpha over the step;
  on a teleport it is set at once; fade: {"do": "fade", "alpha", "seconds"};
- chain actors: the head's path is recorded (the trail; a teleport starts it afresh), and dragon.chain_pieces()
  places the body on it.
"""
import numpy as np

DT = 1.0 / 30.0


def catmull(points, n=16, heading=None):
    """A uniform Catmull-Rom curve through points, as life.js crPath draws it: the end points mirrored, or, given
    the heading the actor already has, the first one placed behind it along that heading (so a path goes on
    smoothly from the step before): a dense polyline."""
    P = np.asarray(points, np.float64)
    if len(P) < 2:
        return P
    if heading is not None and (heading[0] or heading[1]):
        h = np.asarray(heading, np.float64)
        far = float(np.hypot(*(P[1] - P[0])))
        first = P[0] - h / (np.hypot(*h) + 1e-12) * far
    else:
        first = P[0] * 2 - P[1]
    Q = np.vstack([first, P, P[-1] * 2 - P[-2]])
    out = [P[0]]
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
        for t in np.linspace(0, 1, n + 1)[1:]:
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
                              (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return np.array(out)


def _smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


class Actor:
    def __init__(self, spec, cycles, seed, T=900.0, start=0.0):
        self.spec = spec
        self.cycles = cycles
        self.rng = np.random.default_rng(seed)
        self.chain = spec.get('kind') == 'chain'
        self.states = []          # one per step of DT: (x, y, scale, frame, flip, alpha, hidden, cycle phase)
        self.trail_marks = []     # for a chain: the index where each trail starts (after a teleport)
        self.run(T + start, start)

    def run(self, T, start):
        self._head = (0.0, 0.0)
        sp, steps = self.spec, self.spec['script']
        back = [s for s in steps[::-1]]
        at = next((s for s in back if 'to' in s), None)
        if at is None:
            at = next((s for s in back if 'via' in s), None)
            x, y = (at['via'][-1] if at else (0.0, 0.0))
        else:
            x, y = at['to']
        sc = next((s['scale'] for s in back if 'scale' in s), sp.get('scale', 1.0))
        alpha = 1.0
        dirn = 1
        frame = None
        cyc = None
        ph = 0.0
        hidden = False
        i = -1
        t = 0.0
        n_steps = int(T / DT)
        mark = 0
        st = None
        dur = 0.0
        u = 0.0
        a0 = alpha
        pts = None
        s_len = None

        def enter():
            nonlocal i, st, dur, u, cyc, ph, hidden, x, y, sc, alpha, dirn, a0, pts, s_len, frame, mark
            i = (i + 1) % len(steps)
            st = steps[i]
            u = 0.0
            dur = 0.0
            a0 = alpha
            c = self.cycles.get(st.get('cycle')) if st.get('cycle') else None
            hidden = st['do'] == 'hide'
            if c is not None:
                if st.get('cycle') != cyc or st['do'] not in ('walk', 'path'):
                    ph = 0.0
                cyc = st['cycle']
            if st.get('frame'):
                frame = st['frame']
            d = st['do']
            if d == 'walk':
                self._from = (x, y, sc)
                dur = float(np.hypot(st['to'][0] - x, st['to'][1] - y)) / max(st.get('speed', 1), 1e-3)
                m = float(np.hypot(st['to'][0] - x, st['to'][1] - y))
                if m:
                    self._head = ((st['to'][0] - x) / m, (st['to'][1] - y) / m)
                if abs(st['to'][0] - x) > 0.5:
                    dirn = 1 if st['to'][0] > x else -1
            elif d == 'path':
                self._from = (x, y, sc)
                pts = catmull([(x, y)] + [tuple(p) for p in st['via']], heading=self._head)
                seg = np.hypot(*(pts[1:] - pts[:-1]).T)
                s_len = np.concatenate([[0.0], np.cumsum(seg)])
                dur = s_len[-1] / max(st.get('speed', 1), 1e-3)
            elif d == 'play':
                dur = (len(c['frames']) / c['fps']) * st.get('times', 1) if c else 0.0
            elif d in ('wait', 'hide'):
                lo, hi = st['seconds']
                dur = float(self.rng.uniform(lo, hi))
            elif d == 'fade':
                dur = float(st.get('seconds', 1.0))
            elif d == 'face':
                dirn = -1 if st['dir'] == 'left' else 1
            elif d == 'teleport':
                self._head = (0.0, 0.0)
                x, y = st['to']
                if 'scale' in st:
                    sc = st['scale']
                if 'alpha' in st:
                    alpha = a0 = st['alpha']
                mark = len(self.states)
                self.trail_marks.append(mark)

        enter()
        for k in range(n_steps):
            left = DT
            guard = 0
            while left > 1e-9 and guard < 2 * len(steps) + 4:
                rem = dur - u
                if rem > 1e-9:
                    du = min(left, rem)
                    u += du
                    left -= du
                    k_ = u / dur if dur > 0 else 1.0
                    d = st['do']
                    c = self.cycles.get(st.get('cycle')) if st.get('cycle') else None
                    if d == 'walk':
                        fx, fy, fs = self._from
                        x = fx + (st['to'][0] - fx) * k_
                        y = fy + (st['to'][1] - fy) * k_
                        if 'scale' in st:
                            sc = fs + (st['scale'] - fs) * k_
                        if c:
                            ph += du * st['speed'] / (c['stride'] * sc if c.get('stride') else
                                                      st['speed'] / c['fps'] * sc / max(fs, 1e-3))
                    elif d == 'path':
                        fx, fy, fs = self._from
                        sd = k_ * s_len[-1]
                        x = float(np.interp(sd, s_len, pts[:, 0]))
                        y = float(np.interp(sd, s_len, pts[:, 1]))
                        x2 = float(np.interp(min(s_len[-1], sd + 2.0), s_len, pts[:, 0]))
                        y2 = float(np.interp(min(s_len[-1], sd + 2.0), s_len, pts[:, 1]))
                        mm = float(np.hypot(x2 - x, y2 - y))
                        if mm > 1e-6:
                            self._head = ((x2 - x) / mm, (y2 - y) / mm)
                            if abs(self._head[0]) > 0.3:
                                dirn = 1 if x2 > x else -1
                        if 'scale' in st:
                            sc = fs + (st['scale'] - fs) * k_
                        if c:
                            ph += du * c['fps'] * (fs / max(sc, 1e-3) if not c.get('stride') else
                                                   st['speed'] / (c['stride'] * sc) / c['fps'])
                    elif c is not None and d in ('play', 'wait'):
                        ph += du * c['fps']
                    if 'alpha' in st and d != 'teleport':
                        alpha = a0 + (st['alpha'] - a0) * _smooth(k_)
                    if c is not None:
                        nfr = len(c['frames'])
                        j = int(np.floor(ph))
                        if d == 'play':
                            j = min(j, nfr * st.get('times', 1) - 1) % nfr
                        else:
                            j = j % nfr
                        frame = c['frames'][j]
                    if dur - u > 1e-9:
                        break
                if left <= 1e-9:
                    break
                guard += 1
                enter()
            self.states.append((x, y, sc, frame, dirn < 0, alpha, hidden, cyc))
        self.t0 = start

    def at(self, t):
        k = int((t + self.t0) / DT)
        k = min(max(k, 0), len(self.states) - 1)
        x, y, sc, frame, flip, alpha, hidden, cyc = self.states[k]
        if hidden or frame is None or alpha <= 0.002:
            return None
        return dict(frame=frame, x=x, y=y, s=sc, flip=flip, alpha=alpha, cycle=cyc, k=k)

    def trail(self, t, length):
        """A chain's head trail at t, newest first, back to `length` px (or to the last teleport)."""
        k = int((t + self.t0) / DT)
        k = min(max(k, 0), len(self.states) - 1)
        m = max([mk for mk in self.trail_marks if mk <= k] or [0])
        pts = []
        tot = 0.0
        for j in range(k, m - 1, -1):
            p = self.states[j][:2]
            if pts:
                tot += float(np.hypot(p[0] - pts[-1][0], p[1] - pts[-1][1]))
            if not pts or abs(p[0] - pts[-1][0]) + abs(p[1] - pts[-1][1]) > 0.2:
                pts.append(p)
            if tot > length:
                break
        return pts
