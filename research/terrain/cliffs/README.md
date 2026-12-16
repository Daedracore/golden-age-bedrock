# Legacy cliff trials, iPhone v5.16.13

Bedrock Dedicated Server 1.26.70.3 rejected both 1.16.0 and 1.26.0 format extreme_hills biome overrides in the legacy fixture with “Custom Biomes can only be added for world versions 1.21.110 and up!” Neither produced the gold surface marker or changed sampled terrain. This tests the combination, not individual height properties.

Native feature rules worked. A side-attached stone shelf grew preferentially along the placement scan. Changed-mask transitions across chunk boundaries per face were 3.92× and 2.29× the overall rate. Tapered erosion in ../erosion measured 2.44× and 1.17× respectively. Small sample alignment matters. Inspect edges manually. The test selects a moving vertical band using heightmap and noise and samples two tilted 2D noise fields at up to 14 heights per column. Only stone can become air. This can expose ore, break stone in structures or leave suspended soil. The field's seed dependence is unknown. Repeating each seed reproduced the sampled stone/dirt/grass union. No Java Beta parity or phone performance measurement.

## Reproduction

Use fresh research/device legacy worlds and the BP features and feature_rules at 50dda9b. Install measure.js as the main script of an independent test pack with @minecraft/server 2.12.0. Capture server stdout until MEASURE done. Use airA_SEED.log for controls. Overlay the two directories in ../erosion for airB_SEED.log. Run compare.py from the log directory with NumPy and SciPy. The script samples 128×128 columns at Y64–111 around X/Z −608/−224 and −32/−224 respectively. Outside means air connected by faces to the sample ceiling. Paths beyond the bounds are invisible. A roof cell is removed stone connected to outside air with stone, dirt or grass block immediately above. Counts represent blocks, not separate caves.

| Seed | Height cap above band start | Stone to air | Outside | Roof cells |
|---|---:|---:|---:|---:|
| 1024 | 24 | 567 | 534 | 149 |
| 12345 | 24 | 3264 | 862 | 258 |
| 1024 | 15 | 202 | 183 | 58 |
| 12345 | 15 | 1062 | 404 | 71 |

The cap of 15 in band.json lost most visible roofs. Keep 24 for the phone trial. Next compare the full pack on device, especially the thin ridge at −578/85/−270, against the previous build. Monitor rapid exploration and check for square edges.
