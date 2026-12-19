# 3DFlightPlan

**Fly it before you fly it.** [Open the free preview](https://guori12321.github.io/3DFlightPlan/)

Paste a route including both endpoints, e.g. `KRHV VPCAL KLVK SALAD VPWAL KCCR SGD O69` or `KRHV KLVK KTVL`. Click Preview route, then Fly. Scrub the timeline or select a fix. Drag to explore; right-drag to tilt and rotate. Use Follow to return.

This independent viewer accepts space-separated identifiers, DCT and signed decimal latitude,longitude pairs in the contiguous US. Expand airways, SID/STAR procedures and private waypoints before pasting. Check all fixes: the index is a snapshot; missing or ambiguous IDs require coordinates. No ForeFlight account, live connection or affiliation.

**Not for navigation, flight planning decisions, airspace or terrain clearance.** Straight ground traces in map projection, approximate distances, accelerated playback and a tilted camera, not flight altitude or performance. No live data, certified charts, pattern guidance, obstacle model or vertical profile. Tiles can be outdated, missing or inaccurate.

## Sources

- [FAA NASR](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/2026-11-26/) APT, NAV and FIX coordinate subset effective 2026-11-26. To regenerate: Python 3 and curl, run `python3 build_index.py`. Update both cycle and displayed dates when changing snapshots.
- [USDA / U.S. Geological Survey, The National Map: Orthoimagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer).
- [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) accessed on demand. United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration. Canada terrain data contains information licensed under the Open Government Licence – Canada. Mexico terrain data source: INEGI, Continental relief, 2016. [Full terrain credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- [MapLibre GL JS](https://maplibre.org/) via jsDelivr. MIT covers original project code only; third-party software, services and data retain their own terms.

## Privacy and hosting

Static GitHub Pages site. Route parsing runs in the browser. No account, analytics, tile proxy, shared API key or server-side route storage. GitHub and CDN receive page/resource requests. Map providers receive IP and requested tile coordinates, which may reveal locations. Respect provider limits; availability is not guaranteed.

Run locally: `python3 -m http.server 8000 --bind 127.0.0.1`, open http://127.0.0.1:8000/ in a modern WebGL2 browser. Network access required. Run tests with `node --test route.test.mjs`.
