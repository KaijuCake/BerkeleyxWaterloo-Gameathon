# Berkeley After the Bell

A Three.js tutorial set on UC Berkeley's main campus for the Berkeley × Waterloo Gameathon.

[Open Berkeley Campus 3D on ChatGPT Sites](https://berkeley-gameathon-campus.cakesoldierv2.chatgpt.site)

```sh
npm ci
npm run dev
npm run build
npm run preview
```

## Chest weapons

The tutorial chest rolls from 20 draft weapons, including the Stop Sign Axe.
All 20 share the basic attack chain while their silhouettes and names are being playtested.

`npm run assets:weapons` rebuilds the game-ready GLBs from Forma source in
`scripts/weapon-models.js`. Forma is a development-only dependency. The game
loads the selected model with Three.js. Each grip uses the same centered
origin, so the meshes mount directly to either mascot's animated hand.
The export checks watertight parts, grip alignment, and attachment to the grip.

Choose **Oski** (Berkeley) or **King Warrior** (Waterloo), then select **Play**. The tutorial starts with the Campanile bells, crosses through Sather Gate into a shadow campus, and ends at a Campanile checkpoint. The checkpoint and equipment save in the current browser. The original bell sound is synthesized with Web Audio and can be adjusted in Settings.

Use WASD, arrow keys, or the on-screen directions to move. Hold Shift to sprint
while the stamina meter has charge, and press Q to dodge in your movement
direction. Press Space to jump, E to interact, and I to open the inventory.
Right-drag to look. Touchscreens have Sprint and Dodge buttons and drag-to-look.
Time F or left-click after each recovery to complete the four-hit attack chain.

**Explore campus** opens the free-roam map, with landmark shortcuts, drag to orbit, right-drag to pan, and scroll or pinch to zoom. Both mascots follow the terrain and collide with building footprints. Building heights are estimated where source tags are missing.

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
