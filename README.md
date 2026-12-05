# Berkeley Campus 3D

A first-person game and navigable Three.js scene of UC Berkeley's main campus for Berkeley × Waterloo Gameathon.

```sh
npm ci
npm run dev
npm run build
npm run preview
```

In Map mode, drag to orbit, right-drag to pan, and scroll or pinch to zoom. In Walk mode, use WASD or the arrow keys and move the mouse to look. Hold X to sprint, hold Shift to sneak, and press Space to jump. E interacts, Q swipes, R resets the current loop, and P pauses. Esc releases the mouse pointer and F captures it again. Touch controls include movement, drag-to-look, sneak, sprint, and jump.

Start at Sproul Hall and enter the portal. Ryan's `ryan/logic-testing` branch supplies the three-minute loop, three campus caches, resident activities, tokens and gear, and the summit bell objective. Cache progress and earned equipment persist when a loop resets. The rival patrols Sproul from the first loop. Its ground cone shows where it is looking. It follows footsteps or the last place it saw you, checks a doorway if it saw you enter, and searches there until the trail goes cold. Hold Shift to move silently and reduce visual detection range. Sprinting carries farther. Q briefly stuns a rival within arm’s reach. Use the Campanile elevator and stairs to reach the bell after collecting the return key.

Press E near an entrance to enter a modeled building. Inside, follow signs to the stairs, exterior doors, or the Student Union skybridge. MLK, Eshleman, Doe, Wheeler, Dwinelle, Sproul, Zellerbach, the Chávez Student Center, and the Campanile have playable public-facing spaces. Floor plans are adapted for navigation in the game and omit areas outside the modeled public routes.

