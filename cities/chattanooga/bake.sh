#!/bin/sh
# Greater Chattanooga straddles the Tennessee–Georgia line. Tennessee's OSM extract stops at 35°N, so this
# recipe downloads both states, merges them in ID order, then runs the worldwide bake. Run through `npm run bake`.
set -e
: "${ROOT:?run this with: npm run bake}"; cd "$ROOT"
export PATH="$HOME/.local/bin:$PATH"
B=tools/bake
mkdir -p "$G/osm" "$G/overture" "$G/ras" "$G/ras3dep" "$G/misc" "$OUT" "$ROOT/data"
V=$ROOT/.geo/venv-world
[ -x "$V/bin/python" ] || { uv venv -q --python 3.12 "$V"; uv pip install -q --python "$V/bin/python" -r $B/requirements.txt; }
PY=$V/bin/python
[ -n "$(ls "$G/ras3dep"/*dtm*.tif 2>/dev/null)" ] || "$PY" cities/chattanooga/bake/fetch_3dep.py "$G/ras3dep"
get() { [ -s "$2" ] || { echo "downloading $1"; curl -fSL --retry 3 -o "$2.part" "$1" && mv "$2.part" "$2"; }; }
get https://download.geofabrik.de/north-america/us/tennessee-latest.osm.pbf "$G/osm/tennessee.osm.pbf"
get https://download.geofabrik.de/north-america/us/georgia-latest.osm.pbf "$G/osm/georgia.osm.pbf"
[ -s "$G/osm/region.osm.pbf" ] || "$PY" - "$G/osm/tennessee.osm.pbf" "$G/osm/georgia.osm.pbf" "$G/osm/region.osm.pbf" <<'PY'
import sys, osmium
src_a, src_b, dest = sys.argv[1], sys.argv[2], sys.argv[3]

def stream(path, kind):
    for o in osmium.FileProcessor(path):
        if kind == 'n':
            if o.is_node(): yield o
            else: break
        elif kind == 'w':
            if o.is_way(): yield o
            elif o.is_relation(): break
        elif o.is_relation():
            yield o

def merge(kind, write):
    ia, ib = stream(src_a, kind), stream(src_b, kind)
    xa, xb = next(ia, None), next(ib, None)
    n = 0
    while xa is not None or xb is not None:
        if xb is None or (xa is not None and xa.id < xb.id):
            write(xa); xa = next(ia, None)
        elif xa is None or xb.id < xa.id:
            write(xb); xb = next(ib, None)
        else:
            write(xa); xa = next(ia, None); xb = next(ib, None)
        n += 1
    return n

writer = osmium.SimpleWriter(dest)
nn = merge('n', writer.add_node)
nw = merge('w', writer.add_way)
nr = merge('r', writer.add_relation)
writer.close()
print(f'merged {nn} nodes, {nw} ways, {nr} relations into {dest}')
PY
exec sh tools/bake/world.sh
