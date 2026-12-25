#!/bin/sh
# Victoria's recipe: the worldwide one (tools/bake/world.sh) with Natural Resources Canada's laser survey put in before the
# city is built: the ground, and the height of buildings that have none recorded. Run through `npm run bake`.
# If the survey cannot be reached or does not cover the place, the city is built without it, as any other.
set -e
: "${ROOT:?run this with: npm run bake}"; cd "$ROOT"; B=tools/bake
mkdir -p "$G/overture" "$G/ras"
V=$ROOT/.geo/venv-world; PY=$V/bin/python
[ -x "$PY" ] || { uv venv -q --python 3.12 "$V"; uv pip install -q --python "$PY" -r $B/requirements.txt; }
[ -s "$G/overture/water.parquet" ] || "$PY" $B/fetch_overture.py "$G/overture"
if [ ! -s "$G/lidar.done" ]; then "$PY" cities/victoria/bake/lidar.py "$G" && date > "$G/lidar.done" || echo "::warning::the laser survey was not used; heights are estimates"; fi
# the OpenStreetMap extract, patiently: its server turns builders away now and then. The second is OpenStreetMap France's copy.
mkdir -p "$G/osm"
if [ ! -s "$G/osm/region.osm.pbf" ] && [ ! -s "$G/osm/layers.pkl" ]; then
  for u in https://download.geofabrik.de/north-america/canada/british-columbia-latest.osm.pbf https://download.openstreetmap.fr/extracts/north-america/canada/british_columbia-latest.osm.pbf; do
    curl -fSL --no-progress-meter --connect-timeout 30 --retry 6 --retry-delay 20 --retry-all-errors -o "$G/osm/region.part" "$u" && [ "$(wc -c < "$G/osm/region.part")" -gt 50000000 ] && mv "$G/osm/region.part" "$G/osm/region.osm.pbf" && break
    echo "$u did not answer"
  done
fi
# the ground from the survey, filled from the open elevation tiles; those have a few senseless values over the sea here (down to -22 km)
[ -s "$G/ras/dtm10f.npy" ] || { "$PY" $B/fill_dtm.py "$G/ras"; "$PY" cities/victoria/bake/ground.py "$G/ras/dtm10f.npy"; }
sh $B/world.sh
"$PY" cities/victoria/bake/tours.py "$OUT" || echo "::warning::uvec.ca could not be read; the city has no tours"
