[Current terrain direction and measured limits](direction.md)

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

## Tree shapes

[Tree probe](trees.js) runs only in a separate test behavior pack on Bedrock Dedicated Server 1.26.70.3 with beta APIs. Start fresh 1.17 fixture worlds for each seed with the features and feature_rules directories from 4d9eee0, then repeat with the tree overrides. Check server logs for SITE lines and discard incomplete runs. Each site covers 128 × 128 blocks centered at X/Z, Y 48–175. These are mixed biome samples.

| Seed | Center | Metric | Before | After |
|---|---|---|---:|---:|
| 1024 | 352, −32 | Acacia trunk bases | 22 | 0 |
| 1024 | −224, −96 | 2×2 bases | 96 | 12 |
| 1024 | 0, 0 | Horizontal logs directly on soil | 8 | 0 |
| 12345 | 672, −2528 | 2×2 bases | 32 | 0 |

A base means a vertical log on dirt, grass block or podzol with two more matching logs above. Wide counts matching 2×2 footprints at that level. H means horizontal log, including branches. GroundH approximates fallen wood. StraightLeaf counts bases with leaves immediately above the continuous matching column. Missing counters mean zero. These proxies cannot identify every tree or prove a silhouette is historically accurate.

Savanna, roofed, jungle and mega jungle features now select native oak and fancy oak at 4:1 attempt weights. Placement can fail. Some dark oak and jungle logs persist. The fallen feature stubs were tested together, so individual effectiveness is unknown. No player scripts are needed to reshape trees.

## Giant mushrooms and canopy

Seed 1024, same tree probe windows. Count each column once if oak, birch, spruce or dark oak leaves occur at Y48–175. Spawn had 7951/16384 covered columns and the mixed roofed forest site had 4589/16384 in both the tree and erosion builds. The regional averages include open ground. Neither estimates Beta parity.

The roofed site had 285 columns with giant mushroom blocks. Stubbing huge_mushroom_feature and its red and brown variants among other candidates left 285. Redirecting select_roofed_tree_feature produced 337 with and without stubs. No tested suppression worked. Removed four black textures and two block mappings to inherit vanilla rendering. Check near −276,68,−102 on iOS.

## Forest floor and fern density

Seed 12345 on BDS 1.26.70.3, X/Z centers below, same 128×128 windows at Y48–159. Fresh legacy worlds using the v5.16.33 feature set and the erosion overlay. The new weighted fern rule tries one in six short ferns, retaining placement and survival checks. Large ferns are separate.

| Site | Before | After |
|---|---:|---:|
| Bamboo jungle 864, −1696 | 379 | 62 |
| Mega taiga −288, 928 | 79 | 16 |
| Jungle 672, −2528 | 142 | 30 |

The first control window had 6844 bamboo blocks and 3269 podzol blocks. A bamboo_feature stub alone left both counts unchanged. The attempted final pass replacement also left both present. The installer falls back to visible client textures instead of deleting blocks. The reported phone location 111, −17 needs its own seed to identify the biome.

## Forest cleanup trial after build 41

On Bedrock Dedicated Server, count 128×128 areas centered at X/Z (864, −1696), (−288, 928) and (672, −2528), Y48–159. On seed 12345 a final-pass fixed grid targeting bamboo, vines, cocoa and berry bushes at Y56–103 left 6,822 bamboo in the first sample and 4,761 vines in the third. Feature name overrides also failed. This does not rule out other placement orders.

For the fallback, call Dimension.fillBlocks once per 16×16 chunk with the filter in forestFloor.ts. In those areas it replaced 8,466, 174 and 4,878 blocks respectively. Seed 1024 returned 0, 0 and 1,535. Bamboo, bamboo saplings, vines and sweet berry bushes counted zero after the operation. Cocoa was included in the fill but not counted independently. No immediate item entities were observed. Desktop timing for each 64-chunk batch ranged from 1 to 8 ms, excluding loading and persistence. This does not predict iPhone frame times.

In a packed test world on seed 12345, call visitForest twice for chunk (54, −106), then protect (55, −106) and visit it. Results were true, false, true, false. After stopping and restarting the server all four calls returned false. The automatic player loop, rapid traversal and delayed drops still require device testing.

## Topsoil trial, build 45

Seed 12345, 64 chunks each at the three forest test centers above and (0, 0), Y48–159. Compare fresh worlds before and after calling visitForest for each chunk. The bamboo jungle and mega taiga samples contained 3,393 and 6,257 podzol respectively, plus 1,828 coarse dirt in the latter. All counted zero afterwards. The four samples also lost 399 seagrass, 12 melons and nine red mushroom blocks. The desktop server spent 62, 98, 13 and 10 ms respectively in the 64 calls per area. The player loop schedules one chunk per tick.

A separate six-column test placed podzol over coarse dirt over stone. Air, snow layer and fern yielded grass over dirt. Log, water and stone yielded dirt over dirt. Stone bases stayed intact. This is an immediate cover check, not a skylight simulation.

### Build 73 terrain comparison

Sampled 96×96 areas centred at X/Z (-608,-224), (-672,-1760), (0,0),
(288,-992), (-224,-96) on seeds 1024 and 12345, Y32–143 on Bedrock
Dedicated Server. Each arm covered 360 chunks. The control retained
base_game_version 1.13 and the measurement script.

| Condition | Low columns | Detached coal blocks |
| --- | ---: | ---: |
| Build 73 | 52 | 1 |
| Without erode_hills | 52 | 1 |
| Native control | 53 | 1 |

A low column falls at least ten blocks below all four cardinal samples
three blocks away after ignoring common vegetation. Adjacent columns can
belong to one opening. The area near (288,-992) on seed 12345 accounted
for 49 of 52 in both pack runs and 50 of 53 in the control. The isolated
coal at (-32,44,-34) on that seed had no solid face neighbours in all
three runs. We excluded coal groups crossing the sample boundary.
These observations do not establish the cause of every reported vein
or crater. Keep erosion unchanged pending a reproducer unique to the pack.
