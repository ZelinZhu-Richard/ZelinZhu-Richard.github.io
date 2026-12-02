"""Shared set-up for the set-C heroes (camera, headphones, cards, shelf), run inside Blender.

The rig is set B's, unchanged: this module loads ../set-b/common.py read-only (which in turn imports ../render_hero.py
read-only for the Research hero's render settings, dim indigo world, camera and shadow catcher, and places its three
lights by the same rule) and re-exports everything in it. Only the default output folder differs: raw renders go to
workspace/home/_dev/scenes/set-c/ (git-ignored).

Two small helpers are added for the scenes here: `shift()` (the set-A camera's lens shift) and `load()` (a set-B
scene module loaded read-only by path, for its builders and shaders, e.g. the Blog hero's book cloth).
"""
import importlib.util
import os
import sys

sys.dont_write_bytecode = True
SETC = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(SETC)


def load(name, path):
    """Import a module from a file path under its own name (set B's scripts are imported, never run)."""
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


B = load('common_b', os.path.join(TOOLS, 'set-b', 'common.py'))
globals().update({k: v for k, v in vars(B).items() if not k.startswith('__')})
DEV = os.path.join(B.WORKSPACE, 'home', '_dev', 'scenes', 'set-c')


def parse(defaults):
    d = dict(defaults)
    d.setdefault('out', DEV)
    return B.parse(d)


def shift(cam, x=0.0, y=0.0):
    """Lens shift, as set A's camera: moves the framing without turning the camera (no change of perspective)."""
    cam.data.shift_x = x
    cam.data.shift_y = y
    return cam
