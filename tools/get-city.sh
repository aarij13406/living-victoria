#!/bin/sh
# Install the baked city (about 200 MB for Boston), from a release or a local file:
#   tools/get-city.sh                        download the version pinned in cities/<CITY>/tiles.env
#   tools/get-city.sh path/to/city.tar       use a file you already have
set -e
cd "$(dirname "$0")/.."; . tools/city.sh
[ -f "$CITY_DIR/tiles.env" ] || { echo "$CITY has no published tiles ($CITY_DIR/tiles.env is missing); build them with: npm run bake"; exit 1; }
. "$CITY_DIR/tiles.env"
BASE=${CITY_URL:?"$CITY_DIR/tiles.env does not say where the tiles are published (CITY_URL)"}
T=${1:-}; if [ -z "$T" ]; then mkdir -p release; T=release/$CITY_FILE; [ -s "$T" ] || { echo "downloading $BASE/$CITY_FILE"; curl -fL --retry 3 -o "$T.part" "$BASE/$CITY_FILE"; mv "$T.part" "$T"; }; fi
echo "$CITY_SHA256  $T" | sha256sum -c - || { echo "checksum mismatch"; exit 1; }
P=$(dirname "$TILES"); mkdir -p "$P"; rm -rf "$TILES.new"; mkdir "$TILES.new"; tar -xf "$T" -C "$TILES.new" --strip-components=1
rm -rf "$TILES.old"; [ -d "$TILES" ] && mv "$TILES" "$TILES.old"; mv "$TILES.new" "$TILES"; rm -rf "$TILES.old"
chmod -R a+rX "$TILES"; echo "city $CITY_FILE installed"
# the HD picture map, for a city that has one
if [ -f "$CITY_DIR/still.env" ]; then . "$CITY_DIR/still.env"; S=release/$STILL_FILE; mkdir -p release; [ -s "$S" ] || { curl -fL --retry 3 -o "$S.part" "$STILL_URL/$STILL_FILE"; mv "$S.part" "$S"; }
  echo "$STILL_SHA256  $S" | sha256sum -c - || { echo "checksum mismatch"; exit 1; }; rm -rf "$TILES/still"; tar -xf "$S" -C "$TILES"; echo "HD map $STILL_FILE installed"; fi
# the 3D views that can be spun on any computer
if [ -f "$CITY_DIR/spin.env" ]; then . "$CITY_DIR/spin.env"; S=release/$SPIN_FILE; [ -s "$S" ] || { curl -fL --retry 3 -o "$S.part" "$SPIN_URL/$SPIN_FILE"; mv "$S.part" "$S"; }
  echo "$SPIN_SHA256  $S" | sha256sum -c - || { echo "checksum mismatch"; exit 1; }; rm -rf "$TILES/spin"; tar -xf "$S" -C "$TILES"; echo "3D views $SPIN_FILE installed"; fi
