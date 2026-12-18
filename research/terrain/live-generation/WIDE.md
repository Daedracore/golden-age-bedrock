# Gargamel Wide 0.4.0

Render and simulation are distinct. Default Bedrock simulation distance is
four chunks, adjustable up to 12 on supported devices. The client render
slider (device-dependent, globally 4–96) decides how much saved terrain is
drawn. An add-on cannot make terrain appear past the actual render limit.
We use a broad saved region and do not keep it active as a ticking area.

The starter now contains 49×49 seed-generated chunks (2,401, 784 blocks
across). This is the same Beta generator as the live frontier. The bake makes
temporary native .mcstructure chunks with Node, writes those to a fresh
Bedrock world in short-lived 7×7 ticking areas, then removes temporary
structures prior to export. The player's pack contains no baked tiles, game
binaries or Java save. It holds the generator that continues past the edges.

The prior fog switched distances according to completed chunks, down to a
15-block cutoff. The new profile is stable: 25% of the player's render
distance to 95%, and does not change with chunk readiness or sprinting.
Bedrock's stock resource-pack API sets thresholds and color, not Java's
distance geometry. This is a soft approximation, not a byte-identical
renderer. The longer starter area does the actual work of providing scenery.

## Placement and generation measurements

Bedrock Dedicated Server 1.26.70.3, 9 generated chunks for each seed/mode.
Measured script wall time excludes waits between scheduled slices. These are
headless single runs, not FPS or an iPhone throughput result.

| Seed | Writer | Placement calls | Script ms | Chunk calculation ms |
| --- | --- | ---: | ---: | ---: |
| gargamel | coalesced fills | 7,250 | 1,746 | 1,324 |
| gargamel | fills + sparse lists | 1,612 | 1,781 | 1,363 |
| 1024 | coalesced fills | 7,895 | 1,879 | 1,515 |
| 1024 | fills + sparse lists | 1,720 | 1,892 | 1,506 |

Fewer API calls alone did not make this workload faster. Keep coalesced fills.
Sharing interpolation in coarse cells and using exact limbs for RNG reduced
calculation in two later runs (1,122 and 1,245 ms), but elapsed ticks did not
consistently improve. Successive generation sections now yield between coarse
groups of work so the server's per-tick budget applies during calculation,
not only placement. Pure output matched the baseline arrays for density,
surface and caves on 100 chunks over four seeds. The faster RNG matched
1.4 million mixed calls of the earlier implementation, including bounds
with frequent rejection.

A radius-16 square exposes 33 new chunks per full chunk of straight-line
movement. At 5.6 blocks/s that is about 11.6 new chunks per second. The
original headless frontier was roughly 2–3 chunks/s. Saved terrain provides
the long horizon inside the prepared area. To keep that view beyond it, a
later experiment must offer faster generation/painting or an ahead-of-player
scheduler that prioritizes approaching visible gaps instead of claiming to
fill the whole square at sprint speed.

## Reproduce the world

    node build-live.mjs /path/to/behavior_pack
    node build-horizon-resources.mjs /path/to/resource_pack
    node prepare-native-bake.mjs /path/to/behavior_pack gargamel 24

Activate both in a fresh BDS world (cheats on), then run console
scriptevent grlive:prefill gargamel 24 7 native. A checkpoint is not the end;
restart cleanly and repeat until PREFILL READY confirms 2,401 complete chunks.
If a remote ticking area stalls, restart, keeping completed chunks.
Remove the temporary structures/grbake directory from the pack and export
the stopped world with package-horizon.py. To run the write-method benchmark
instead, replace the main.js entry in a disposable pack with performance-probe.js,
copy placement-plans.mjs to scripts/placement-plans.js, and run
scriptevent grperf:run volumes -1623774494 or scriptevent grperf:run hybrid -1623774494
on fresh worlds. These probes are for test worlds, not the player build.
