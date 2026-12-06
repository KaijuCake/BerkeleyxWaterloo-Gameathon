# Berkeley After the Bell

A third-person Three.js game for the Berkeley × Waterloo Gameathon.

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

Choose **Oski** or **King Warrior** and select **Play campaign** for the cinematic opening at the Campanile. Cross Sather Gate, open the weapon chest, defeat the tutorial enemies and reach the checkpoint. **Enter the campus loop** carries the same mascot and inventory through to the three timed caches. **Start campus loop** on the menu starts that chapter directly with a weapon. **Campus Simulator** opens free exploration.

The campaign begins in third person. WASD or the arrow keys move, X sprints, Shift sneaks, and Space jumps. Right-drag to look. Hold F or left-click to chain attacks, Q to dodge, V for the campus stun, E to interact, and I for inventory. C switches between first and third person. The chest weapons can break a rival or paper monitor’s guard. Escape opens the menu and pauses play.

The **Campus loadout challenge** opens the standalone three-slot combat mode with its original health and nonlethal stun system.

## Rival and bell cycles

At Sproul Hall, step through the blue portal to start the three-minute clock. The bell sounds with 60, 30 and 10 seconds left. Shopping and errands use loop time. Press R to review what carries over and confirm a restart, or choose **Keep playing** to resume. The HUD tracks opened caches and the Return Key. Ring the summit bell to score the tokens still in your wallet. The campaign and loadout challenge each keep a personal best in this browser.

A tag-out teaches the rival which routes you took and where you walked, sprinted, or crouched. An amber trap can appear on a repeated route or where the rival lost sight of you. Jump over it or go around. Ground contact slows you for 2.8 seconds.

The development and preview servers include `POST /api/rival-plan`. Set `OPENAI_API_KEY` on the server or in the ignored project `.env`. If several projects share an environment file, point `RIVAL_ENV_DIR` in the ignored `.env.local` to its directory. After a tag-out, the server sends up to six numeric movement summaries to OpenAI. Coordinates stay in the game. The model selects a candidate, while local movement memory supplies an immediate fallback. Static-only hosting uses the local strategy unless the same-origin endpoint is deployed. [OpenAI Responses API](https://developers.openai.com/api/docs/guides/text)

## Model placement

`public/campus.json` contains building footprints with stable OpenStreetMap IDs. A way uses `w<ID>` and a multipolygon outer ring uses `r<ID>-<index>`. Coordinates are local meters with X east and Z south. Use the `x`, `z` and `roof` values computed in `makeCampus` to place replacements. Omit the matching block from the geometry batch when replacing it with a model. Keep the footprint for outdoor collision unless the model needs different collision.

Both modes use the expanded campus dataset. Vite builds both pages into `dist/` for static hosting.

## Data sources

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the building footprints, paths, streets, green areas and landmark names under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The modified map dataset is available under the same terms at `public/campus.json`.
- [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program) provides the public-domain elevation data. The export is a regular grid in EPSG:4326 with west-to-east columns and north-to-south rows.
- [UC Berkeley Campus Map](https://www.berkeley.edu/map/) is a landmark reference.

To regenerate the snapshot, download the [OpenStreetMap XML](https://api.openstreetmap.org/api/0.6/map?bbox=-122.2674,37.8672,-122.2478,37.8754) and the [USGS elevation TIFF](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=-122.2674,37.8672,-122.2478,37.8754&bboxSR=4326&imageSR=4326&size=196,82&adjustAspectRatio=false&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image). Run the importer with Python and Pillow installed.

```sh
python scripts/import-campus.py berkeley.osm elevation.tif public/campus.json
```
