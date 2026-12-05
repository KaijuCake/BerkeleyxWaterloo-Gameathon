# Berkeley Campus 3D

A first-person game and navigable Three.js scene of UC Berkeley's main campus for Berkeley × Waterloo Gameathon.

```sh
npm ci
npm run dev
npm run build
npm run preview
```

In Map mode, drag to orbit, right-drag to pan, and scroll or pinch to zoom. In Walk mode, use WASD or the arrow keys, Shift to run, and Space to jump. Move the mouse to look. Esc releases the pointer and F captures it again. Touch controls include movement, drag-to-look, and Jump. Select Telegraph at Bancroft to explore the route through Sproul Plaza, or enter the Flip Side to play the night loop.

Press E near an entrance to enter a modeled building. Inside, follow signs to the stairs, exterior doors, or the Student Union skybridge. MLK, Eshleman, Doe, Wheeler, Dwinelle, Sproul, Zellerbach, the Chávez Student Center, and the Campanile have playable public-facing spaces. Floor plans are adapted for navigation in the game and omit areas outside the modeled public routes.

## Model placement

`public/campus.json` contains building footprints with stable OpenStreetMap IDs. A way uses `w<ID>` and a multipolygon outer ring uses `r<ID>-<index>`. Coordinates are local meters with X east and Z south. Use the `x`, `z` and `roof` values computed in `makeCampus` to place replacements. Omit the matching block from the geometry batch when replacing it with a model. Keep the footprint for outdoor collision unless the model needs different collision.

The map bounds are 37.8672 to 37.8754° N and 122.2674 to 122.2478° W. Vite packages the campus dataset, photo materials, and Forma meshes into `dist/` for static hosting. The game requires no map API key.

```sh
forma eval --strict --scene --out public/models/landmarks.glb assets/landmarks.forma
forma eval --strict --scene --out public/models/sproul.glb assets/sproul.forma
forma eval --strict --scene --out public/models/interiors.glb assets/interiors.forma
forma eval --strict --scene --out public/models/facades.glb assets/facades.forma
```

## Data sources

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the building footprints, paths, streets, green areas and landmark names under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The modified map dataset is available under the same terms at `public/campus.json`.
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

- [MLK and Eshleman public floor maps](https://creativelab.berkeley.edu/wp-content/uploads/2023/02/Monitors-Map-MLK-Eshleman.pdf) · [MLK main floor and Pauley Ballroom](https://ctml.berkeley.edu/sites/default/files/pauley_navigation_map.pdf)
- [Doe North Entrance, Morrison and Reference Hall](https://guides.lib.berkeley.edu/subject-guide/english/tour) · [Wheeler lobby and auditorium](https://dac.berkeley.edu/wayfinding/campus-buildings/wheeler-hall) · [Dwinelle entries and levels](https://dac.berkeley.edu/wayfinding/campus-buildings/dwinelle-hall)
- [Sproul Student Central](https://news.berkeley.edu/2013/01/23/cal-student-central-opens-in-sproul/) · [Chávez Student Center](https://odac.berkeley.edu/wayfinding/campus-buildings/student-center) · [Zellerbach auditorium](https://calperformances.org/wp-content/uploads/visit/venues/venue-map-pdfs/zellerbach-hall-detailed-seat-map-2023-2.pdf) · [Campanile lobby and observation stairs](https://visit.berkeley.edu/campus-attractions/campanile)
- [Indoor wood floor photograph](https://polyhaven.com/a/wooden_floor_01)
- [Doe Library facade and columns](https://newsarchive.berkeley.edu/news/berkeleyan/1996/0501/doe.html) · [Wheeler Hall arches and colonnade](https://dac.berkeley.edu/wayfinding/campus-buildings/wheeler-hall)

To regenerate the snapshot, download the [OpenStreetMap XML](https://api.openstreetmap.org/api/0.6/map?bbox=-122.2674,37.8672,-122.2478,37.8754) and the [USGS elevation TIFF](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=-122.2674,37.8672,-122.2478,37.8754&bboxSR=4326&imageSR=4326&size=196,82&adjustAspectRatio=false&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image). Run the importer with Python and Pillow installed.

```sh
python scripts/import-campus.py berkeley.osm elevation.tif public/campus.json
```
