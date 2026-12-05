#!/bin/sh
# Remake the set-C heroes in workspace/scenes/art/ from scratch:
#   camera-hero, headphones-hero, cards-hero, shelf-hero (.webp, 1800 x 1500, and -sm, 900 x 750)
#   sh workspace/scenes/tools/set-c/regenerate_c.sh [KEY ...]       (from the repository root; default: all four)
#
# Each render_<KEY>.py builds its object in Blender 5.2 (Cycles on the GPU, 2048 samples, OIDN) through common.py,
# which loads ../set-b/common.py read-only (and through it ../render_hero.py) for the Research hero's render settings,
# world, camera, shadow catcher and its three lights placed by the same rule; raw renders go to
# workspace/home/_dev/scenes/set-c/ (git-ignored). finish_c.py then runs ../set-b/finish_b.py's finish, which applies
# ../finish.py's rounded edge fade and encoder, and writes previews there. One render at a time: two at once can
# exhaust memory. Nothing is downloaded: geometry and shaders are built by script; the room's modules and set B's
# scripts are imported read-only. BLENDER and PYTHON may be overridden; PYTHON needs numpy and Pillow.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
PYTHON=${PYTHON:-python3}
export PYTHONDONTWRITEBYTECODE=1
keys=${*:-camera headphones cards shelf}
for k in $keys; do
  "$BLENDER" -b --factory-startup -P "$here/render_$k.py" -- --samples 2048
done
# shellcheck disable=SC2086
"$PYTHON" "$here/finish_c.py" $keys
"$PYTHON" "$here/../hero_maps.py"
