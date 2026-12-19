# 3DFlightPlan

**Fly it before you fly it.** [Open the free preview](https://guori12321.github.io/3DFlightPlan/)

Rehearse a US general aviation route in your browser. Orbit the aircraft at its simulated altitude. See how the route passes over ridges and under airspace shelves, then compare the same spot on the terrain profile and an FAA sectional. No installation or sign-in required.

![East Bay Chase view showing the airborne track, its projection on the hills, Class B and D shelves, the FAA sectional and the route profile](docs/screenshots/chase.jpg)

### Try a route

1. Open **Flight plan**. Paste the route including both endpoints, for example `KRHV VPCAL KLVK SALAD VPWAL KCCR SGD O69`.
2. Choose **Preview route** to start in aircraft lock, then **Fly**. Click a waypoint or drag across the profile to inspect a ridge. The amber line shows sampled ground elevations, not the highest terrain on either side.
3. Choose **Chase**, **Ahead** or **Top**. Drag left/right to orbit, up/down to tilt. Start a drag on the aircraft, ground or a map label. Pinch or scroll to zoom. The camera keeps your adjustments while playing and turns with the aircraft. Double-click, double-tap, press **R** or use **↺** to restore Chase.
4. Use **Free pan** to pause and move off the route. **Rejoin** restores the aircraft lock. **Overview** fits the whole route; **2D** switches to a flat map. Drag the timeline or terrain profile to rejoin. Tap the ground to pause and inspect approximate DEM elevation (ft MSL) and any displayed airspace limits; missing elevation is not sea level.

On high-density displays, repeated slow frames can temporarily reduce 3D render resolution during motion. The map returns to full viewing resolution after half a second at rest. Chart and profile text are unaffected.

### Read the 3D view

- **Aircraft lock:** The mint line follows the modeled altitude in feet MSL. The dashed yellow line follows the ground. A white guide connects the aircraft to a gold ring on the terrain where the separation is visible. The aircraft is an oversized symbol, not a scaled model or an attitude indicator. The AGL readout uses separate elevation samples and may differ from the rendered terrain.
- **Terrain conflicts:** The viewer does not lift the plan over hills. Red on the airborne track marks a segment with a sample below terrain. Missing terrain appears hatched on the profile with a dashed plan line. If the altitude profile does not fit, **Ground trace only** replaces the airborne view. Free pan and 2D also use a ground marker.
- **Air · 3D + ground:** Cycle through both layers, **Ground**, **3D** and **Off**. In 2D, toggle ground outlines on or off. Filter Bravo (blue), Charlie (pink) and Delta (periwinkle, dashed outline) separately. A footprint shows lateral extent; it does **not** mean the shelf starts at the surface. Tap inside a footprint to inspect its limits.
- **Fit airspace:** Expand the profile to include shelf tops. Hover or touch the profile to inspect limits along the route. **Fit terrain** restores terrain detail; the **ABOVE** strip flags shelves whose floors are above the plot.

The 3D overlay is a local cutaway. It can show through terrain, clips distant geometry and hides crowded labels. Zoom in for volumes (map zoom 8 or higher). Only surface or MSL floors with MSL ceilings are modeled. Exclusions are not subtracted. A missing shape or label does not establish that airspace is clear.

### Rehearse an arrival

Reverse the example, select **31R DW**, then **Top**. Select **Fit airspace** and scrub toward **Base**. On the sectional, select **Follow** to keep the aircraft in view. The pattern is an illustrative extension of the route, not an ATC instruction.

![Top view of a simulated KRHV 31R right downwind, base and final, with airspace footprints, a full-height shelf profile and the FAA sectional](docs/screenshots/arrival.jpg)

This independent viewer accepts space-separated identifiers, DCT and signed decimal latitude,longitude pairs in the contiguous US. Expand airways, SID/STAR procedures and private waypoints before pasting. Check all fixes: the index is a snapshot; missing or ambiguous IDs require coordinates. No ForeFlight account, live connection or affiliation.

**Not for navigation, flight planning decisions, airspace or terrain clearance.** Straight ground traces in map projection, approximate distances and illustrative profiles only. Tiles and data can be stale, missing or inaccurate. No ATC, NOTAM, TFR, obstacle, aircraft performance or dispatch checks.

## Rehearsal controls

- Open **VFR chart** to compare the 3D ground trace with a synchronized FAA sectional. Tap the route to move the timeline. Fit, Follow, × and reopen are supported. Narrow displays swap between views. Focus reduces controls. Space plays, arrows scrub, M toggles the chart.
- **Flight plan** adjusts groundspeed, cruise MSL, descent rate and target above field. Examples assume 500 fpm climb. The descent target is over the endpoint or at KRHV downwind, not a prescribed TPA. KRHV arrival defaults to a synthetic 31R right downwind, base and final. Select another runway or Original route. This does not evaluate entry geometry, traffic, ATC, local procedures or runway crossings. Copy excludes synthetic legs. Other runway diagrams use FAA runway endpoints and pattern flags where available.
- **Airspace reminders:** Intersections use linear legs and a model altitude. Shelf proximity considers 500 ft below B; not a lateral buffer. Briefing points are adjustable reminders, not mandatory call locations. Verify active hours, exclusions, actual boundaries and controlling frequencies. B entry requires clearance; C/D require established two-way communications before entry. See [FAA AIM](https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap3_section_2.html).
- **Risk review**: centerline elevation samples at intervals of 0.1 NM or less on routes up to 500 NM; gaps and low margins suppress TOD. Endpoints use a different screening threshold. No corridor or obstacle coverage. The three California case studies are displayed near the route (20 NM); they do not constitute a hazard database. No flags does not mean clear.
- **Glide** is a dashed, illustrative C172S sketch: ~9:1, 68 KIAS reference ([example manual §3 p.3-26](https://wayman.edu/files/C172S-G1000-POH.pdf)), adjustable reserve. 72 directions, 0.05 NM steps to 25 NM using coarse zoom-10 terrain. A simple headwind penalty uses 68 kt as an airspeed proxy, no tailwind credit. No allowance for turns, drift, reaction, terrain between samples, obstacles, aircraft condition or landing suitability. Missing rays are omitted. Never use as an engine-out tool.
- **WX** fetches up to ten route station observations on request. Reports older than 75 min are flagged by this app, not an official validity criterion. Check timestamps, raw reports and current official weather. Cloud bases and vertical visibility are not cloud/fog tops. Use Risk review to import an AWC Zulu ICE GeoJSON file; potential crossings are lateral only, independent of forecast time and altitude. Validate both manually. A manual freezing level is not a forecast. No automatic icing detection.

## Sources

- [FAA VFR Sectional](https://www.arcgis.com/home/item.html?id=6ab79dc5de5743adb3e3b6e3c803aa59) via Leaflet. [FAA Class Airspace](https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Class_Airspace/FeatureServer/0) snapshot retrieved 2026-12-19, layer last edited October 2026. Run python3 build_airspace.py to refresh and verify dates. Shapes simplified, exclusions not subtracted.
- [NWS observations](https://www.weather.gov/documentation/services-web-api), [AWC](https://aviationweather.gov/gfa/?tab=ice), NTSB reports LAX05FA088, LAX03FA142, WPR13FA234 linked in the risk panel.

- [FAA NASR](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/2026-11-26/) APT, NAV and FIX coordinate subset effective 2026-11-26. To regenerate: Python 3 and curl, run `python3 build_index.py`. Update both cycle and displayed dates when changing snapshots.
- [USDA / U.S. Geological Survey, The National Map: Orthoimagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer).
- [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) accessed on demand. United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration. Canada terrain data contains information licensed under the Open Government Licence – Canada. Mexico terrain data source: INEGI, Continental relief, 2016. [Full terrain credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- [MapLibre GL JS](https://maplibre.org/) via jsDelivr. MIT covers original project code only; third-party software, services and data retain their own terms.

## Privacy and hosting

Static GitHub Pages site. Route parsing runs in the browser. No account, analytics, tile proxy, shared API key or server-side route storage. GitHub and CDN receive page/resource requests. Map providers receive IP and requested tile coordinates, which may reveal locations. Respect provider limits; availability is not guaranteed.

WX queries disclose station identifiers to NWS; tile providers include FAA ArcGIS. Run locally: `python3 -m http.server 8000 --bind 127.0.0.1`, open http://127.0.0.1:8000/ in a modern WebGL2 browser. Network access required. Run tests with `node --test`.
