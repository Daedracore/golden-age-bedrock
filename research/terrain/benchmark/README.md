# Legacy generation benchmark

Five fresh worlds per arm, seeds 1024, 12345, 24680, 8675309 and −91721. Each sample spans X/Z −64 through 63 and Y 0–127. Equal numeric seeds do not produce matching landscapes across editions. These are small regional samples, not targets for every biome.

| 320 chunks per arm | Java Beta 1.7.3 | iPhone 5.16.15 | Mobile candidate |
|---|---:|---:|---:|
| Diamond blocks | 1370 | 917 | 1362 |
| Diamond blocks Y16+ | 243 | 0 | 270 |
| Diamond touching air | 32 | 12 | 17 |
| Diamond clusters | 302 | 225 | 277 |
| Coal / iron | 56466 / 31049 | 56539 / 31174 | 56537 / 31174 |
| Gold / redstone / lapis | 3139 / 10495 / 1227 | 2786 / 8272 / 1103 | 2786 / 8271 / 1103 |
| Air below Y48 | 128554 | 162448 | 162446 |
| Lava below Y48 | 34079 | 36454 | 36456 |
| Lava bodies ≥20 blocks | 102 | 81 | 81 |
| Spawners / mossy cobblestone | 5 / 264 | 7 / 396 | 7 / 396 |
| Near-water sand / gravel | 908 / 0 | 400 / 141 | 786 / 314 |
| Near-water columns | 1434 | 3530 | 3530 |

Diamond clusters use 26-neighbor connectivity, lava uses faces. Spawners are a dungeon proxy. Air includes openings to the surface. Near-water columns use the highest stone/dirt/grass/sand/gravel/sandstone at Y62–65 within five horizontal steps of water at Y62. New shore treatments change Y62 directly against water, including inland lakes. They don't widen every beach. Seed 1024 has a useful inspection area around X42 Z−55. The shore test changed sand or gravel in 709 columns across three seeds. All touched control water horizontally.

Count 9 alone (coast) gave 1293 diamonds with no upper band. Count 10 (ridge) gave 1605. The nextA count 8 trial placed the supplemental band too low. Mobile uses count 8 and a 21% attempt in Overworld-tagged chunks anchored at Y18–20. Observed ore ran Y2–19 with a sharper peak at 17 than Beta. Cave visibility is still low. Avoid adding more caves given the void counts. Increasing cliff erosion by lowering the threshold to 0.40 (ridge) increased stone/soil over air at Y66–110 from 4470 to 4651. Beta measured 2538. This includes caves, so retain the existing setting pending visual tests.

No hits for census group 201. Group 202 still returned 5533 blocks. Geode and dripstone feature stubs in nextA did not reduce it. Leave them out. On stock legacy seed 1024, adding false byte tags MapFeatures, GenerateStructures and generate_structures together left all /locate structure results unchanged. Village (568,−328), mineshaft (−336,−176), stronghold (146,−766) and ruined portal (88,392) remained locatable. This tests location, not physical removal. No structure deletion ships.

## Repeat

Use a licensed [Mojang Beta client](https://piston-meta.mojang.com/mc/game/version_manifest_v2.json) b1.7.3 with SHA-1 43db9b498cb67058d2e12d394e6507722e71bb45. No game binary or generated world is included. In a fresh folder compile Reference.java against beta.jar, then run java -cp .:beta.jar Reference 1024 12345 24680 8675309 -91721. The harness calls the client world constructor and block getter directly and loads a two-chunk margin. A fresh repeat of 1024 differed at 306 of 2097152 positions, with unchanged diamond count.

On BDS 1.26.70.3 load census.js as an independent script pack using @minecraft/server 2.12.0, alongside BP features and feature_rules plus research/terrain/erosion in fresh research/device worlds. Use ffc8880 for scan and this revision for mobile. Save complete stdout as ARM_SEED.log. Run python compare.py beta scan mobile beside the logs and binary samples with NumPy and SciPy. The extra historical JSON files document development trials. The census groups Bedrock types into numeric categories listed in census.js. Groups 201–203 have no Java equivalent. No gameplay scripts, iOS rendering or player edits were measured.
