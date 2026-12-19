# Beta 1.7.3 hanging glowstone research

This does not change any pack or preview. The oracle downloads and verifies the
original Mojang client into temporary storage. It runs actual world generation
and population, records glowstone statistics against a separate unpopulated
source, and publishes no game code, assets, or world dumps.

## Reference findings

Across two signed 25-chunk samples (each with a two-chunk guard ring), native
population repeated exactly for the same request order. Reversing only the
chunk requests deliberately changed results:

| Seed | Fixed X-major | Reverse X-major |
| --- | ---: | ---: |
| 1024 | 219 blocks; height 32–100 | 145 blocks; height 32–75 |
| gargamel (-1623774494) | 101 blocks; height 9–117 | 113 blocks; height 35–110 |

All observed glowstone replaced pre-decoration air. Both samples placed
glowstone at chunk edges and had many contacts with netherrack immediately
above. This is an actual original-client population measurement, not a
block-for-block TypeScript comparison. The provider shares a random stream with
chunk generation, so discovery order matters.

## Research API

`planNetherGlowstone(seed, terrain, origins)` returns an ordered sparse list
of anchor/edge growth positions. The block is legacy ID 89. The planner neither
mutates its inputs nor touches live Bedrock. Anchors each start under existing
netherrack, and every later growth placement must touch exactly one previous
glowstone block by a face. No original non-air cell or bedrock cap is replaced.
The two height distributions use one hanging-cluster function.

Replay uses signed X-major, then Z-major origin order, with independent seeded
RNG for each source chunk. Keep the origin set fixed for a saved batch; changing
the set changes how neighboring clusters compete for the same cells. Each
source requires its own raw chunk and its east, south, and southeast
neighbors. The halo covers the largest growth offset plus neighbor checks.
A production scheduler needs an explicit ownership/persistence strategy before
using overlapping batches. Never use the candidate to replace player edits
in existing chunks.

Fire, lava springs, mushrooms, lighting/render behavior, scheduling and
packaging are not part of this research.
