# Living Chattanooga

**A miniature Chattanooga that runs on the real city's live data, from the river to Lookout Mountain.** CARTA buses, Bike Chattanooga docks, aircraft at Lovell Field, the Tennessee River stage and the weather at CHA move with the real city.

Part of [Living World](https://world.pja.fyi), a globe of places other people have built. Built on [Living Boston](https://github.com/RealMithrandir/living-boston).

**Build your own city:** [Start a city](docs/NEW_CITY.md). One folder holds the place; the worldwide bake builds its map from open data.

![Downtown Chattanooga, the Tennessee River and Lookout Mountain as a 3D miniature](docs/media/skyline.jpg)

It began as a question: what would a city look like if its open data were not a dashboard but a place? Living Chattanooga puts the river, the buses, the docks, the airport and the weather in one scene you can look at for an hour.

| | |
|---|---|
| ![Downtown Chattanooga after dark](docs/media/night.jpg) | ![Lovell Field, Chattanooga Metropolitan Airport](docs/media/cha.jpg) |
| ![Walnut Street Bridge and Coolidge Park](docs/media/river.jpg) | ![Snow preview over downtown](docs/media/snow.jpg) |
| ![Lookout Mountain above the river bend](docs/media/lookout.jpg) | ![A CARTA bus in downtown](docs/media/bus.jpg) |
| ![Greater Chattanooga, the Moccasin Bend and Lookout Mountain](docs/media/whole.jpg) | ![North Shore across the Tennessee River](docs/media/northshore.jpg) |

## What it does

- **A real place.** Buildings, streets, rail, the Tennessee River, Lookout Mountain, Signal Mountain and CHA come from OpenStreetMap, Overture Maps and USGS elevation, baked for greater Chattanooga, including the Georgia side of Lookout.
- **Real motion.** CARTA buses move where they are. Aircraft around Lovell Field and vessels on the river come from the worldwide feeds. Bike Chattanooga docks fill and empty with the live station list.
- **Real conditions.** Sun, moon, cloud, rain, snow, visibility and wind shape the scene. The 48-hour forecast, precipitation radar and air quality follow the same live feeds. The weather line shows the AirNow AQI, and local AirNow monitors appear on the map. The river in the model rises and falls with the NOAA gauge at Chattanooga.
- **A city that notices things.** Rules read across sources: the river at action or flood stage, an NWS warning, gusts at Lovell Field. Each note says whether it is observed and what it rests on.
- **Neighborhoods, permits and roads.** Association areas, mapped city permits, TDOT SmartWay events and GDOT events on the Georgia side sit on the map. CARTA stops show predicted arrivals. TDOT cameras stay off: they need a signed video agreement. The 311 CSV is delayed and lists street addresses, so it is not mapped. Satellite fire detections appear when a pass sees one inside the city. Safecast is watched and drawn only if a current local reading appears.
- **Also:** search, neighborhoods, saved views, weather and time previews, playback, ambient mode, source health.

Every item shows its source, its age, and whether it is *observed, estimated, scheduled, historical* or *simulated*.

## Run it

Needs Node 22.12 or newer. Node 20.19 and later 20 releases also work.

```sh
git clone https://github.com/twinfile/living-chattanooga && cd living-chattanooga
npm install
npm run bake      # needs uv; merges Tennessee and Georgia OSM, then builds the map
npm run build
npm start         # http://localhost:8787
```

`.env.example` already sets `CITY=chattanooga`. No keys are needed. `npm run dev` gives hot reload on port 5173.

The bake needs [uv](https://docs.astral.sh/uv/), several GB of disk, and a few minutes. All of it runs on Linux and macOS, and on Windows inside WSL.

**Deploy it** on a small server with Docker and Cloudflare: [docs/DEPLOY.md](docs/DEPLOY.md).

## How it works

```
 public sources ──► adapters ──► store ──► one shared stream ──► browser
                       │           ├──► rules ──► observations
                       │           └──► SQLite history
 OSM · Overture · elevation ──► bake ──► compressed tiles ──► browser
```

Three.js with hand-written shaders, one Node process, SQLite, server-sent events. Everything about this place is in `cities/chattanooga/`. `cities/boston/` and `cities/seattle/` stay as engine references. Details: [ARCHITECTURE.md](ARCHITECTURE.md), [writing an adapter](docs/ADAPTERS.md).

## Data

The records live in `cities/chattanooga/registry/` and `registry/engine.json`. Probe one with `CITY=chattanooga npm run probe -- '<id>' 10`.

Chattanooga feeds in use: CARTA vehicle positions, stops and trip updates, weather at KCHA, the 48-hour forecast, radar, air quality, AirNow monitors, NWS alerts for Hamilton, Marion and Walker counties, storm reports from MRX and FFC, Tennessee River stage at NOAA gauge CHAT1, USGS creek gauges, Bike Chattanooga, mapped permits, TDOT SmartWay events, GDOT road events, FIRMS fire detections, a Safecast watch, NOAA space weather, US holidays that apply in Tennessee or Georgia, and baked neighborhood areas. The bake lays USGS 3DEP LiDAR ground elevation over the worldwide elevation tiles where those rasters cover the city.

Worldwide feeds: aircraft, ships, Open-Meteo, sky, earthquakes and iNaturalist.

Privacy: no named people, no 311 street addresses, no camera video.

## Other cities

A city is one folder, `cities/<id>/`. To start yours, follow [docs/NEW_CITY.md](docs/NEW_CITY.md). The engine default remains Boston when `CITY` is unset; this fork sets Chattanooga in `.env.example`, the Dockerfile and Compose.

Keep the OpenStreetMap attribution with the tiles. The default aircraft feed is for personal, non-commercial use.

About still shows **Built on Living Boston** and **Part of Living World**. That credit is how people find the other places.

## Using it

Drag to pan, right-drag to turn and tilt, scroll to zoom. On touch, pinch and twist. Click anything; double-click a vehicle to ride along.
`/` search · `L` layers · `P` places · `T` time and playback · `M` ambient · `H` hide interface · `?` about

## Known limits

- Building heights come from mapped values or from the kind of building. Trees, lit windows and some street detail are stylized.
- CARTA vehicles follow GTFS-realtime. Stop arrivals come from trip updates. The Incline is drawn from OpenStreetMap; its cars appear only if they are in the vehicle feed.
- River stage is the NOAA gauge at Chattanooga, not a survey of every bank.
- No TDOT cameras, and no live 311 map.

## Development

`npm test` · `npm run typecheck` · `CITY=chattanooga npm run probe -- 'carta|river|bike' 20`

Code is [MIT](LICENSE). Data keeps its own licenses. Not affiliated with or endorsed by CARTA, the City of Chattanooga or any data provider. Not for navigation or safety decisions.
