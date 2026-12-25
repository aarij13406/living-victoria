# Data sources

Generated 2026-12-25 19:39 UTC by `npm run registry` from the registry files. Do not edit by hand; edit the registry.

**21 sources investigated.** 18 integrated with no credentials, 3 integrated but waiting for a key, 0 baked into the city, 0 verified but not integrated, 0 restricted by terms or access, 0 unavailable, 0 rejected.

Classes: *live*, *near-real-time*, *scheduled*, *historical*, *static*, *simulated*. "Age" is how old the newest observation was when we last heard from the source. Full fields (endpoints, limits, licenses, caveats) are in the registry files and in the app under data sources.

## Waiting for a key

| Source | What it adds | To activate |
|---|---|---|
| Birds | JSON | EBIRD_API_KEY |
| AIS Stream | AIS position and static messages over websocket | AISSTREAM_API_KEY (free at aisstream.io) |
| AISHub data exchange | Latest vessel positions JSON | AISHUB_USERNAME (run and share an AIS receiver) |

## Integrated (18)

| Source | Provider | Class | State | Age | Response | License | Known limitations |
|---|---|---|---|---|---|---|---|
| [Live aircraft positions (adsb.fi, fallback adsb.lol)](https://github.com/adsbfi/opendata) | adsb.fi / adsb.lol | live | – | – | ~0.2 s HTTP, position a… | adsb.fi: personal, non-commercial use, must cite and link a… | PIA, LADD, military, government, police, medical and unowned rotorcraft are withheld. Private aircraft carry a salted id and no registratio… |
| [Who builds in Victoria](https://www.uvec.ca/map) | UVEC, the UVic Entrepreneurship Club | static | – | – | – | UVEC’s own; used by the club that publishes it | Kept by hand by students from public pages; can be out of date. Places with no public address are left off. |
| [The UVEC events calendar](https://luma.com/uvec) | UVEC, the UVic Entrepreneurship Club | scheduled | – | – | – | UVEC’s own; used by the club that publishes it | Events of UVEC and of others it lists. |
| [Earthquakes](https://earthquake.usgs.gov/fdsnws/event/1/) | USGS | live | – | – | 0.29 s | US Government work, public domain | Small events can appear hours later, after review. |
| [Wildfires and their perimeters](https://catalogue.data.gov.bc.ca/dataset/bc-wildfire-fire-locations-current) | BC Wildfire Service | near-real-time | – | – | – | Open Government Licence – British Columbia (as reported; re… | Never a source for evacuation alerts or orders. Not yet polled for Victoria. |
| [Wildlife seen in the last 48 h](https://api.inaturalist.org/v2/docs/) | iNaturalist | near-real-time | – | – | 0.69 to 1.2 s | per observation, mostly CC BY-NC | People excluded by taxon. Positions rounded to 100 m, obscured ones to 0.1 degree and kept obscured. No observer names; photos only when CC… |
| [Highway cameras](https://catalogue.data.gov.bc.ca/dataset/bc-highwaycams) | Province of British Columbia, DriveBC | near-real-time | – | – | – | Open Government Licence – British Columbia (as reported; re… | The addresses are those of the public DriveBC site, not a documented interface. Not yet polled for Victoria. |
| [Provincial highway conditions (DriveBC)](https://api.open511.gov.bc.ca/help) | BC Ministry of Transportation and Trans… | near-real-time | – | – | – | Open Government Licence – British Columbia (as reported; re… | City streets are not covered. |
| [Asteroid close approaches](https://ssd-api.jpl.nasa.gov/doc/cad.html) | NASA JPL CNEOS | scheduled | – | – | 0.36 to 0.64 s | US Government work, public domain | Sizes are a range inferred from brightness. |
| [Moon, planets, meteor showers, eclipses](https://www.imo.net/) | Computed (Meeus; JPL approximate elemen… | scheduled | – | – | – | own computation | Moon 0.02 degree, planets a few arcminutes; planet magnitudes rough. |
| [Satellites overhead and ISS/Tiangong/Hubble passes](https://celestrak.org/NORAD/documentation/gp-data-formats.php) | CelesTrak + local SGP4 | live | – | – | 0.46 to 3.8 s | free, credit CelesTrak (as commonly published by the provid… | Basis is estimated. Near-Earth orbits only. Elements refreshed every 6 h (limit 1 per 2 h). Reboosts shift passes by seconds to minutes unt… |
| [BC Ferries sailings at Swartz Bay](https://github.com/samuel-pratt/bc-ferries-api) | BC Ferries, by way of the unofficial bc… | near-real-time | – | – | – | No terms are published for the data. An unofficial service … | Unofficial; can be late or missing. The ferries themselves are drawn from ship positions (AIS), not from this. |
| [BC Transit buses, Victoria Regional](https://www.bctransit.com/open-data) | BC Transit | live | – | – | – | BC Transit Open Data Terms of Use, https://www.bctransit.co… | Buses only: the region has no passenger rail. Address taken from BC Transit’s open data page on 2026-12-25; the feed itself not yet polled. |
| [Open Waters AIS](https://openwaters.io/api/ais/) | Open Waters | live | – | – | median 40 s, 90% under … | Free personal use, beta, no SLA. Volunteer-receiver data CC… | Depends on volunteer receivers near the harbor; one station supplies most positions. Aids to navigation and base stations are dropped. Boat… |
| [Victoria Harbour tide gauge](https://api-iwls.dfo-mpo.gc.ca/swagger-ui/index.html) | Canadian Hydrographic Service, Fisherie… | live | – | – | – | CHS web service terms (not read in this test; read them bef… | Levels are above chart datum; 1.88 m is taken off for mean sea level, which is the station’s figure to a few centimetres. Unreviewed data. |
| [Air Quality Health Index](https://api.weather.gc.ca/collections/aqhi-observations-realtime) | Environment and Climate Change Canada, … | near-real-time | – | – | – | Environment and Climate Change Canada Data Services End-use… | Not yet polled for Victoria. |
| [Weather alerts](https://api.weather.gc.ca/collections/weather-alerts) | Environment and Climate Change Canada | near-real-time | – | – | – | Environment and Climate Change Canada Data Services End-use… | Never the only source for a warning. Not yet polled for Victoria. |
| [Weather observed at Victoria Airport](https://api.weather.gc.ca/) | Environment and Climate Change Canada | near-real-time | – | – | – | Environment and Climate Change Canada Data Services End-use… | The sky and what is falling come as words, so cloud cover and rates of rain and snow are estimates. The format was tested by Living Okanaga… |
