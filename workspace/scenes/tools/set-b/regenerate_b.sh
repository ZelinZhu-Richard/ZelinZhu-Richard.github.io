#!/bin/sh
# Remake the set-B heroes in workspace/scenes/art/ from scratch:
#   blog-hero, daily-hero, skills-hero, colophon-hero, lost-hero (.webp, 1800 x 1500, and -sm, 900 x 750)
#   sh workspace/scenes/tools/set-b/regenerate_b.sh [KEY ...]       (from the repository root; default: all five)
#
# Each render_<KEY>.py builds its object in Blender 5.2 (Cycles on the GPU, 2048 samples, OIDN) through common.py,
# which imports ../render_hero.py read-only for the Research hero's render settings, world, camera and shadow
# catcher and places its three lights by the same rule; raw renders go to workspace/home/_dev/scenes/set-b/
# (git-ignored). finish_b.py then applies ../finish.py's rounded edge fade and encoder and writes previews there.
# Nothing is downloaded: geometry and shaders are built by script; the room's modules are imported read-only.
# BLENDER and PYTHON may be overridden; PYTHON needs numpy and Pillow.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
PYTHON=${PYTHON:-python3}
export PYTHONDONTWRITEBYTECODE=1
keys=${*:-blog daily skills colophon lost}
for k in $keys; do
  "$BLENDER" -b --factory-startup -P "$here/render_$k.py" -- --samples 2048
done
# shellcheck disable=SC2086
"$PYTHON" "$here/finish_b.py" $keys
"$PYTHON" "$here/../hero_maps.py"
