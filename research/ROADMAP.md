# Golden Age for Bedrock — delivery roadmap

Target the retail iPhone first. One developer owns the release and judges fidelity. Agents can prepare small diffs, fixtures and test reports. Preserve evidence for every version-dependent choice. [Research](RESEARCH.md) explains the recommendation and [experiments](EXPERIMENTS.md) specify the tests.

## Phase 0 — Evidence collected

Completed in Cloud on 15 December 2026. Compared Relica main and 5.16, inspected the pre-removal branch history, compiled and packaged a temporary build, and exercised native generation with the official 1.26.70.3 server. Identified a viable older native path and its content restrictions. Built two read-only diagnostic templates. No product fork or release yet.

**Decision pending:** a saved-world field worked on the server. Confirm that a template creates the equivalent world on iPhone. Do this before investing in the gameplay port.

## Phase 1 — First phone proof, 1–2 days

Run E1 on both templates. Record screenshots of the seed and height report, exact client build, two untouched random worlds, a repeated explicit seed, save/reopen and distant terrain. Repeat E2 if the manifest and server disagree. Compare shore, forest and hill silhouettes against Beta reference views before selecting a base.

| Outcome | Next action |
|---|---|
| 1.17 gives repeatable old terrain, accepts free seeds and starts stable script | Select legacy template. No BP biome JSON. |
| Script starts but terrain stays modern | Test a matching saved base in the blank fixture, then 1.16 and 1.13 controls. Check initialization and pack links. |
| Legacy loses seed control, drifts on reload, or fails the appearance test | Select current native add-on and run the modern E3/E6 controls. |
| Both fail import | Isolate template listing from script startup. Test bare template, pack on a fresh normal world and a current exported fixture. Keep regular mcaddon available as fallback. |

**Stop condition.** After two days without a repeatable legacy result, take the current path. Do not turn a phone packaging problem into a terrain-engine project.

## Phase 2 — Reproducible builds and rights, 2–4 days

* Start an authorized GitHub fork or derivative repository pinned to Relica tag 5.16. Retain history and AGPL notices. Record source URL, commit, checksum, license, author and use for each imported asset group. Exclude unclear material.
* On an Ubuntu Actions runner pin Node 24 and dependencies. Build a clean staged pack with tsc. Compare paths and manifests to the tested layout. Use a simple data-only template source and new stable pack IDs.
* Run typecheck, lint, unit and integration tests, generator drift checks, ZIP checks and optional network-enabled BDS replay against fresh disposable worlds. Fail on script startup errors even when the server exits normally. Keep the grid test separate from shipped packs.
* Provide one downloadable candidate per commit with build ID, source archive and device checklist. Retain an earlier known-good candidate and its matching pack versions.

**Exit.** A clean Cloud checkout builds the same logical file set as CI. An iPhone can download, extract the outer ZIP and import the candidate. No desktop Minecraft install, ignored map, secret webhook or upstream write access is needed.

## Phase 3 — Stable survival slice, 4–8 days

Run E5. Wire only stable events. Restore gameplay one system at a time, starting with food, healing, essential crafting, drops and spawn restrictions. Verify a tree-to-stone-to-iron session, damage, death, beds, chest contents and save/reload. Keep stock touch UI until it works. Check creative placement and survival above Y127, and below zero on current. Exclude beta-only chest and door interception, cosmetic extras and unsupported content. Audit slime and other post-base components. Disable destructive height checks and all Overworld rewrites.

**Exit.** A clean retail world is playable without experiment prompts, script failures or progression blockers. A mobile player can build a shelter, mine iron, cook, store items and reopen the same save. Save a clean baseline artifact before terrain styling.

## Phase 4 — Terrain identity, 3–6 days

Run E4 and E6 as controlled comparisons. First change only grass, foliage, sky, fog and eligible sound/texture assets. Then test individual native tree, plant and ore rules against identical fresh seeds. Retain only changes that measurably improve the paired routes. Check hills, beaches, underwater transitions, snow, caves and deep resources. Add terrain details only after showing the underlying native shape is acceptable.

For the modern fallback allow 4–9 extra days if switching late. Begin with three high-frequency biomes. Add surface builders, cave material shifts, replacement targets and spawn-tag checks. Cover Ice Caves. Avoid promising global structures or cave suppression. Preserve depth-appropriate mining.

**Exit.** The candidate differs measurably from standalone Betafied on new terrain, basic resources remain available and distant chunks share the spawn area's style. A finite scenic region does not pass.

## Phase 5 — Qualify and release, 3–6 days

Run E8 and E10. Test at least five seeds, fast travel in both coordinate directions, a forced quit on a disposable copy, upgrades on a backup, and 20-minute sessions with mobile touch controls. Separate game update regressions from pack changes. If a second device is available, test simultaneous travel, rejoin, inventory and death. Mark multiplayer unverified until it passes. Keep Nether experimental in scope until safe portal return is demonstrated.

Release only after the device gate, rights ledger and corresponding-source check pass. Attach the selected installer directly, source, notices, checksums, known differences, supported client version, backup advice and recovery instructions. Keep release authorization separate from a CI build. Re-run E1, E5 and a saved-world smoke test for each Bedrock update.

**MVP estimate.** 13–26 engineering days including the phone decision. Time awaiting a tester or asset permissions is additional. A scripted terrain engine is outside this estimate.

## Phase 6 — Decide whether historical terrain warrants an engine

If the native MVP passes, improve it from real play evidence. If vertical silhouettes, caves or structures remain the decisive gap, spend 5–10 days on E7/E9 before any broad rewrite.

1. Measure placement first using synthetic terrain and a safe staging platform. Bound memory, calls, pending areas and latency. Test load demand during boats and separated multiplayer. Stop if ordinary iPhone performance fails.
2. If viable, implement an offline pure numerical proof with signed seed fixtures, coarse density interpolation, surfaces and a single cross-border tree. Compare hashes across generation orders and verify negative chunk boundaries. Keep Java dependencies out of the runtime.
3. Introduce durable completion records, guarded recovery and player exclusion for unfinished chunks. Test edits, fluids, interrupted writes and dimension travel. Stop if recovery can overwrite a player's work.
4. Prefer the real void Overworld when it meets safety and atmosphere goals. Use a custom dimension only if a safe Overworld lobby offsets biome, weather, spawn and portal costs. Keep converted worlds for calibration.

A playable custom engine could add 8–16 weeks or more. It needs a new go/no-go decision after benchmarking.

## Phase 7 — Multiple eras and original branches

Start with a second visual and gameplay preset such as Alpha. Share stable events, pack staging and test infrastructure. Generate separate artifacts from explicit data differences. Save the selected era and generator revision immutably. Keep a supported upgrade path for the first era.

When two proven numerical generators exist, define the smallest common seed/chunk input and palette output contract. Add a dated Infdev variant with its own fixtures, then experiment with optional progression, seasons or original alternative histories. Track provenance by era. Treat Infdev+, BTA and ReIndev as design references unless explicit rights are secured. Never silently swap an existing world's generator when an era is added.

**Long-term success** means a player can choose a world, survive, revisit builds after updates and keep exploring with consistent rules. A long generator menu is secondary.
