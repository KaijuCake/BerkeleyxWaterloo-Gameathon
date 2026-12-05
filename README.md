# Berkeley Campus 3D

A Three.js blockout of UC Berkeley's main campus for Berkeley × Waterloo Gameathon.

[Open Berkeley Campus 3D on ChatGPT Sites](https://berkeley-gameathon-campus.cakesoldierv2.chatgpt.site)

```sh
npm ci
npm run dev
npm run build
npm run preview
```

Map mode supports dragging to orbit, right-dragging to pan, scroll or pinch to zoom, and landmark shortcuts. Choose **Oski** (Berkeley) or **King Warrior** (Waterloo) to enter Walk mode. You can switch characters mid-walk without changing position. Use WASD, arrow keys, or the on-screen directions to move and press Space to jump. Hold the right mouse button and drag to look, or drag directly on a touchscreen. Both mascots follow the terrain and collide with building footprints. Building heights are estimated where source tags are missing.

## Model placement

`public/campus.json` contains building footprints with stable OpenStreetMap IDs. A way uses `w<ID>` and a multipolygon outer ring uses `r<ID>-<index>`. Coordinates are local meters with X east and Z south. Use the `x`, `z` and `roof` values computed in `makeCampus` to place replacements. Omit the matching block from the geometry batch when replacing it with a model. Keep the footprint for outdoor collision unless the model needs different collision.

The map bounds are 37.8672 to 37.8754° N and 122.2674 to 122.2478° W. Vite packages the campus dataset and game into `dist/` for ChatGPT Sites. The deployed browser app loads its data locally from the Site and requires no map API key.

## Data sources

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the building footprints, paths, streets, green areas and landmark names under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The modified map dataset is available under the same terms at `public/campus.json`.
- [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program) provides the public-domain elevation data. The export is a regular grid in EPSG:4326 with west-to-east columns and north-to-south rows.
- [UC Berkeley Campus Map](https://www.berkeley.edu/map/) is a landmark reference.

To regenerate the snapshot, download the [OpenStreetMap XML](https://api.openstreetmap.org/api/0.6/map?bbox=-122.2674,37.8672,-122.2478,37.8754) and the [USGS elevation TIFF](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=-122.2674,37.8672,-122.2478,37.8754&bboxSR=4326&imageSR=4326&size=196,82&adjustAspectRatio=false&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image). Run the importer with Python and Pillow installed.

```sh
python scripts/import-campus.py berkeley.osm elevation.tif public/campus.json
```
