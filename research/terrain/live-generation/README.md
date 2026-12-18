# Goldenrock live terrain: stage oracle and writer benchmark

Decision: independently reproduce the classic generator against a pinned Java
Beta 1.7.3 oracle. Place chunks inside Goldenrock's isolated Bedrock dimension;
do not replace the native Overworld or depend on Terrain Beta. The fixed
survival pilot remains separate. This directory is a test harness, not a build
to install on a phone.

## Java stage oracle

Use the pinned official b1.7.3 client (SHA-1
`43db9b498cb67058d2e12d394e6507722e71bb45`), a JDK and Node:

    javac -cp /path/to/beta.jar BetaStages.java
    java -cp ".:/path/to/beta.jar" BetaStages gargamel gargamel.bin
    java -cp ".:/path/to/beta.jar" BetaStages gargamel gargamel-reverse.bin reverse
    node stages.mjs gargamel.bin gargamel-reverse.bin

Repeat for seed `1024`. Both seeds passed with **zero changes in all three
stages** (819,200 blocks per stage per seed) when visiting the 25 chunks in
reverse order. This is oracle determinism, not TypeScript parity. Population
is not called, so these snapshots isolate terrain from decoration-order effects.

Binary layout: ASCII GRS1, 8-byte signed world seed, 4-byte unsigned record
count; each record has two signed 4-byte chunk coordinates and three 32,768
byte arrays: density, surface, carved. Header/coordinates are big endian.
Each array is X,Z,Y (Y contiguous). The writer expects X,Y,Z (Z contiguous);
transpose once at the boundary if needed. IDs are legacy Java bytes, not
Bedrock palette indexes. No generated snapshots or game binaries are tracked.

## Bedrock writer benchmark

Use a disposable copy of Bedrock Dedicated Server 1.26.70.3. The installer
changes server.properties and must never point to a live server. Supply the
original Goldenrock survival pilot 0.1.0 (the Gargamel pack, SHA-256
`d4b21501238cb452c92e75ebcfa409b300598c7bbd1878af91212e8179edb2d5`).

    node --test volumes.test.mjs
    bash install_bench.sh /path/to/disposable-bds /path/to/pilot.mcpack

Start the server from its installation directory with `LD_LIBRARY_PATH=.`.
On the console run `scriptevent grwriter:run volumes`. Restart in a fresh
disposable world for each mode, replacing the last word with `structures`
or `hybrid`. Do not rerun into an already filled trial site.

Three headless runs on the same host, stable Script API 2.11.0, each using
identical 3×3 Gargamel payloads and ~4 ms cooperative script slices:

| Mode | Chunks | Write ticks | Sum of measured script slices | Largest script slice | Verified dry samples |
| --- | ---: | ---: | ---: | ---: | ---: |
| Direct coalesced fills | 9 | 137 | 538 ms | 6 ms | 3,591/3,591 |
| Build structures in memory then place | 9 | 131 | 827 ms | 42 ms | 3,591/3,591 |
| Fill volumes, set singletons separately | 9 | 139 | 555 ms | 15 ms | 3,591/3,591 |

These are single runs per mode, not client frame times; chunk loading and
post-write checks are timed separately. This is a type-only benchmark;
block states, water settling and mobile rendering are not verified. A
two-trials-in-one-world variant hit a load timeout at a second remote area;
fresh-world runs avoid that confound. Live scheduling should not assume
an unloaded block is air.

Use **direct coalesced fills** as the first writer. They had the shortest
observed worst slice and less cumulative script work than the structure
approach, even though both took similar tick counts. This is not yet broad
enough to claim the writer keeps up with sprinting. Generate ahead, prioritize
adjacent chunks in the direction of travel, and measure throughput on-device.
Commit completion only after the last successful write; never regenerate
a completed chunk. Use a distinct dimension and pack UUID for live testing.

Next gate: independent Java-compatible density and surface functions that
match the two oracle captures block-for-block. Add separate cave and population
checks and a runtime walk/reload probe. Only offer a new iPhone build after it
produces genuinely new terrain beyond the current valley on two seeds and
preserves an edit across restart; no larger fixed map as a substitute.

## Live prototype 0.2.0

Pure TypeScript now generates Java Beta candidate chunks from the seed, with
climate, density, beaches/soil/bedrock and caves. With the pinned Java client
as the reference, four 25-chunk windows matched **every block in each of the
three stages** in both forward and reverse traversal order. That is 4,915,200
block-stage comparisons per traversal direction. The locations/seeds were
`gargamel` and `1024` at (0,0), `123456789123456789` at (-47,87) and
`-9223372036854775808` at (300,-212). TypeScript is comparing numeric Java
block IDs at generation time, not the result of Bedrock physics. Far Lands
and coordinate overflow are not covered by these tests.

    java -cp ".:/path/to/beta.jar" BetaStages 123456789123456789 other.bin forward -47 87
    node compare-core.mjs density gargamel.bin other.bin
    node compare-core.mjs surface gargamel.bin other.bin
    node compare-core.mjs carved gargamel.bin other.bin
    node --test volumes.test.mjs core/chunk-state.test.mjs
    node build-live.mjs /path/to/new/build
    python3 package-live.py /path/to/new/build Goldenrock-Live-Terrain-0.2.0.mcpack

The pack initially builds a 3×3 region around the origin, looks for a dry
landing, then prioritizes loaded chunks around the player. Completion is
saved by 16×16-chunk region. Finished chunks are not repainted after a clean
save/restart. It does not replace native dimensions or use baked structures.
One Beta seed per fresh disposable save. If no dry land exists near the first
landing region, entry fails safely. Population (trees, plants, ores and
dungeons), exact Beta spawn search, native multi-biome behavior, death/portal
flow and long-distance/mobile performance are not implemented or verified.

On an isolated 26.70.3 Dedicated Server console, run
`scriptevent grlive:probe gargamel 0` then
`scriptevent grlive:probe gargamel 4`. These sample stable native blocks and
place an edit marker. Rerun after restart to check that both markers remain
and no chunks are rewritten. Repeat with `1024` in its own new world.
`scriptevent grlive:nether` checks the native Nether. In a fresh test world,
`scriptevent grlive:walkprobe gargamel` drives the runtime writer and
its movement-priority function through successive chunk positions, with
areas held loaded in the server. This does not substitute for a client or
assess rendering/phone performance. Console probes can modify the test save;
never run them against a world you want to keep.
