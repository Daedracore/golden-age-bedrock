# World purity · build 53

[Remaining blocks and locations](blocks.md) · [Paired counts](paired.md) · [Sample data](samples.json)

## What changed

In the same 400 Overworld chunks, the number of distinct IDs outside the project's Beta block list fell from 102 to 61. Another 272 chunks added nine IDs. Across all 42 sampled areas, 23 had no flagged blocks. Structure sites are deliberately overrepresented. This is a diagnostic sample, not an estimate of what fraction of the world is clean.

- Set the template header and fresh level metadata to base game 1.13.0. The retail engine and modern pack API dependencies did not change. Geode blocks, dripstone and the sampled ruined portal at seed 1024 X88 Z392 no longer appeared. In a separate 16-chunk control at the origin on seed 1024, 1.0, 1.2, 1.10, 1.13 and 1.17 gave identical counts of stone, diamond ore, iron ore, short grass, Granite and Diorite. Going earlier than 1.13 did not remove the sampled village, shipwreck, outpost or monument.
- Suppressed the silverfish, beehive, fossil, roofed tree with vines, jungle bush and undecorated jungle tree feature IDs using the pack's existing inert feature method. The silverfish feature controlled mountain infested stone, not stronghold infested stone bricks. The forest sample at X−224 Z−96 retained oak. Dark oak remains at structure locations. Seed 12345 X−544 Z−608 lost 49 fossil bone blocks compared with the intermediate build.
- The one-time chunk pass clears aquatic growth including coral back to water through Y127 and clears selected plants throughout the Overworld height. Natural sea level checks alone missed pond seagrass at Y66. World generation may show the plants briefly. Protected chunks skip the pass. Only use fresh test worlds. These are real edits and the script cannot distinguish every player-built block from natural terrain.

## Remaining decisions

The largest natural block groups are mesa terracotta (seed 24680, X−1504 Z928), packed ice (1024, X−672 Z−1760) and magma with associated bubble columns. Decide on the supporting block before the bubbles as they can regenerate. Deleting terrain would leave holes. No new solid replacement palette was assumed.

Legacy structures still generate. On seed 1024 these include the village (568,−328), stronghold (146,−766), monument (2392,1928), mansion (−8840,9080), outpost (−1752,3144), shipwreck (−632,−616) and ocean ruins (8,−376). Candidate feature and rule overrides still left identifying blocks. Changing materials alone cannot erase a footprint. A mineshaft at (−336,−176) also illustrates how a structure made of permitted materials can escape an ID check. The existing pack diverts players from the End. Do not delete player builds in an attempt to remove structures.

## Method and limits

Bedrock Dedicated Server 1.26.70.3. For each seed in [overworld.js](overworld.js), extract the template into a fresh disposable world without the root manifest and template text files. Set RandomSeed in the little-endian level.dat to the sample seed. Copy the probe beside BP scripts/main.js and import it from that file. Start with no players and collect the AUDIT lines through FINISH53. The probe modifies the world. Never package it for players.

Each 64×64 sample begins two chunks before the chunk containing the supplied point. The probe calls the real visitForest function once per chunk and scans Y0–255. The comparison uses the same seed and coordinates, not necessarily identical biomes or tick timing. Exclusions are air, the pack's Beta ID set and intentional ga: blocks. The check does not detect modern states or textures of allowed blocks. Entity snapshots only showed pigs, dropped items, falling blocks and chest minecarts. They do not exercise normal player-dependent spawning. Server scripting checks do not prove iOS template compatibility, touch performance or visual quality.

In eight separate seed 1024 Nether chunks, the existing scrubFineDetails generator was run to completion in a ticking area per chunk. Quartz ore and magma were present before and no flagged blocks remained afterwards. No Nether changes shipped. The sample does not establish fortress removal.
