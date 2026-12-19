# Beta 1.7.3 canopy and coal audit

This compares Java Beta 1.7.3 with Goldenrock main commit `25a0c7842e53f908380fd9c917b8a7c5876f651d`. Both generate the same five seed windows centred on chunk (0, 0). We sample the 23×23 interior of each 25×25 capture (2,645 chunks total). This is a block-generator comparison, not a retail visibility or performance test.

| Measure | Java Beta 1.7.3 | Goldenrock |
| --- | ---: | ---: |
| Dry columns with leaves | 23.62% | 23.78% |
| Open dry columns, more than six blocks from leaves | 43.43% | 36.73% |
| Dry columns classified as plains by the shared audit mask | 10.28% | 10.28% |
| Open dry columns within the plains mask | 84.40% | 79.63% |
| Coal ore blocks | 488,173 | 488,880 |
| Coal bordering a shared pre-population cave carve | 12,882 | 13,262 |
| Diamond ore blocks | 10,936 | 10,732 |
| Diamond ore on exactly Y12 | 798 | 719 |
| Share of diamond ore at Y11–12 | 13.23% | 13.05% |
| Share of diamond ore at Y5–15 | 72.07% | 72.76% |
| Median diamond ore Y | 10 | 11 |

Open ground was lower in all five paired windows. Gargamel's largest four-connected open patch within the sampled window was 44,976 columns in Java versus 20,282 in Goldenrock. A patch can extend beyond the sample; these are within-window areas. Overall canopy was close, and direct canopy coverage inside the plains mask was *lower* in Goldenrock (1.37% vs 2.78%). This supports investigating the spacing of trees and the boundaries of clearings, not changing the amount of plains or uniformly thinning every forest. Coal volume differs by 0.15% and the cave count by 2.95%; this does not warrant lowering ore generation. Diamond is 1.87% lower overall and 9.90% lower at the exact Y12 layer, but the broader Y11–12 band is nearly identical as a share of the total. One-block layer counts vary by seed; keep classic branch-mining depth and the current ore settings.

The shared dry mask uses the Goldenrock pre-population surface (excluding water, lava and ice). The plains mask uses the Beta climate classifier at those same coordinates for both captures; the identical ratio is by design, not a new independent biome parity claim. Canopy means any leaf in a column. The six-block buffer is measured in four-neighbour horizontal steps and uses the capture halo to reduce edge effects. It is not a measure of vistas, shaders, or Bedrock render distance.

## Reproduce

Use the [pinned Java reference harness](https://github.com/Daedracore/golden-age-bedrock/blob/239ea794b9b9e9e4caf26080a67d191ede5e802f/research/terrain/live-generation/ore-audit/OreReference.java) and the official b1.7.3 client, as described in the [ore audit](../integrated-ore-audit/README.md). Use a clean writable working directory for Java captures; do not commit the client or captures. Two chunks of additional Java generation halo are provided by that harness. From the repository root, run:

```sh
# Replace /tmp/beta-audit with the directory containing the compiled reference and client.
tmp=/tmp/beta-audit
for seed in gargamel 1024 -774131146 918247736932172523 -351748306235158001; do
  java -Xmx512m -cp "$tmp:$tmp/beta.jar" OreReference "$seed" 0 0 12 "$tmp/$seed.bin"
done
node --import ./tests/mocks/register.mjs research/integrated-canopy-audit/measure.mjs \
  "$tmp/gargamel.bin" "$tmp/1024.bin" "$tmp/-774131146.bin" \
  "$tmp/918247736932172523.bin" "$tmp/-351748306235158001.bin" > "$tmp/comparison.jsonl"
```

Do not tune to just these five windows. A population change should improve open ground on held-out seeds while preserving total canopy, tree types, coal, and deterministic chunk order.