Jiaqi's ten-piece Flip Side v3 score changes with the campus location, room, night run and rival pursuit. The game mixes recorded footfalls, room tones, outdoor ambience, chest and key sounds, doors, resets, and the final Campanile bell. Kenneth's Web Audio cues cover swipes and damage. Mute in the header silences the mix while the rival continues to hear in-game movement. The shipped clips come from the v3 runtime manifest. [Audio handoff](https://github.com/KaijuCake/BerkeleyxWaterloo-Gameathon/blob/5f8a25ac7373bba8c8684b8b9ce3df9c3878750e/audio/INTEGRATION.md) · [Recording credits](public/audio/credits.html)

## Rival learning and the bell

Each bell gives you three minutes of active simulation. A tag-out teaches the rival which routes you took and where you walked, sprinted, or crouched. An amber trap can appear on a repeated route or where the rival lost sight of you. Jump over it or go around. Ground contact slows you for 2.8 seconds.

The development and preview servers include `POST /api/rival-plan`. Set `OPENAI_API_KEY` on the server or in the ignored project `.env`. If several projects share an environment file, point `RIVAL_ENV_DIR` in the ignored `.env.local` to its directory. After a tag-out, the server sends up to six numeric movement summaries to OpenAI. Coordinates stay in the game. The model selects a candidate, while local movement memory supplies an immediate fallback. Static-only hosting uses the local strategy unless the same-origin endpoint is deployed. [OpenAI Responses API](https://developers.openai.com/api/docs/guides/text)

## Model placement

`public/campus.json` contains building footprints with stable OpenStreetMap IDs. A way uses `w<ID>` and a multipolygon outer ring uses `r<ID>-<index>`. Coordinates are local meters with X east and Z south. Use the `x`, `z` and `roof` values computed in `makeCampus` to place replacements. Omit the matching block from the geometry batch when replacing it with a model. Keep the footprint for outdoor collision unless the model needs different collision.

The playable map spans about 2.60 × 1.76 km, from 37.8629 to 37.8787° N and 122.2724 to 122.2428° W. It extends from Downtown Berkeley and Shattuck Avenue to Strawberry Canyon, with Northside, Southside, and more of Telegraph Avenue. The data retains the original campus origin to align the existing models. Vite packages the expanded geography, photo materials, and Forma meshes into `dist/` for static hosting. The game requires no map API key. [UC Berkeley campus and nearby landmarks](https://www.berkeley.edu/map-pdf/campusmap.pdf)

```sh
forma eval --strict --scene --out public/models/landmarks.glb assets/landmarks.forma
forma eval --strict --scene --out public/models/sproul.glb assets/sproul.forma
forma eval --strict --scene --out public/models/interiors.glb assets/interiors.forma
forma eval --strict --scene --out public/models/facades.glb assets/facades.forma
```

## Data sources

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the building footprints, paths, streets, green areas and landmark names under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The modified map dataset is available under the same terms at `public/campus.json`.
- Sidewalks use mapped footways and separately mapped sidewalks. Roads explicitly tagged with sidewalks supply widths and alignment when sidewalks have no separate geometry. Marked crossings have paint, and mapped unmarked crossings still have a walkable opening. Curb shapes and missing width measurements are represented at game scale. [OpenStreetMap sidewalks](https://wiki.openstreetmap.org/wiki/Key:sidewalk)
- [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program) provides the public-domain elevation data. The export is a regular grid in EPSG:4326 with west-to-east columns and north-to-south rows.
- [UC Berkeley Campus Map](https://www.berkeley.edu/map/) is a landmark reference.
- The detailed Sproul extract in `public/sproul.json` uses OSM tree, stair, ramp, bridge, crossing, and plaza geometry under the ODbL. Its binary elevation grid stores signed little-endian centimeters. The terrain comes from the one-meter USGS 3DEP tile `USGS_1M_10_x56y420_CA_AlamedaCounty_2021_B21.tif`. [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [Alameda County 3DEP terrain record](https://www.fisheries.noaa.gov/inport/item/79240)
- Campus-wide terrain uses the same lidar at two-meter spacing, with the one-meter Sproul grid retained. Additional tagged campus stair flights come from OpenStreetMap. Berkeley's slope and access maps guide which paths to represent as ramps or stairs. [Berkeley pathway slopes](https://dac.berkeley.edu/wayfinding/pathway-slopes) · [Berkeley access routes](https://dac.berkeley.edu/node/1695)
- The Lower Sproul stairs and MLK switchback run independently between the two plazas. The game uses the mapped turns and lidar heights at both ends. The ramp widths, intermediate grades, and rail placement are approximations. The inner plane-tree positions are adjusted slightly to maintain a clear pedestrian route. [Lower Sproul architect](https://www.moorerubleyudell.com/project/lower-sproul-redevelopment-mlk-building/) · [Berkeley campus vistas](https://capitalstrategies.berkeley.edu/sites/default/files/eir-volume-1.pdf#page=171)
- `public/building-roofs.json` contains 545 roof elevations derived from Alameda County first-return lidar inside the mapped footprints. The Campanile uses Berkeley's published height. Other footprints fall back to mapped heights, levels, or local estimates. [Alameda County lidar](https://www.fisheries.noaa.gov/inport/item/71712/full-list) · [Campanile height](https://visit.berkeley.edu/campus-attractions/campanile-sather-tower/history-campanile/about)
- Berkeley's records document the rows of London planes, the Sproul Hall stairs and portico, the MLK entrances, and the Lower Sproul layout. Flight locations and elevations are mapped. Widths, untagged tread counts, and decorative profiles are modeled estimates. [Campus vistas](https://capitalstrategies.berkeley.edu/sites/default/files/eir-volume-1.pdf#page=171) · [Landscape master plan](https://capitalstrategies.berkeley.edu/sites/default/files/2004_-_landscape_master_plan.pdf#page=51) · [Sproul Hall reference](https://digicoll.lib.berkeley.edu/record/265186/files/berkeley_space_plan_v3_1-4.pdf#page=69) · [MLK entrances](https://odac.berkeley.edu/wayfinding/campus-buildings/martin-luther-king-jr-student-union) · [Lower Sproul architect](https://www.moorerubleyudell.com/project/lower-sproul-redevelopment-mlk-building/)
- Public r/berkeley accounts provided pedestrian context around the Telegraph entrance, Sproul Hall steps, and fountain. [Telegraph walking route](https://www.reddit.com/r/berkeley/comments/1fbn2o6/is_berkeley_worth_a_walk_through/) · [Sproul steps and fountain discussion](https://www.reddit.com/r/berkeley/comments/1spv17s/whats_the_most_berkeley_thing_thats_ever_happened/)
- The terrain's aerial photograph comes from USDA and USGS orthoimagery. [USGS Imagery Only](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer)
- The ground and masonry textures, bark, and sky are CC0 assets from Poly Haven. The foliage cards use CC0 images from ambientCG. [Asphalt](https://polyhaven.com/a/aerial_asphalt_01) · [Stone](https://polyhaven.com/a/concrete_wall_005) · [Pavers](https://polyhaven.com/a/square_concrete_pavers) · [Grass](https://polyhaven.com/a/leafy_grass) · [Soil](https://polyhaven.com/a/forest_ground_04) · [Bark](https://polyhaven.com/a/fever_tree_bark) · [Sky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) · [Leaves](https://ambientcg.com/a/LeafSet002)

### Interior references

The Sproul-side MLK model uses the published east entrance and upper atrium photographs for its approach, stair proportions, window mullions and furniture. The atrium photograph is taken from the upper overlook. Camera stations and unstated dimensions are estimated. [UC Berkeley east entrance photograph](https://odac.berkeley.edu/sites/default/files/buildings-2/buildings-2/MLK-Entrance-Sproul-Side.jpg) · [Alan Karchmer's atrium photograph](https://www.moorerubleyudell.com/wp-content/uploads/2025/01/385-UCB_0071.jpg) · [In-game entrance](docs/review/sproul-approach.jpg) · [In-game atrium](docs/review/atrium-overlook.jpg)

- [MLK and Eshleman public floor maps](https://creativelab.berkeley.edu/wp-content/uploads/2023/02/Monitors-Map-MLK-Eshleman.pdf) · [MLK main floor and Pauley Ballroom](https://ctml.berkeley.edu/sites/default/files/pauley_navigation_map.pdf)
- [MLK interior photography](https://eventservices.berkeley.edu/gallery/) · [Lower Sproul architect's interior photographs](https://www.moorerubleyudell.com/project/lower-sproul-redevelopment-mlk-building/) · [Pauley Ballroom interiors](https://eventservices.berkeley.edu/venues/indoor-venues/mlk-building/pauley-ballroom/)
- [Doe North Entrance, Morrison and Reference Hall](https://guides.lib.berkeley.edu/subject-guide/english/tour) · [Wheeler lobby and auditorium](https://dac.berkeley.edu/wayfinding/campus-buildings/wheeler-hall) · [Dwinelle entries and levels](https://dac.berkeley.edu/wayfinding/campus-buildings/dwinelle-hall)
- [Doe Library reading rooms](https://life.berkeley.edu/library-crawl/) · [Wheeler Hall auditorium restoration photography](https://haarchs.com/ucberkeley-wheelerhall)
- [Sproul Student Central](https://news.berkeley.edu/2013/01/23/cal-student-central-opens-in-sproul/) · [Chávez Student Center](https://odac.berkeley.edu/wayfinding/campus-buildings/student-center) · [Zellerbach auditorium](https://calperformances.org/wp-content/uploads/visit/venues/venue-map-pdfs/zellerbach-hall-detailed-seat-map-2023-2.pdf) · [Campanile lobby and observation stairs](https://visit.berkeley.edu/campus-attractions/campanile)
- [Indoor wood floor photograph](https://polyhaven.com/a/wooden_floor_01)
- [Doe Library facade and columns](https://newsarchive.berkeley.edu/news/berkeleyan/1996/0501/doe.html) · [Wheeler Hall arches and colonnade](https://dac.berkeley.edu/wayfinding/campus-buildings/wheeler-hall)

To regenerate the expanded snapshot, merge the OSM XML tiles for the playable bounds and use the Alameda County 3DEP source tile documented above. Run the importers with Python, NumPy, rasterio, and Pillow installed. Use the previous terrain JSON to preserve curated stair paths.

```sh
python scripts/import-campus-terrain.py alameda-3dep.tif berkeley.osm coarse.tif public/campus-terrain.json --bounds -122.2724 37.8629 -122.2428 37.8787 --sproul public/sproul.json --preserve-stairs previous-campus-terrain.json
python scripts/import-campus.py berkeley.osm coarse.tif public/campus.json --bounds -122.2724 37.8629 -122.2428 37.8787
```
