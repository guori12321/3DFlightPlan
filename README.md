# 3DFlightPlan

**Fly it before you fly it.** [Open the free preview](https://guori12321.github.io/3DFlightPlan/)

Rehearse a US general aviation route in your browser. Orbit the aircraft at its simulated altitude. See how the route passes over ridges and under airspace shelves, then compare the same spot on the terrain profile and an FAA sectional. No installation or sign-in required.

![East Bay Chase view showing the airborne track, its projection on the hills, the nearest distance-colored Delta layer, the FAA sectional and the route profile](docs/screenshots/chase.jpg)

### Try a route

1. Open **Flight plan**. Paste the route including both endpoints, for example `KRHV VPCAL KLVK SALAD VPWAL KCCR SGD O69`.
2. Choose **Preview route** to start in aircraft lock, then **Fly**. Click a waypoint or drag across the profile to inspect a ridge. The amber line shows sampled ground elevations, not the highest terrain on either side.
3. Choose **Chase**, **Ahead** or **Top**. Drag left/right to orbit, up/down to tilt. Start a drag on the aircraft, ground or a map label. Pinch or scroll to zoom. The camera keeps your adjustments while playing and turns with the aircraft. Double-click, double-tap, press **R** or use **↺** to restore Chase.
4. Use **Free pan** to pause and move off the route. **Rejoin** restores the aircraft lock. **Overview** fits the whole route; **2D** switches to a flat map. Drag the timeline or terrain profile to rejoin. Tap the ground to pause and inspect approximate DEM elevation (ft MSL) and any displayed airspace limits; missing elevation is not sea level.

On high-density displays, repeated slow frames can temporarily reduce 3D render resolution during motion. The map returns to full viewing resolution after half a second at rest. Chart and profile text are unaffected.

### Brief the route without covering the map

Select **Brief** after previewing a route. It opens on **Airport**, pauses playback and fetches a separate ~295 KiB airport index. Hide the panel or press Escape to return. Neither frequencies nor videos are on the main map.

- **Airport** shows the matched destination (or pattern airport), elevation, runway dimensions, a north-up runway sketch, listed transient storage, fuel codes and links to FAA airport diagrams where published in the snapshot. The index includes 4,467 public-use airports and 757 diagram links. The sketch has **no taxiways**. No airport match is inferred from a coordinate alone.
- **Parking and fuel:** O69, KRHV and KHAF include local ramp map links. KLVK and KTRK include operator information. Elsewhere, a listed service is not a verified location. Check availability, fees, compatibility and assignments directly. For the sample arrival at O69, see the [city visitor and fuel map](https://storage.googleapis.com/proudcity/petalumaca/uploads/2023/08/Airfield-Map-O69.pdf).
- **Frequencies** lists selected VHF entries for the departure, airport fixes, B/C/D footprints crossed horizontally and the destination. Expand an airport for available weather, ground, tower, CTAF, approach/departure or center references and published restrictions. These are **not** an ordered handoff, active sector prediction or complete radio list. Verify current charts, sector, runway, hours and ATC instructions.
- **Videos** separates historical destination footage, other flights at enroute airports and regional examples. Curated examples cover O69, KRHV, KHAF, KLVK, KCCR, KMRY, KTRK, KTVL and the San Francisco Bay Tour. YouTube searches for other airports or endpoint pairs are labeled separately. Videos are not current procedures.

### Read the 3D view

- **Aircraft lock:** The mint line follows the modeled altitude in feet MSL. The dashed yellow line follows the ground. A white guide connects the aircraft to a gold ring on the terrain where the separation is visible. The aircraft is an oversized symbol, not a scaled model or an attitude indicator. The AGL readout uses separate elevation samples and may differ from the rendered terrain.
- **Terrain conflicts:** The viewer does not lift the plan over hills. Amber and red segments flag modeled proximity; red can also indicate terrain above the plan. Missing terrain appears hatched on the profile with a dashed plan line. If the altitude profile does not fit, **Ground trace only** replaces the airborne view. Free pan and 2D also use a ground marker.
- **Nearest layer only** is on by default. The readout next to AGL prioritizes occupied volumes, then overhead/underlying shelves, then lateral matches within 5 NM. The focused volume, footprint and readout use muted blue for distance, amber within 500 ft or 0.5 NM, red within 100 ft or 0.1 NM. Outside both axes, **both** separations must qualify. Inside, proximity uses the nearest side, ceiling or non-surface floor; **Inside** remains visible even at a blue boundary. These are visual thresholds, not regulatory minima or an indication of clearance. Tap the readout for all enabled layers in class colors.
- **Air · 3D + ground:** Cycle through both layers, **Ground**, **3D** and **Off**. In 2D, toggle ground outlines on or off. Filter Bravo (blue), Charlie (pink) and Delta (periwinkle, dashed outline) separately. A footprint shows lateral extent; it does **not** mean the shelf starts at the surface. Tap inside a footprint to inspect its limits.
- **Fit airspace:** Expand the profile to include shelf tops. Hover or touch the profile to inspect limits along the route. **Fit terrain** restores terrain detail; the **ABOVE** strip flags shelves whose floors are above the plot.

The 3D overlay is a local cutaway. It can show through terrain, clips distant geometry and hides crowded labels. Zoom in for volumes (map zoom 8 or higher). Only surface or MSL floors with MSL ceilings are modeled. Exclusions are not subtracted. A missing shape or label does not establish that airspace is clear.

### Rehearse both ends of the route

Select **Pattern → View arrival** on the example route to inspect Petaluma. **View takeoff** jumps back to Reid-Hillview. Adjust the two runway selectors separately, or choose **Original route** to disable either end. The app keeps user fixes separate from synthetic legs. The same geometry drives both maps, the profile, terrain screening, route comparison, estimated fuel and timeline.

- **O69** starts on the calm-wind 29 right example; select 11 for left traffic. The route includes a modeled 45° join, level downwind through abeam, curved base/final turns and a threshold endpoint. Some approaches from the opposite side use an illustrative offset connector. **Not a published path.** Check Adobe Road, the [historic park](https://www.parks.ca.gov/?page_id=474), terrain, hazards and current local guidance. The point marker is not a park boundary. The separate departure demo models a straight climb to 1,500 ft MSL; circuit mode uses an 800 ft MSL crosswind gate. See [FAA Petaluma chart supplement snapshot](https://aeronav.faa.gov/afd/19MAR2026/SW_242_19MAR2026.pdf) and [current supplements](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dafd/).
- **KRHV** defaults to a 31R Quiet One departure example and a right-downwind arrival. Tower assignments may differ. The departure's approximate Ocala Avenue crossing, offset and enroute connector are not a clearance.
- **Other fields** stay unmodified until you choose a runway. Where paired ends and traffic flags exist, add an illustrative departure or arrival. No live runway selection. A generic climb gate, entry, radius and descent are modeling choices, not traffic-pattern instructions. No checks for an appropriate pattern entry, performance, protected airspace, traffic, wind or runway availability. Constant GS and a linear climb omit acceleration and the ground roll. Check [FAA AC 90-66C](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_90-66C.pdf) and airport-specific procedures.

![Petaluma 29 right traffic rehearsal with curved entry, downwind, base and final in the 3D view and sectional](docs/screenshots/petaluma.jpg)

Reverse the example, select **31R R DW**, then **Top**. Select **Fit airspace** and scrub toward **Base**. On the sectional, select **Follow** to keep the aircraft in view. The pattern is an illustrative extension of the route, not an ATC instruction.

![Top view of a simulated KRHV 31R right downwind, base and final, with airspace footprints, a full-height shelf profile and the FAA sectional](docs/screenshots/arrival.jpg)

This independent viewer accepts space-separated identifiers, DCT and signed decimal latitude,longitude pairs in the contiguous US. Expand airways, SID/STAR procedures and private waypoints before pasting. Check all fixes: the index is a snapshot; missing or ambiguous IDs require coordinates. No ForeFlight account, live connection or affiliation.

**Not for navigation, flight planning decisions, airspace or terrain clearance.** Straight ground traces in map projection, approximate distances and illustrative profiles only. Tiles and data can be stale, missing or inaccurate. No ATC, NOTAM, TFR, obstacle, aircraft performance or dispatch checks.

## Rehearsal controls

- Open **VFR chart** to compare the 3D ground trace with a synchronized FAA sectional. Tap the route to move the timeline. Use **Fit**, **Follow**, **Hide chart** or **VFR chart** to reopen. Choose **Edit route**, drag a line to insert a fix or move an intermediate fix, then finish or undo. Endpoints and synthetic legs are locked. Changes rebuild the preview, not the original ForeFlight plan. Narrow displays swap between views. Focus reduces controls. Space plays, arrows scrub, M toggles the chart.
- **Flight plan** adjusts groundspeed, cruise MSL, descent rate and target above field. The default example uses a 500 fpm climb. The descent target is over the endpoint or at the start of the modeled arrival, not a prescribed TPA. **Pattern → Standalone pattern** provides an independent departure, arrival or circuit at 80 kt. Local noise examples are limited to the O69 gates and KRHV route departure described above.
- **Suggest routes** compares direct and offset examples for two airports 10–250 NM apart. Uses the selected profile, three terrain traces, B/C/D intersections and optional latest NWS surface reports at up to seven stations. Candidates with missing or flagged inputs are not recommended. No forecast, wind optimization or route approval.
- **ATC** opens optional pause-at-call practice with separate historical extracts, text scenarios and user-initiated pilot recordings. No synthetic voice. Attach your own clips, tag instructions and filter the current Pacific week (Monday through today). No live or weekly archive feed. Local audio stays on device and resets on route/profile changes. See [FAA radio guidance](https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap4_section_2.html).
- **Airspace reminders:** Intersections use linear legs and a model altitude. The separate route proximity scan also checks lateral boundary approaches. Briefing points are adjustable reminders, not mandatory call locations. Verify active hours, exclusions, actual boundaries and controlling frequencies. B entry requires clearance; C/D require established two-way communications before entry. See [FAA AIM](https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap3_section_2.html).
- **Risk review**: centerline elevation samples at intervals of 0.1 NM or less on routes up to 500 NM; gaps and low margins suppress TOD. Also samples ±0.25 and ±0.5 NM. Within 0.6 NM of either endpoint the proximity scan only calls out terrain more than 30 ft above the centerline plan. The banner prioritizes local flags up to 2 NM ahead. No continuous corridor or obstacle coverage. The three California case studies are displayed near the route (20 NM); they do not constitute a hazard database. No flags does not mean clear.
- **Aircraft & fuel:** Click the status strip to switch from the C172S example to your own complete set of glide, climb, descent, groundspeed, taxi and three fuel-flow inputs. Switching clears starting usable fuel. **Fuel** estimates taxi, climb, cruise, descent, reserve and cursor usage at constant GS; reserve uses cruise burn. These are example inputs, not aircraft performance data.
- **Glide** defaults to an illustrative C172S sketch on both maps: ~9:1, 68 KIAS reference ([example manual §3 p.3-26](https://wayman.edu/files/C172S-G1000-POH.pdf)), adjustable reserve. 72 directions, 0.05 NM steps to 25 NM using coarse zoom-10 terrain. A simple headwind penalty uses the selected glide speed as an airspeed proxy, no tailwind credit. No allowance for turns, drift, reaction, terrain between samples, obstacles, aircraft condition or landing suitability. Missing rays are omitted. Never use as an engine-out tool.
- **WX** fetches up to ten route station observations on request. Reports older than 75 min are flagged by this app, not an official validity criterion. Check timestamps, raw reports and current official weather. Cloud bases and vertical visibility are not cloud/fog tops. Use Risk review to import an AWC Zulu ICE GeoJSON file; potential crossings are lateral only, independent of forecast time and altitude. Validate both manually. A manual freezing level is not a forecast. No automatic icing detection.

## Sources

- Airport brief: FAA NASR APT/FRQ and [FAA d-TPP](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dtpp/) cycle 2612. Update both cycles in `build_brief.py`, regenerate with `python3 build_brief.py` and verify dates, links and coverage. Historical links can expire.
- Local references: [Santa Clara County](https://files.santaclaracounty.gov/exjcpb1466/migrated/PilotInsert-RHV.pdf), [San José street centerlines](https://geo.sanjoseca.gov/server/rest/services/OPN/OPN_OpenDataService/MapServer/60), [Half Moon Bay](https://flysmcfriendly.com/wp-content/uploads/2023/01/HAF-Brochure.pdf), [Livermore](https://www.livermoreca.gov/departments/public-works/airport/pilot-information), [Truckee](https://pilots.truckeetahoeairport.com/services.html).
- Optional highway and lake highlights: [OpenFreeMap](https://openfreemap.org/) · [© OpenMapTiles](https://openmaptiles.org/) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Radio examples: NTSB records linked in the panel, [Bay Tour](https://www.youtube.com/watch?v=wEUv2tVICX8), [Oakland–Half Moon Bay](https://www.youtube.com/watch?v=7jnKX7rCh4E).

- [FAA VFR Sectional](https://www.arcgis.com/home/item.html?id=6ab79dc5de5743adb3e3b6e3c803aa59) via Leaflet. [FAA Class Airspace](https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Class_Airspace/FeatureServer/0) snapshot retrieved 2026-12-19, layer last edited October 2026. Run python3 build_airspace.py to refresh and verify dates. Shapes simplified, exclusions not subtracted.
- [NWS observations](https://www.weather.gov/documentation/services-web-api), [AWC](https://aviationweather.gov/gfa/?tab=ice), NTSB reports LAX05FA088, LAX03FA142, WPR13FA234 linked in the risk panel.

- [FAA NASR](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/2026-11-26/) APT, NAV and FIX coordinate subset effective 2026-11-26. To regenerate: Python 3 and curl, run `python3 build_index.py`. Update both cycle and displayed dates when changing snapshots.
- [USDA / U.S. Geological Survey, The National Map: Orthoimagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer).
- [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) accessed on demand. United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration. Canada terrain data contains information licensed under the Open Government Licence – Canada. Mexico terrain data source: INEGI, Continental relief, 2016. [Full terrain credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- [MapLibre GL JS](https://maplibre.org/) via jsDelivr. MIT covers original project code only; third-party software, services and data retain their own terms.

## Privacy and hosting

Static GitHub Pages site. Route parsing runs in the browser. No account, analytics, tile proxy, shared API key or server-side route storage. GitHub and CDN receive page/resource requests. Map providers receive IP and requested tile coordinates, which may reveal locations. Respect provider limits; availability is not guaranteed.

Opening YouTube or loading a player contacts YouTube; searches disclose the displayed airport IDs. WX and comparison queries disclose station identifiers to NWS; tile providers include FAA ArcGIS. Run locally: `python3 -m http.server 8000 --bind 127.0.0.1`, open http://127.0.0.1:8000/ in a modern WebGL2 browser. Network access required. Run tests with `node --test`.
