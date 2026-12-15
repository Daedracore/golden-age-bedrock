# Golden Age experiments

Run E1 first. E2–E5 explain why the 1.17 profile is promising and what to cut. Later tests are conditional. Use disposable worlds, default retail settings and no other packs. Never install diagnostic rules on an existing save. All performance thresholds below are proposed acceptance criteria.

## E1 — Can retail iPhone reproduce the server result?

**Hypothesis.** A database-free template with an older manifest base selects legacy generation while retaining a modern script and editable seed.

**Provided artifacts.** [Current control](probes/Probe-Current.mctemplate) uses [1,26,70]. [Legacy candidate](probes/Probe-Legacy.mctemplate) uses [1,17,0]. Both target Minecraft 26.70 or newer and stable server 2.12.0. They contain the same blank metadata, separate IDs, English text and a read-only [script](probes/main.js). No Betafied assets, generated chunks, telemetry, terrain writes, cheats or experimental APIs. A message appears about three seconds after entering. Rejoin to repeat. These are diagnostic templates, not the game. They passed archive checks. Mobile import remains unverified.

**Phone protocol.**

1. Record iPhone model, iOS, Minecraft version and storage headroom. Use retail, not Preview. If downloading the bundle, extract its outer ZIP in Files. Keep each .mctemplate intact. Open or share the Current file with Minecraft, wait for import, then find Golden Age Probe Current under new-world templates. Repeat for Legacy.
2. Create a fresh world from each with seed 24680, leaving experiments off. Capture the creation settings and chat. The expected exclusive ranges are displayed as inclusive values, Current −64 to 319 and Legacy 0 to 255. Spawn coordinates can differ. The chat biome is sampled at spawn, **not necessarily at 8,8**.
3. Create a second Legacy with 24680. Compare the same coordinates on both in daylight. Then create two Legacy worlds leaving the seed untouched. Record reported seeds. Finally try −91721. The blank fixture originally held 24680, so seeing 24680 on every run is a failure.
4. Save, fully close Minecraft, reopen and check the message, terrain and any placed marker. Capture content log errors if accessible. Import failure, missing template listing, locked seed, wrong range and missing script message are five separate outcomes.

**Pass.** Both templates appear, scripts report correct seeds, the two random worlds differ, explicit seed repeats and the legacy range persists. If both show modern height, test the persisted metadata variant in E2. If neither imports, validate a neutral template with a fresh exported world and check pack references, minimum, text and icon before diagnosing generation. If generation works but gameplay fails, proceed to E5. If legacy remains unreliable, choose current native.

**Build.** Run python3 probes/build.py in Cloud. The source level.dat came from a no-player 1.26.70.3 dedicated server control. It has no injected baseGameVersion. The builder omits db, uses format 2, allow_random_seed true, lock_template_options false and separate UUIDs. Rebuilds intentionally preserve IDs. Increment versions or issue separate test IDs before importing revised files. Never remove the user's world folders to clear import caches.

## Server reproduction and baseline

