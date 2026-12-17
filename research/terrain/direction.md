# Terrain direction after Build 78

17 December 2026 · iphone-build · reference commit 5c00dda · retail iPhone and Windows

## Design decision

Make the land itself feel strange. Prioritize abrupt changes in relief, deep shaded shelves, natural bridges, occasional isolated spires and very rare suspended land. Leave stretches of quiet ground between them. Reduce the visual dominance of long winding rivers while preserving irregular lakes, inlets and coastlines. Treat screenshots and walk-throughs as design evidence. Block purity alone cannot tell us whether a landscape feels right.

Keep base 1.13.0 for the next experiment. Work in native generation on fresh worlds. Keep existing saves, dungeon spawners, loot, mixed stone recipes, the village suppression and rare landmarks intact. The existing vegetation sweep is not a model for building terrain around players. Do not put the diagnostic marker into an installer.

## What is settled for now

- Version numbers select compatibility behavior in retail Bedrock. They do not load an old executable. The [Build 53 audit](purity/README.md) compared counts on 1.0, 1.2, 1.10, 1.13 and 1.17. The new paired test below directly compares heights. Reopen this question if the engine changes or there is a specific counterexample.
- [Legacy biome trials](legacy-biome-probe.md) found no visible effect from extreme plains height or a granite surface marker on iPhone. The server also reported a custom-biome version gate in [E3](../EXPERIMENTS.md). A new biome test needs a positive control and content logs.
- [E4 and E7](../EXPERIMENTS.md) found matching noise markers across seeds and an empty void control without working marker placement. Do not assume q.noise supplies the world seed. A scripted replacement Overworld has unresolved loading, persistence and phone performance costs.
- The [Build 73 comparison](README.md#build-73-terrain-comparison) reproduced low columns and detached coal without the erosion pass. Keep that pass as the control. It removes stone in a narrow band and cannot by itself add land.
- [Build 78](empty-hills.md) suppressed sampled village starts. Shipwrecks and outposts survived. Leave the surviving structures alone during this terrain trial. The distant bamboo pop is consistent with the 5 by 5 chunk cleanup in forestFloor.ts. Verify with a sweep-disabled control before attributing it to terrain.
- Dedicated rivers arrived in [Java Beta 1.8](https://minecraft.wiki/w/Rivers#History). River-like water can still look appropriate. No working river suppression mechanism has been demonstrated here.

## Measurements on Windows BDS 1.26.70.3

All probes used fresh copies of the Build 78 standalone world, with no players. Replace only the disposable behavior pack script entry with the measurement script. This isolates generation from runtime cleanup. Do not run on a save with existing terrain.

### Ground heights

Seed 1024. Change the length-prefixed baseGameVersion in level.dat from 1.13.0 to 1.0.0 for one copy and update the payload length. Use [height.js](shelf-probe/height.js) in both. Compare SHAPE arrays by window and offset. Each 64 by 64 window records the highest sampled ground block per column at Y 0 to 159, excluding foliage and water.

| Centre X Z | Ground Y range in both | Different heights out of 4096 |
| --- | --- | --- |
| 0 0 | 55–81 | 0 |
| -608 -224 | 44–94 | 0 |
| 288 -992 | 64–85 | 0 |
| -224 -96 | 54–69 | 0 |
| -672 -1760 | 61–72 | 0 |

All 20,480 heights matched. Counts and rolling position hashes of the selected blocks also matched per window. This does not establish identical caves, river networks, decoration or behavior across all seeds. No 1.0 phone release was needed for this comparison.

### Can generation add a shelf?

Use fresh 1.13.0 copies. Set the signed 64-bit RandomSeed before first launch. From [shelf-probe](shelf-probe), call probe.install(Path("path/to/disposable/behavior_packs/BP")) in Python and use [measure.js](shelf-probe/measure.js) as scripts/main.js. Start BDS and read SHELF in the log. Stop after FINISH53. The four diagnostic JSON files are generated outside the build inputs.

A fixed ellipsoid near (-602,74,-224) with a noise perturbation runs in final_pass across chunk boundaries. Only air can become a gold marker. Count markers, markers touching at least one face of stone, dirt, grass block or gravel, and markers with air directly below.

| Seed | Markers | Ground contact | Air below |
| --- | --- | --- | --- |
| 1024 | 719 | 124 | 128 |
| 12345 | 54 | 54 | 0 |
| 24680 | 2013 | 0 | 408 |

Native additive placement works. The same field can protrude, disappear into terrain or miss the sampled ground entirely. Contact is a proxy. It does not prove that every component is attached, or exclude contact with other materials. Fixed coordinates and gold are diagnostic only. This was not an iPhone performance test.

## Next experiments in order

1. **Cliff shelves first.** Keep Build 78 as control. Test a sparse region mask with one shared elevation band per formation. Probe whether neighboring heightmap reads are stable across chunk edges and independent of generation order. Select a high shoulder next to a drop. Extend a tapered, irregular stone lip outward through air. Avoid following each column vertically, which would copy the surface instead of forming an overhang. Reject detached components in offline evaluation. Keep deliberate floating islands for a separate low-frequency rule.
2. **Judge shape and cost.** Generate the same windows in forward and reverse order on 1024, 12345 and 24680, then on unseen seeds. Compare connected components, open air under shelves, abrupt cuts at chunk edges, unsupported trees, exposed ore, blocked doors, water leaks and generation time. Compare matched views from below and above. Check grass caps and tree placement order before adding either. Only promote a candidate after an iPhone travel test for stutter, seams and visible edits.
3. **Rivers are a separate experiment.** Start at seed 12345 near origin where the previous audit sampled river biome. Trace connected water, width, banks and exits to sea over a larger area. Compare a native river-filter marker with a positive land control. Test sparse land bridges or interrupted sightlines across narrow channels before attempting to alter water. A biome filter may only identify a channel after carving. Do not fill entire river biomes, lakes or oceans.
4. **Escalate only with evidence.** If native placement cannot make broad coherent landforms, use a small offline-generated region as a visual reference. Document its finite boundary and random-seed limitations. Keep the reusable template working. Do not silently switch to a finite map or a scripted void generator.

Append results here with the build, engine, seeds, coordinates, method, failure cases and decision. Distinguish forced placement from normal rates and server results from phone observations.

## Alternative for authentic landscapes · 17 December 2026

**Recommended next fidelity test.** Put a fixed, pre-generated Beta region ahead of further shelf tuning for a side-by-side phone trial. Keep the random-seed template available. This changes the experiment order above without committing the project to finite worlds. No conversion or import is proven yet.

- Native features add and carve local terrain. No general replacement for the retail Overworld density function has been demonstrated. A [custom dimension](https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/custom-dimension-api-tutorial?view=minecraft-bedrock-stable) starts empty. The Archive uses scripted fills in a void with a single ocean default. Its small room workload does not establish throughput for caves, soil, water, trees or lighting. Revisit E7–E9 before relying on it for survival, especially respawn, saved edits, multiplayer, biome behavior and iPhone travel.
- Start with a 512 by 512 block pilot around a verified landmark from a classic seed such as Glacier. Record the Beta version, exact seed input, landmark and spawn coordinates, generation order and margins. Use a fresh original save. The [benchmark harness](benchmark/README.md) samples block IDs only. Its output lacks metadata, entities and chest data. Use a full save or extend the exporter. [Chunker](https://github.com/HiveGamesOSS/Chunker) does not list Java Beta 1.7.3 as a supported input. Test a format bridge on a copy, checking for unwanted terrain or biome changes.
- Package one standalone .mcworld with its own populated database and the matching packs. Do not pass that database through the blank seed fixture or the current random-template path in scripts/device.py. Verify spawn, negative Y behavior, caves, lighting, fluids, biomes, tree leaves, ores, spawners, loot, scripted cleanup and edits after reload. Visit the edge deliberately. A matching seed number will not continue Beta terrain outside the converted area.
- If it passes, measure 2048 by 2048 import size and load time on iPhone before scaling. Prefer a curated ocean boundary or an explicit finite map over a surprise terrain seam. A reusable fixed template can follow. A future desktop seed-to-world tool could provide more seeds offline. Keep game binaries out of published assets.

## Terrain Beta compatibility lead · 17 December 2026

[MS_Frisk's Terrain Beta file 8060496](https://www.curseforge.com/minecraft-bedrock/addons/terrain-beta/files/8060496) is a concrete reason to revisit the scripted Overworld option. Static inspection only. The archive SHA-256 was 3066D1491DC51F891202B78F1E083F7BF457FF9B217CF158D6AB7F1A1FFE6412. No third-party files are included here.

The BP sets minecraft:overworld to void with requested bounds -512 to 512, then handles spawn, custom seed selection, scripted chunk generation, block fills and generation state. There is a Beta 1.7.3 dungeon module. Its presence does not establish working spawners or loot. The pack requests server 1.18.0 and server-ui 1.3.0. Those are API versions. The listing targets Bedrock 26.10 and warns about slow generation and incomplete trees. This differs from our pre-1.18 native compatibility profile, which already requests 1.13.0. Neither profile is proof of a native Java Beta generator.

**Next compatibility test before developing our own scripted generator.** Use an independently installed copy on a fresh disposable world. Establish standalone seed selection, travel and save/reload on 26.70. Then layer a Golden Age gameplay-only variant with native terrain rules, biome changes, structure overrides, plant cleanup and competing spawn logic isolated. Check both resource packs' ui/server_form.json, ocean biome, fog, sounds and materials. Compare spawn, edits after reload, death, dungeon loot and iPhone frame stalls. Leave the ordinary template intact. The project lists All Rights Reserved. Keep downloads separate unless the author grants redistribution rights.

### Void Overworld regression test, 17 December 2026

Windows BDS 1.26.70.3, two fresh standalone Build 78 copies, seed 1024. Replace the main script in each disposable copy with an identical no-player ticking-area counter. Only the candidate adds the Terrain Beta 8060496 Overworld dimension definition. No Terrain Beta JS or RP loaded. Scan X/Z 0 through 31 and Y 0 through 127 with Dimension.getBlocks. Sample biome at (5,64,5).

| World | Nether netherrack | Nether bedrock | Nether lava | Nether biome | Overworld biome |
| --- | --- | --- | --- | --- | --- |
| Control | 114697 | 6550 | 85 | hell | forest |
| Void override | 0 | 0 | 0 | hell | ocean |

The void setting alone reproduced missing Nether terrain in this window. It did not change the sampled Nether biome. The counter selected specific materials, so it cannot establish every block was air. The terrain script targets the Overworld. Treat this as a release blocker. Preserve native dimensions for now and test an isolated custom dimension or offline terrain import.

No rendering or natural spawning was measured. Alpha fog anchors track players in all three dimensions and use a skybox. Compare the fog-disabled subpack on a client. Ocean biome at one point does not establish failed spawning. Compare matched lit grass and dark stone platforms with a player, native spawn rules and then Golden Age rules. Check mob caps and difficulty before considering scripted populations.
