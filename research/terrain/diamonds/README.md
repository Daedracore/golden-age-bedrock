# Diamond audit for v5.16.15

Bedrock Dedicated Server 1.26.70.3. Use a fresh legacy research/device fixture per seed and arm. Load measure.js as a separate test behavior pack with @minecraft/server 2.12.0. Save stdout as ARM_SEED.log until MEASURE done. Use seeds 1024, 12345, 24680, 8675309 and -91721.

* diaBase uses the probe alone.
* diaPack adds BP features and feature_rules from ffc8880 plus the research/terrain/erosion overlay.
* diaEight duplicates diaPack with count 8 in diamond_ore_feature.json.

Run compare.py beside the logs to regenerate results.json. Each sample covers 64 chunks at X/Z −64 through 63, Y 0–63 with a loaded border. Total includes deep (deepslate). Air and lava count ore blocks with a touching face. Air includes sealed pockets. Chunks counts occupied chunks. Levels groups by block Y.

Hits lists how many of 256 straight 128-block tunnels per sample would intersect or directly expose ore, ordered by feet Y 1–15. Test every row and column with one block width and two blocks height. These lines overlap and ignore obstacles, bedrock and lava. This is a geometric comparison of the same coordinates, not independent trials or player mining times. Only generation data was tested, without gameplay scripts or players. No Java Beta reference world was used.
