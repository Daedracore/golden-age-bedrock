# Disposable seeded Nether integration

This branch is a Bedrock Dedicated Server feasibility test, not a retail pack.
It keeps the original-client density, surface and cave checks in
[`../beta-nether-reference`](../beta-nether-reference/README.md). Run only in a
new disposable world with the matching Bedrock build:

```sh
npm ci --ignore-scripts
npm run build:addon
python3 research/beta-nether-integration/run.py
```

`run.py` copies the built packs and injects the test modules into the copies.
It does not patch the shipped runtime or export a test world. The test source
portal sits on a labeled pad in Goldenrock's Beta Overworld. The destination is
initially void, then gets a native ticking area and nine real Nether chunks
from the same save seed. No pad is used in the Nether: the probe searches for
natural dry headroom and builds only the normal obsidian frame.

## Verified result

[Bedrock run 50505354857](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50505354857)
passed both real simulated survival ignitions on seed `1024`, one negative
and one positive. The offsets are block coordinates of the interior origin
and the actual safe frame; they are not player center coordinates.

| Beta source | Signed 8:1 hint | Generated safe frame | Write/verify ticks |
| --- | --- | --- | ---: |
| (-129, 81, 137) | (-17, 81, 17) | (-13, 40, 11) | 180 |
| (257, 81, 249) | (32, 81, 31) | (32, 51, 31) | 216 |

Both arrived beside the frame on natural netherrack, stayed put without
a bounce, and returned to the original Beta frame. The script samples
actual Bedrock bedrock on the Y0/Y127 caps, netherrack, lava, and air in the
generated cavities. Across both trips, 7,443 nonair samples matched;
one exception, counted separately, was legacy unsupported gravel that
fell as soon as the native physics saw it. Rigid blocks are written first,
gravel next and lava last. The raw generator's byte-for-byte Java parity
is a different test; native block physics can change the placed result.

This does not prove client visuals, saved links, multiplayer travel, full
Nether streaming, population/ecology, or water/bed behavior. Those need
their own integrated gates. No production or main changes are included.
