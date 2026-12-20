# Living Chattanooga

**A miniature Chattanooga that runs on the real city's live data, from the river to Lookout Mountain.** CARTA buses, Bike Chattanooga docks, aircraft at Lovell Field, the Tennessee River stage and the weather at CHA move with the real city.

This repository is a city fork of the Living Boston engine. `cities/boston/` and `cities/seattle/` stay as engine references. About still shows **Built on Living Boston** and **Part of [Living World](https://world.pja.fyi)**.

The place is `cities/chattanooga/`: downtown, the North Shore, the Tennessee River, Lookout Mountain, Signal Mountain and CHA.

## Run it

```sh
npm install
echo "CITY=chattanooga" >> .env
npm run bake      # needs uv; merges Tennessee and Georgia OSM, then builds the map
npm run dev       # http://localhost:5173
```

The bake needs [uv](https://docs.astral.sh/uv/), several GB of disk, and a few minutes. All of it runs on Linux and macOS, and on Windows inside WSL.

## What is live

Worldwide feeds already run for any city: aircraft, ships, weather, sky, earthquakes and wildlife.

Chattanooga adds:

- CARTA vehicle positions (GTFS-realtime)
- Weather at KCHA, NWS alerts for Hamilton, Marion and Walker counties, and storm reports from MRX
- Tennessee River stage at NOAA gauge CHAT1, plus USGS creek gauges
- Bike Chattanooga docks
- Mapped city permits and TDOT SmartWay road events

TDOT cameras need a signed video agreement and are not shown. The ChattaData 311 CSV is delayed and lists street addresses, so it is not mapped.

Every feed has a record in `cities/chattanooga/registry/`. Probe one with `CITY=chattanooga npm run probe -- '<id>' 10`.

## Start another city

A city is one folder, `cities/<id>/`. See [docs/NEW_CITY.md](docs/NEW_CITY.md). The engine default remains Boston when `CITY` is unset; this fork sets `CITY=chattanooga` in `.env.example`, the Dockerfile and Compose.

Keep the OpenStreetMap attribution with the tiles. The default aircraft feed is for personal, non-commercial use.
