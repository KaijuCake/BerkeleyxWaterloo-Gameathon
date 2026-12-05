# Lighting Review

A local art-direction pass for *Flip Side: Berkeley*, based on main at `c3e7928`. The fixed cameras and playable preview use the same campus renderer, models, interiors and lighting code.

## Open the preview

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 5181 --strictPort
```

| Entry | What to try |
| --- | --- |
| [Lighting Review](http://127.0.0.1:5181/campus-run/?lighting=preview&review=1) | Pick a landmark. Toggle **Day / Night** and **Original / Preview** at the same camera position. Replay either event with sound, then try it muted. |
| [Play campaign](http://127.0.0.1:5181/?lighting=preview) | Cross Sather Gate during the tutorial. The existing continuation link carries the preview setting and mascot into the timed campus. |
| [Start at Sproul](http://127.0.0.1:5181/campus-run/?mode=campaign&lighting=preview) | Enter the blue portal, then head west from Sproul Hall's entrance toward the plaza. Approach the freestanding lamp west of the portico. |
| [Daylight campus walk](http://127.0.0.1:5181/campus-run/?lighting=preview) | Walk freely into Doe Library and visit the reading room upstairs. |
| [Ordinary campus](http://127.0.0.1:5181/campus-run/) | Open the baseline build without the preview modules. |

Keep the preview on its own local port to give it a separate browser storage origin. The Lighting Review cameras run outside the campaign and do not start a bell cycle or write a checkpoint. The [day and night comparison sheet](../public/lighting-review/day-night.jpg) contains eight captures of the rendered game.

## Art direction

Warm afternoon sun picks out the stone and bronze against cooler sky fill. The night sky uses the existing campus panorama as a low-contrast cloud source. Local light comes from the gate globes, the plaza lamp and library reading lamps. The Campanile's dial illumination sits behind its original hands and hour marks. Doe's north-wall glazing and lamp positions follow each authored floor; entering or leaving a floor restores the previous room's lights.

The Sather Gate crossing follows the tutorial's 2.55-second rift clock. The far sky cools first, the local gate light contracts, then the path settles into its night exposure. The review replays this envelope from a fixed camera with the Campanile bell.

The Sproul lamp sits at campus coordinates `x = -148, z = 184`. Coming within nine meters at night starts one fault per bell cycle. The hum fades, the short sounds at 0.72 seconds, and the relay sounds at 2.25 seconds. The light returns smoothly by 3.7 seconds. Reduced motion lengthens the dimming fade. Pause holds the event clock. Muting silences its three recordings through the existing campus mixer. They come from the team's [Flip Side audio handoff](https://github.com/KaijuCake/BerkeleyxWaterloo-Gameathon/tree/5f8a25ac7373bba8c8684b8b9ce3df9c3878750e/audio/flip-side).

## Checks

Run `node --test` and `npm run build`. The lighting tests cover the crossing envelope, one fault per loop, paused timing, recovery, and reduced motion.

In a desktop Chromium run at a 1120 × 720 viewport, the fixed night cameras at Sather Gate and Doe both had a median frame interval of 16.7 ms in Original and Preview. The preview added two active local lights at each shot. Across 18 settled frames per sample there were zero shadow-map refreshes. Returning from Doe to the gate restored the original light count. These samples describe this machine and these cameras.

The ordinary campus entry was also compared to a separate checkout of main at the same browser size. The 712 × 611 canvas captures were pixel-identical. Gameplay checks exercised the tutorial crossing, Doe entry and exit, all three caches, two lamp faults separated by a loop reset, the Campanile elevator and the bell's return to daylight. The automated route repositioned the player between distant interactions.

In a 390-pixel touch viewport with reduced motion enabled, both replays completed. Web Audio played the bell, hum, short and relay. Replaying while muted started zero audio voices. The comparison sheet returned a JPEG from the production build.
