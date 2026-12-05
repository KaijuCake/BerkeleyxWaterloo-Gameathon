# Flip Side: Berkeley — Local Audio Review

Target: Berkeley × Waterloo Gameathon, sritej, commit 370534260e62bfa59cd00a119a7f5f275515ae12. This folder contains the scored listening edition. For the current game hooks, asset choices and earlier character libraries, see the [team handoff](../README.md).

## Review

Open `review/index.html` from this folder or extract the portable review archive and open its `index.html`. Start with **Postcards from Sproul**. All ten pieces offer **A · Previous arrangement** and **B · Revised ensemble**. Switch while playing to stay on the same beat. **First handoff** starts just before another player takes the melody. **Loop turnaround** plays the last bar into the opening when Loop is enabled. The takes have matching integrated loudness. **Campus in Six Cuts** places the new arrangements in a 46-second scene reel. Use the chapter buttons to jump between them. **Music + Foley** and **Foley only** keep the same position and foreground level. The **Original score** section plays the complete eight-bar loops. The two Campanile bell takes still have their own level-matched comparison. Use Outdoors and Interiors to find each mapped location. Every clip has a stable ID and a download in the player. The WAV delivery contains 48 kHz, 24-bit PCM masters and the cue sheet.

The coverage sheet maps all 20 selectable landmarks, a supplemental Memorial Glade sample, and all 18 playable interior regions in nine buildings. The outdoors rows describe day audition mixes and list the shared Flip Side bed where applicable. Interior rows link a room tone and footstep audition to the building ID and zero-based level in the source. The music and Foley columns identify the proposed score and synchronized comparison for every walk. Each full mix in the JSON carries its score IDs, with bar offsets and entrances for the individual scenes. The full JSON catalog includes trigger notes for all 40 movement variants and the event scenes. Feature mixes are reference timelines for review and do not define game timing.

## Production

- The ensemble arrangements assign a single melodic line to alternating players. The bass and accompanying instruments share its accents and harmonic changes. Each player uses the same slight timing movement toward both cadences. The score comparison uses the archived v2 masters and static gain measured with EBU R128.
- The ten original compositions range from a syncopated plaza guitar trio to the seven-eighths chase. Each location uses a written musical entrance, a walking pattern and a spatial detail. The score drops out for the flip strike, the catch and the checkpoint bell. The audition reel was edited from the same full and Foley-only masters.
- The bell starts with Sadiquecat's licensed recording. Its direct sound is kept dry enough to hear the clapper before a locally constructed early-and-late stone response. The former local synthesized strike and the recorded take are level-matched for A/B.
- Stream and plaza recordings support the outdoor layers. Foley, creature breaths, transitions and room layers were made locally. Source links, attribution, licenses and modifications are in `review/credits.html`.
- The executable processing chain uses Apple native EQ and Reverb Audio Units, then FFmpeg convolution, compression, limiting and browser encoding. It can be rerun without GarageBand or a cloud service. No runtime plug-in is required.

```sh
swiftc -parse-as-library tools/apple-space.swift -o /tmp/flip-side-apple-space
swiftc -parse-as-library tools/score-sampler.swift -o /tmp/flip-side-score-sampler
python3 tools/render.py --ffmpeg /path/to/ffmpeg --apple-space /tmp/flip-side-apple-space --score-sampler /tmp/flip-side-score-sampler
```

The renderer uses Python with NumPy, FFmpeg and the macOS audio frameworks. Source recordings and the ten exact v2 score references are in `source/`. By default it reads the earlier bell from `../archive/after-the-bell/masters/tower-bell.wav`. The optional `--previous-bell` and `--previous-masters` flags accept alternate inputs. The latter can be a folder of score WAVs or the original v2 masters ZIP. The game snapshot for the listening arrangements is pinned in `source/scene-index.json`.

## Integration handoff

The 20-minute clock, automatically granted key and checkpoint captions belong to the audition script at `37053426`. The [game integration guide](../INTEGRATION.md) maps these recordings to the three-minute run, the rival, the three keyed chests and the final tower bell in the handoff branch.
