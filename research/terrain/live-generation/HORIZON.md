# Goldenrock Gargamel Horizon 0.3.0

Disposable world for testing the horizon and first arrival. This contains no
Java save, mirrored chunks, or baked structure tiles. Bedrock Dedicated
Server writes the independent live Beta generator output into a normal world
save. The same per-world seed then generates new terrain beyond it.
The main Goldenrock release and original pilots are separate.

## Design

Generate the starting area before distribution. This trial uses a ten-chunk
radius: 21×21 chunks or 336 blocks across. This pays initial generation cost
off-device and does not extend the client's render limit. Remove all temporary
ticking areas when complete. Saved terrain and ticking areas are different.

Only the prepared starter world enables automatic arrival. On first join,
check the landing is loaded and safe, then teleport from the Overworld to the
Beta dimension. This is not a native spawn replacement. An intentional exit
is respected; death/bed behavior is not changed.

The script prefers close and ahead-of-travel chunks near the live edge. Fog
tightens with the completed chunk ring and only extends after a settling
period. Far, middle, close and frontier settings end at 124, 76, 44 and 15
blocks. This hides gaps when possible but is not guaranteed to maintain
maximum view distance. Actual fog rendering and mobile throughput need client
tests. Trees, ores and dungeons remain out of scope.

## Reproduce

Build the behavior and resource packs in new directories:

    node build-live.mjs /some/new/behavior_pack
    node build-horizon-resources.mjs /some/new/resource_pack

Activate both in a fresh Bedrock Dedicated Server 1.26.70.3 world with cheats
on. Run on the console:

    scriptevent grlive:prefill gargamel 10

Wait for PREFILL READY, verify tickingarea list all-dimensions reports no
active areas, and stop the server cleanly. The prefill tool accepts a radius
of 2–16 and activates at most one 7×7 tile at a time. Use a new disposable
If a headless tile stalls, restart BDS and repeat the command. Completed tiles
are skipped. An optional third argument limits new tiles per invocation.

world for each seed. Package the stopped world:

    python3 package-horizon.py /path/to/world /path/to/behavior_pack /path/to/resource_pack Goldenrock-Gargamel-Horizon-0.3.0.mcworld

In the imported world the fallback if automatic arrival fails is
/scriptevent grlive:enter gargamel; /scriptevent grlive:exit returns to the
native Overworld. On iPhone, compare the skyline from spawn and heading
outward with a render distance around 8–10 chunks if available.

## Headless verification

A restored copy of the packaged world loaded its embedded behavior pack with
no external pack installed. The saved generator reported all 441 chunks
complete, writing zero on recheck. The east-edge probe generated the three
missing neighboring chunks across the saved boundary and checked 1,419
stable blocks in the previously completed edge chunk without mismatches.
Native Nether checks passed and no ticking areas were left active. First
join, fog appearance and frame time remain to be tested on a retail client.

### 0.3.1 cold-arrival fix

The .3.0 arrival path could skip chunk generation (correct for saved terrain)
and immediately sample the destination before the cold chunk finished loading.
Both the first-join and manual-entry routes now follow the same preparation
function: wait until the saved floor is readable on consecutive ticks, then
test the landing blocks. No writes are needed for the prepared terrain. On a
fresh restore of the fixed archive, console test
scriptevent grlive:arrivalprobe found the known ledge (8.5, 77, 14.5) after
four ticks; the floor had been unavailable at the old immediate read point.
Zero chunks were rewritten, and the temporary ticking area was removed.
This was a headless destination test, not a retail client teleport test.
