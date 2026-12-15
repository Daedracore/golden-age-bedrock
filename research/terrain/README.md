# 1.17 terrain comparison, 15 December 2026

Bedrock Dedicated Server 1.26.70.3. Five fresh worlds per arm using identical seeds (24680, -91721, 12345, 1024, 8675309), X/Z −64 to 63, Y 0 to 127. Each area is 64 chunks. The control was native legacy generation with a counting script. The candidate included the new world pack, experiments and counting script. Neither arm included a player. These samples are not a survey of every biome.

[Per-seed measurements](counts.json) record block counts. Ore tuples are count, minimum Y, maximum Y and number at or above the expected exclusive ceiling for the six classic ores. Empty tuples use 256 and −1 for extrema. Counts for double plants include both halves. The control did not count deepslate ore variants separately, so changes in normal ore counts alone do not measure total mineral abundance.

| Blocks | Control | Candidate |
|---|---:|---:|
| Two-block grass | 308 | 0 |
| Short grass | 7,554 | 1,480 |
| Large ferns | 526 | 0 |
| Grass ground | 68,238 | 68,078 |
| Copper ore | 19,618 | 0 |
| Emerald ore | 110 | 0 |
| Granite, diorite, andesite, tuff and deepslate | 929,064 | 0 |
| Glow lichen | 719 | 0 |

The weighted grass feature tries one short tuft per six choices. Survival and placement checks still apply. Inert features match only structure void, following the Relica 49d5600 technique. An isolated test of the old grass_feature ID alone with stone edits left 2,095 short grass on 24680. The tall_grass_feature replacement and double plant patch controls were decisive. No recurring script searches for plants.

The six vein definitions use the classic count targets from Relica's earlier model, limited to stone. Native legacy generation owns positions. Observed candidate Y ranges were coal 2–109, iron 2–63, gold 2–31, diamond and redstone 2–15, lapis 2–29. No out-of-band hits in those samples. Mesa and other special distributions need separate checks. No claim of Java seed parity.

Emerald feature stubs failed. A final-pass native fixed grid restricted to extreme_hills converts emerald ore to stone at Y 0–31. It makes 8,192 placement checks per eligible chunk. Measure mountain traversal on phone and drop that rule if it causes stalls. All changes act during generation. No edits to existing builds, ravines or fallen logs are attempted.

To reproduce, run npm run build then WORLD_SEED=24680 python3 scripts/device.py. Extract the world into a new disposable BDS world directory. Copy [measure.js](measure.js) alongside its behavior pack scripts/main.js and append an import of ./measure.js to that entrypoint. Run with console content logging and inspect MEASURE and LOOTS. Repeat with fresh folders. For controls use a plain 1.17-base world and run only the counting portion as a stable script. Do not ship the probe.

The 35 structure table paths loaded in all five candidate worlds. Each received five sample draws per world through getLootTableManager. The tables use classic item families, with themed approximations for structures that never existed in Beta. In-world chest routing, iOS frame pacing and spawn safety remain device checks. Ravines and post-Beta structures can still appear.
