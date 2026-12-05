#!/bin/sh
# Remake the four images in workspace/scenes/art/ from scratch (see ../README.md).
#   sh workspace/scenes/tools/regenerate.sh            (from the repository root)
# BLENDER and PYTHON may be overridden; PYTHON needs numpy and Pillow (and scipy, only to paint the room's sky).
set -eu
here=$(cd "$(dirname "$0")" && pwd)
workspace=$(dirname "$(dirname "$here")")
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
PYTHON=${PYTHON:-/opt/anaconda3/bin/python3}
dev="$workspace/home/_dev"
roomtex="$dev/room/tex"
export PYTHONDONTWRITEBYTECODE=1

# the room's sky panorama (git-ignored; painted by the homepage's own script when missing)
if [ ! -f "$roomtex/sky_pano.png" ]; then
  "$PYTHON" "$workspace/home/assets-src/room/make_textures.py" "$roomtex" --only sky
fi
"$PYTHON" "$here/paint_plates.py" "$dev/scenes/tex"
"$BLENDER" -b --factory-startup -P "$here/render_hero.py" -- --tex "$dev/scenes/tex" --out "$dev/scenes"
"$BLENDER" -b --factory-startup -P "$here/render_footer.py" -- --tex "$roomtex" --out "$dev/scenes"
"$PYTHON" "$here/finish.py" --raw "$dev/scenes"
"$PYTHON" "$here/hero_maps.py"
node --test "$workspace/scenes/tests/"*.test.mjs
