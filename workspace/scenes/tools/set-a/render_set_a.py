"""Render one set-A hero (About, Projects, Work, Art, Fun) with the Research hero's pipeline.

    Blender -b --factory-startup -P workspace/scenes/tools/set-a/render_set_a.py -- --key_name about
            [--samples N] [--res 1800x1500] [--out DIR] [--cam_az DEG --cam_el DEG --cam_dist M --shift_x F ...]

key_name is one of about, projects, work, art, fun; the scene is built by scene_<key_name>.py (geometry, lights,
camera). Writes <out>/<key>-hero-raw.png (16-bit RGBA, straight alpha) and <key>-hero-raw.npy (float16, top row
first) for finish_set_a.py. Default out: workspace/home/_dev/scenes/set-a (git-ignored).
"""
import importlib
import os
import sys
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import common as C  # noqa: E402

KEYS = ('about', 'projects', 'work', 'art', 'fun')


def main():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    key = a[a.index('--key_name') + 1] if '--key_name' in a else None
    if key not in KEYS:
        sys.exit(f'--key_name must be one of {KEYS}')
    mod = importlib.import_module('scene_' + key)
    opt = C.parse(mod.DEFAULTS)
    t0 = time.time()
    C.RL.reset_scene()
    C.RH.setup_render(opt)
    C.RH.setup_world()
    mod.build(opt)
    print(f'{key}: built in {time.time() - t0:.1f}s')
    C.render(opt, key)
    print(f'{key}: rendered in {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
