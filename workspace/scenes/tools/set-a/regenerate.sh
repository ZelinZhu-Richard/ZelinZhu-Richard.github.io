#!/bin/sh
# Remake the set-A heroes in workspace/scenes/art/ from scratch: about, projects, work, art, fun.
#   sh workspace/scenes/tools/set-a/regenerate.sh [key ...]       (from the repository root; default: all five)
# BLENDER and PYTHON may be overridden; PYTHON needs numpy and Pillow. Each render is Cycles on the GPU at 2048
# samples, 1800 x 1500, denoised (one to eight minutes each on an M4 Pro). Intermediate files go to
# workspace/home/_dev/scenes/set-a/ (git-ignored).
set -eu
here=$(cd "$(dirname "$0")" && pwd)
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
PYTHON=${PYTHON:-/opt/anaconda3/bin/python3}
export PYTHONDONTWRITEBYTECODE=1
keys=${*:-about projects work art fun}

"$PYTHON" "$here/paint_notebook.py"
for k in $keys; do
  "$BLENDER" -b --factory-startup -P "$here/render_set_a.py" -- --key_name "$k"
done
"$PYTHON" "$here/finish_set_a.py" --only "$(echo $keys | tr ' ' ',')"
"$PYTHON" "$here/../hero_maps.py"