[Selected output](probes/server/observations.txt) retains trial names, game version, probe messages and errors. For isolated cloud runs obtain the official [Linux server](https://www.minecraft.net/en-us/download/server/bedrock) under its terms. Use 1.26.70.3 for comparison. Keep authentication enabled, an empty allowlist, LAN discovery disabled and content logging enabled. Do not expose a public server. In a fresh throwaway BDS directory copy probes/server/behavior_packs/probe into behavior_packs/probe. From the research root run the following with the path adjusted to that directory.

~~~sh
python3 probes/server/fixture.py /tmp/bds/worlds/first 24680
python3 probes/server/fixture.py /tmp/bds/worlds/second -91721
python3 probes/server/fixture.py /tmp/bds/worlds/repeat 24680
python3 probes/server/fixture.py /tmp/bds/worlds/current 24680 --base current
~~~

Set level-name in server.properties to one fixture at a time. Start bedrock_server, wait for GRID, then issue stop. Use a new folder per run. fixture.py accepts only a new destination. It inserts a little-endian NBT string baseGameVersion into a known blank level.dat and changes its signed 64-bit seed. This simulates saved metadata. It cannot exercise client template creation. The supplied pack reproduces **the final grid test only**. Earlier tests used the variants described below. Keep this marker pack out of retail builds.

For E2–E4 single-column controls replace the grid reader with the following minimal probe, with no features or rules except the one under test. Add scripts under the same stable manifest. The original runs logged the manager limit as well.

~~~js
import {world,system} from "@minecraft/server";
world.afterEvents.worldLoad.subscribe(()=>system.run(async()=>{
  const d=world.getDimension("overworld"), m=world.tickingAreaManager;
  const p={x:8,y:64,z:8};
  try {
    console.warn(world.seed,JSON.stringify(d.heightRange),m.maxChunkCount);
    await m.createTickingArea("ga_probe",{dimension:d,from:p,to:p});
    console.warn(d.getBiome(p).id,[0,16,48,64,80,110].map(y=>d.getBlock({...p,y}).typeId).join(","));
  } finally {
    if(m.hasTickingArea("ga_probe")) m.removeTickingArea("ga_probe");
  }
}));
~~~

For each subsequent device test, stage the stated variant in a duplicate E1 build with distinct header and module UUIDs, corrected world_behavior_packs.json and RP links if needed. ZIP at the manifest root. Send results to chat or on-screen text, as server console output is not an iPhone test interface. Open via Files like E1. Record build, experiment flags, seed, coordinates, expected versus actual, cold start, repeat, failure and screenshots. No other variants are included as ready-made iPhone installers.

## E2 — What does base version change?

**Hypothesis and method.** Versioned native terrain can coexist with a modern BP. Compare a no-pack control, a script-only pack and script plus marker for current, 1.17.0, 1.16.0 and 1.13.0. Hold the BP minimum at 1.26.70. Use world.seed, heightRange, getBiome and getBlock on new db-free worlds. For the no-pack arm inspect by client coordinates or a copy after generation.

**Observed.** Script-only BDS tests at 24680 produced the following. No player joined.

| Base | Height | Biome | Y 0, 16, 48, 64, 80, 110 |
|---|---|---|---|
| Current | −64…319 | plains | deepslate, stone, diorite, stone, air, air |
| 1.17, 1.16, 1.13 each | 0…255 | forest | bedrock, stone, stone, dirt, air, air |

**iOS and decision.** E1 first. Package additional bases by changing only template base and IDs. If the manifest is ignored, separately test a fixture with matching baseGameVersion in level.dat, alongside manifest-only and current controls. Inspect newly generated land 2,000 blocks away and after reopening. Pass requires stable older ranges and repeatable landscape at a distance, not just a different sky. Prefer the newest successful base. Reject metadata tricks if random seeds lock, new land switches generator or a retail update breaks the save.

## E3 — Can a legacy forest actually change height?

**Hypothesis and method.** Use Mojang's forest JSON as a temporary same-ID BP control. Add a visible emerald top, then compare default overworld_height with noise_params [1.5,0.1] and [−0.8,0.1]. Compare Y profiles without trees or markers at matched positions. Requires biome registration, surface_builder and height samples. Use a modern arm to check the surface sentinel independently.

**Observed.** On base 1.17 the registry emitted “Custom Biomes can only be added for world versions 1.21.110 and up!” The format 1.26.50 trials and a relabeled 1.13.0 variant left the sampled grass unchanged. This is a gate before shaping. A relabeled file is not a historically correct schema.

**iOS and decision.** Package one forest file per variant. Find a forest with the E1 script adjusted to report coordinates on demand. Pass only if the surface sentinel works and terrain heights shift consistently beyond foliage variance. Unchanged height with changed surface means palette only. Registry errors mean omit BP biomes entirely for A. No further legacy shaping experiments unless a documented alternate path emerges.

## E4 — Seed-dependent native rules and 3D detail

**Hypothesis and method.** A final_pass rule filtered on overworld places a single gold block in air at local 8,8. Start at constant Y105. Compare Y computed from the level-seed fraction, then the supplied scatter-free q.noise formula. Requires single_block_feature, feature_rules, MoLang and height reads. Test 4×4 chunks, Z outer, X inner, each coordinate −24, −8, 8, 24. Neighbor control reads topmost block two blocks east, including foliage.

**Observed.** Constant marker succeeded on current and 1.17. In a 1.26.10 rule, 100 + math.floor(q.get_level_seed_based_fraction * 10) failed query resolution. The supplied 180 + math.floor(q.noise(v.worldx/32,v.worldz/32)*30) worked. For 24680, −91721 and fresh 24680 the 16 marker coordinates yielded identical Y values.

~~~text
markers     194 179 180 190 173 165 167 175 170 190 181 180 188 184 175 205
24680 east   76  68  64  64  71  67  65  73  69  68  67  69  68  68  69  67
-91721 east  63  68  69  69  66  62  62  55  69  60  63  57  63  70  71  71
~~~

**iOS and decision.** Package the server feature folders in an E1 variant with a one-shot grid reader reporting to chat after join. Check a third seed and a distant grid. To pass as seed-aware, same-seed fields must reproduce and different seeds must systematically differ outside biome masks. Current results fail that bar. Next try a rule using seeded random distributions, testing order independence. Keep q.noise for small local patterns.

**3D follow-up.** Scatter a 4×4×8 lattice inside one bounded cliff patch. Evaluate a weighted sum of three planar noise samples and vertical falloff for each candidate. Check scope of world coordinates and iteration variables first. Place stone in air only, then separately test carving stone to air in a sealed, dry volume. Test a native cave_carver_feature only in pregeneration_pass. Use a cutaway in a disposable Creative copy. Success requires two solid spans separated by air in multiple columns, seamless adjacent chunks, repeatability and no phone stalls. Reject full-volume expansion if masks fail, features alias or generation stalls. Neither adding a tunnel nor a floating rock proves replacement of modern density.

## E5 — Can the gameplay subset ship on stable APIs?

**Hypothesis and method.** Stage the 5.16 BP/RP beside the probe. Test stock manifests with Beta APIs off and on, a stable-only version swap, then separately compile a minimal stable entry. Add food, drops, mobs, placement and UI in that order. Check declared IDs against selected base. Require current stable server and UI, real event subscriptions and valid content.

**Observed.** Both bases rejected the stock beta request with experiments off. Experiment-enabled fixtures rejected those stale versions. Stable version substitution failed in playerPlaceBlock registration. Updated beta 2.13/2.5 avoided that startup error on legacy but retained six biome errors and unknown slime effect oozing. A clean compile against stable declarations requires actual source changes.

**iOS and decision.** Package stable probe plus one mechanic per build using default mobile UI. Perform crafting, healing, death, pickup, slab/door placement, chest open/merge and save/reload. Pass requires zero pack-attributed startup errors, working touch controls and no deleted items. Drop failing optional features. If stable basics cannot load on legacy but work on current, choose B. Keep experiments out of the release baseline.

## E6 — Can native rules suppress enough modern content?

**Hypothesis and method.** A small subset of 49d5600 can tame clutter without rewriting blocks. Establish matched controls of bare Bedrock, 5.16 data only and one override at a time. An independent additive sentinel must work before interpreting silence. Test acacia or bamboo replacement, a tag-disabled diamond rule and a stone-only vein independently. Count target blocks, neighboring trees and ores in matched 64-chunk regions across five seeds and suitable biomes. Record structures separately.

**iOS and decision.** Distribute labeled templates with diagnostic counts collected incrementally using getBlocks on loaded bands, plus identical screenshot coordinates. Require at least 20 target control occurrences and ≥80% reduction for a claimed suppression, with no disappearance of basic wood, food or iron. Zero control occurrences are inconclusive. Reject ignored IDs, duplicate veins, missing spawn tags or a need for destructive sweeps. On modern only, compare same-ID and replace_biomes forest treatments and a protected noise_gradient subsurface sample. Require server biome and block reads, not tint alone.

## E7 — Void, constrained height and placement throughput

**Hypothesis and method.** Compare no dimension file, bounds only, void plus bounds and void plus the E4 constant rule. In BP/dimensions/overworld.json use minecraft:dimension with description.identifier minecraft:overworld. Old format 1.18.0 uses minecraft:dimension_bounds with min and max. Format 1.26.50 uses minecraft:dimension_height with min_y 0 and height_range 128. Add minecraft:generation with generator_type void only in the void arm.

**Observed.** BDS honored both tested void forms, returning ocean and all air at sampled Y. Height-only 0…128 controls stayed at ordinary current range. The constant marker was absent in reduced void. Retest ocean-specific and broader filters with a positive normal-world control before ruling out every native pass.

**iOS and decision.** Use a disposable Creative template with protected spawn staging and an escape option. First place a platform via a bounded area, verify it and only then move the player. Compare fills, prebuilt structures plus corrections and sparse writes for identical 16×16×128 synthetic chunks. Measure completed chunks/s, p95 waits, gaps and thermal drift for 20 minutes. Require 30% headroom over measured travel demand, no exposed void, no watchdog event and no pending writes after unload. Failure ends D for mobile. No playable void artifact is included.

## E8 — Save ownership and multiplayer

**Hypothesis and method.** Native generation leaves edits intact. In a separate scripted pilot require a per-world immutable generator revision, bounded regional bitsets in dynamic properties and recoverable pending work. Detect loaded chunks and limit concurrent jobs. Stage generation before player entry. Never infer ownership from air or loaded state. Test adjacent tree origins in reversed order.

**iOS and decision.** Build a log house, dig a tunnel, place a chest with counted items and a below-sea-level sign, then cross negative chunk boundaries, quit, reopen and travel back. Repeat after pack update and with a second player moving in the opposite direction. On a disposable scripted copy interrupt mid-write. Verify safe recovery or quarantine, never replay a completed chunk. Any altered build, duplicate loot, accessible unfinished area or missing chest fails. Do not promise multiplayer without a second-device result.

## E9 — Custom dimension and conversion controls

**Hypothesis and method.** A void custom dimension may isolate failed terrain work. An offline converted region can calibrate fidelity. Test these independently. Declare a namespaced 128-high void dimension with a single plains default. Load a platform before teleport and store a return point. Separately generate a small legally obtained reference region and convert a copy with pinned Chunker CLI. Compare matched coordinates before and after conversion.

**iOS and decision.** Install the dimension as a test mcaddon in a fresh world. Check two-player join, reconnect, death, bed respawn, rain, sky, mobs, Nether round-trip and missing destination recovery. Any stranded player fails. Import the converted reference as mcworld and inspect inventory, water, light, trees and biome transitions inside and past its edge. Keep F only as a reference unless a second generator independently reproduces the boundary.

## E10 — Product gate

**Hypothesis and method.** Native legacy plus curated content feels materially closer to Beta than current terrain with the same art. Capture matched FOV and weather for beaches, hills, woods, snow and caves on at least five seeds. Include a reference Beta region and unmodified Betafied as controls. Score silhouettes, vegetation, palette, caves and survival separately before revealing labels. Compare default Bedrock on the same device and settings.

**iOS and decision.** Install clean release candidates via Files, measure time to control and 20 minutes of walking, boating, mining, crafting and reloading. Use screen recording or tick telemetry consistently. Require no crashes or lost edits, no visible generation gaps, median entry time within 25% of vanilla, no repeatable multi-second travel stalls, and preference for the candidate on at least four of five paired seed routes. Record disagreement and device model. A one-player review is a product decision, not population evidence. If gameplay passes but terrain loses, revisit A/B before funding D.
