#!/usr/bin/env bash
# Copy the master labkit.py into every lab that imports it, and the shared photo
# assets into the e-commerce labs, so each Docker build context (and local run) has them.
set -e
cd "$(dirname "$0")"
KIT_LABS="lab18 lab19 lab20 lab21 lab22 lab10 lab11 lab12 lab13 lab14 lab15 lab16 lab17 lab23 lab24 lab25 lab34 lab35 lab36 lab37 lab38 lab39 lab40 lab41 lab42 lab43"
PHOTO_LABS="lab10 lab11 lab12 lab13 lab14 lab15 lab16 lab17 lab23 lab24 lab25 lab38 lab39 lab40 lab41 lab42 lab43"
for d in $KIT_LABS; do
  cp labkit.py "$d/labkit.py"
done
for d in $PHOTO_LABS; do
  mkdir -p "$d/assets"
  # flat photo files (jpg/png/webp) only — not ATTRIBUTIONS.json
  find assets/products -maxdepth 1 -type f \( -name '*.jpg' -o -name '*.png' -o -name '*.webp' \) \
    -exec cp {} "$d/assets/" \;
done
for d in lab39 lab40 lab41 lab42 lab43; do cp sqlikit.py "$d/sqlikit.py"; done
echo "labkit.py synced into: $KIT_LABS"
echo "photo assets synced into: $PHOTO_LABS"
