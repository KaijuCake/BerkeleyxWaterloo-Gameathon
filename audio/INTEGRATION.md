# Sound implementation guide

This guide follows the playable branch at `8481f7be2bde6912a743cb70749614dc6652a74f`. The source links below open the game files in this checkout. The demo captions and trigger notes in the audition catalog describe the earlier twenty-minute prototype at `37053426`. Use the current game state changes below when wiring the new audio.

## Asset loading and mixing

Start with [runtime-cues.json](runtime-cues.json). Its 97 entries point to browser files and corresponding editing masters. Copy the selected browser files into the game's public asset tree and resolve them through the project's asset base. Preserve the applicable [credits](flip-side/review/credits.html) alongside distributed audio. The [coverage sheet](flip-side/review/cue-sheet.csv) gives a room bed or exterior zone and score ID for each location.

Unlock the shared player on the first start gesture. Preload the opening, movement and interaction cues, then load room beds and music as the player approaches a location. Give music, ambience and one-shots independent levels. Keep one score playing across adjacent rooms that use the same ID. Crossfade changes of room or exterior bed and add a little hysteresis at zone boundaries. At the tower, ease the score down before the clapper attack and leave the bronze tail audible.

## Player actions and state changes

| Event | Suggested sound | Where to trigger it |
| --- | --- | --- |
| Start at Sproul, then enter the Flip Side | `bed-upper-sproul`, `bgm-sproul`, then `flip-side-entry`, `bed-night` and `bgm-night` | The two phases of `start()` in [ryan-game.js](../src/ryan-game.js) open the prologue and then call `controls.enterNight()`. |
| Walk, sprint, sneak or land | Select a variation from `paving-*`, `grass-*`, `indoor-hard-*` or `stone-steps-*`. Use a softer walk for sneaking. | [main.js](../src/main.js) already measures accepted displacement, stride and landing before calling [footsteps.js](../src/footsteps.js). Pass the existing `stepMode` to audio. Keep `ryan.hear()` tied to movement so mute or failed loading never changes AI hearing. Use stone stairs where the map identifies them. |
| Enter a building, change level or leave | `door-open`, `stairs-link`, `skybridge-link`, `tower-elevator`, `door-exit` and the target `room-tone-*` | Use the completed door/link transition and building ID plus zero-based level in `enterInterior()` and `leaveInterior()`. Distinguish physical doors from portals and resets. Restore the current exterior state on exit. |
| Pick up a key, open a chest, take the Return Key | `key-gain`, `chest-key`, a short denied response and `key-use` for the tower | In `stationAction()`, compare key ownership before and after the action. [CampusRun.chest and takeReturn](../src/run.js) separate the third chest opening from the next interaction to take the Return Key. Trigger confirmation only for a newly acquired key. All three current chests have rewards. |
| Trigger the seal, hear the rival or enter pursuit | `seal-chime` on first curse, `bgm-hunt` on entering pursuit, then fade to the location score when the search ends | [ryan-game.js](../src/ryan-game.js) handles `hear()`, `dispatch()`, `swipe()` and `tick()`; [rival.js](../src/rival.js) owns patrol, investigation, pursuit and search. A five-second dispatch ping is distinct from the initial curse. Audition `patrol-alert` and `patrol-step` from After the Bell for monitors. The current creature breaths and catch cue are alternatives for a threat voice. |
| Character and equipment identity | Oski and King Warrior have distinct footsteps, material sounds and scratch rival lines. Three shadow enemies have separate approach, windup, strike, hit and dispersal cues. | The [After the Bell cue sheet](archive/after-the-bell/masters/cue-sheet.json) identifies the actor, action and dry/radio take. Select the actor and gameplay context explicitly. The archive also includes individual pickups, key insertion and turning, equip and unequip. |
| Errands, shops and bookmarks | `doe-book-in` for a successful book return, `ui-confirm` for a new payment, `item-equip` for a successful purchase. Select separate link and crossing sounds for portals. | Connect to completed actions in [errands.js](../src/errands.js), `stationAction()` and [run.js](../src/run.js). Shared confirmations can cover boba, the camera and the earbuds until a bespoke cue is selected. |
| Manual reset, timeout or loss of health | Archived `loop-reset-manual`, current `bell-cycle-expired` or the selected catch sound; `respawn-anchor` can cover the return to Sproul. | Pass the reset reason through the shared cleanup. Stop the previous room and pursuit loops before restoring the active exterior. |
| Unlock Campanile, ride to the summit and ring once | `checkpoint-denied` while locked, `key-use` on first unlock, `tower-elevator` on travel and `bell-campanile` on victory | The final gate is the successful `run.ring()` in `win()`. `run.unlock()` and `towerLink()` cover the earlier steps. HUD success text and bell audio should follow the same successful change of state. |
| Streetlamp fault and return | Loop `lamp-hum` at the fixture, play `lamp-short` at the fault and `lamp-relay` on restoration. | These are optional lighting assets. Drive the visible fault and sound from the same fixture event when that event exists. |

## Gameplay acceptance route

1. Start at Sproul, cross into night, move across paving and grass, sprint, sneak and land. Press against a wall. Only accepted motion should create additional steps.
2. Go through Doe and the Glade, enter and leave a building, change floor and cross a portal. Check the bed and score after each change. Trigger the seal, enter pursuit and lose the rival.
3. Collect the three keys, open their matching chests and interact again to take the Return Key. Try a locked chest and repeat a successful interaction. Verify each reward sound plays once.
4. Test manual reset, timeout and loss of health. Try a successful and denied purchase, a completed errand, pause, background and resume, and mute during pursuit. Finish with the tower elevator and a single victory bell.
