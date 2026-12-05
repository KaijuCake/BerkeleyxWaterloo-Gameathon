# Flip Side: Berkeley — audio handoff

Start with **Postcards from Sproul** in the listening room. Click **First handoff** to hear the guitar pass its phrase to the clarinet. **A · Previous arrangement** and **B · Revised ensemble** switch at the same playback position and matched loudness. **Campus in Six Cuts** plays the score against six scenes from the game.

| I want to… | Open |
| --- | --- |
| Send the player to a teammate | [Download the offline review ZIP](downloads/Flip-Side-Audio-Review-v3.zip). Extract it and open `index.html`. |
| Listen from a clone | Open [flip-side/review/index.html](flip-side/review/index.html) in a browser, with `clips/` beside it. |
| Implement a game event | Read the [integration guide](INTEGRATION.md) and the [runtime asset manifest](runtime-cues.json). |
| Edit or mix a cue | Open the [48 kHz, 24-bit WAV masters](flip-side/masters/) and look up its ID in the [full cue sheet](flip-side/review/cue-sheet.json). |
| Find a character, pickup or alternate take | Browse the [earlier sound libraries](archive/README.md), including Oski, King Warrior, three shadow enemies and item Foley. |
| Rebuild the music or credit the sources | See the [render instructions](flip-side/README.md), [arrangements](flip-side/tools/arrangement.py) and [recording credits](flip-side/review/credits.html). |

## What to copy into the game

The current edition contains **203** catalog entries. The runtime manifest selects **97** candidates, including 10 revised music loops, 40 movement variations, 18 interior beds, 10 outdoor ambience or distance cues, six transitions, eight gameplay cues, four creature cues and the recorded Campanile bell. Each entry gives the repository-relative path to its browser clip and WAV master. The 106 review entries include scene mixes, synchronized Foley comparisons, older arrangements, the earlier bell and three optional streetlamp cues.

Use the individual cue IDs for gameplay. The 46 scored walks and event timelines pair with Foley-only versions for listening. Their footsteps and event timing are already printed into the audio. The supplied browser encodes use FLAC for loops and AAC in M4A for one-shots. The file named `bgm-sproul` is the revised ensemble take. Its earlier arrangement carries the `-previous` suffix. The sheet maps 20 selectable outdoor landmarks, a supplemental Memorial Glade audition and 18 interior areas across nine buildings.

## Versions

| Edition | Location |
| --- | --- |
| Flip Side v3 | The files in [flip-side](flip-side/), including all ten revised and ten previous music takes, and the updated scene mixes. |
| Flip Side v2 | [First scored edition and its complete masters](https://github.com/KaijuCake/BerkeleyxWaterloo-Gameathon/tree/023c2af/audio/flip-side). |
| Flip Side v1 | [Original campus scene and Foley edition](https://github.com/KaijuCake/BerkeleyxWaterloo-Gameathon/tree/3faa872/audio/flip-side). |
| Earlier prototypes | [2:14 at Doe, Berkeley After the Bell and the first audio sketch](archive/README.md). |

The v3 review uses `sritej@37053426` as its listening baseline. The integration guide follows `sritej@8481f7b`, which has a three-minute loop, three keyed chests and a final victory bell.

The master ZIP can be reproduced from a checkout with Python 3.9 or later. Run this command from the repository root. Replacing `masters` with `review` packages the offline player.

```sh
python3 audio/package.py masters ./audio-exports
```
