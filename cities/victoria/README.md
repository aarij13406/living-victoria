# Living Victoria

Greater Victoria in 3D, from the Inner Harbour to Swartz Bay, on live open data. By [UVEC, the UVic Entrepreneurship Club](https://www.uvec.ca).
Built on [Living Boston](https://github.com/RealMithrandir/living-boston) by Philip Anderson, part of [Living World](https://world.pja.fyi).
Several BC feeds were written for [Living Okanagan](https://github.com/stmorris13-YLW/living-okanagan).

- **Moving:** BC Transit buses, aircraft, ferries and ships.
- **Local:** Victoria Harbour tide, Swartz Bay sailings, weather and alerts, air quality, DriveBC roads and cameras, wildfires.
- **Form:** OpenStreetMap and Overture buildings; ground and missing heights from Natural Resources Canada's laser survey where it covers.

Build the map: Actions > Build Victoria > Run workflow. Run it here: `CITY=victoria sh tools/get-city.sh && CITY=victoria npm run dev`.
Sources and what has been tested: `registry/sources.json`.

Put it online: `deploy/victoria.sh` sets up one small server behind a Cloudflare Tunnel, and keeps it up to date with this repository.
