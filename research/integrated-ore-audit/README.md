# Java Beta 1.7.3 ore audit

The executable audit harness lives on the [terrain research branch](https://github.com/Daedracore/golden-age-bedrock/tree/239ea794b9b9e9e4caf26080a67d191ede5e802f/research/terrain/live-generation/ore-audit).
Compare original Java Beta population against the Goldenrock generator,
not exact vein coordinates. Java reference is the official b1.7.3 client
with SHA-1 43db9b498cb67058d2e12d394e6507722e71bb45. No client binaries or
generated captures are distributed.

    javac -cp /path/to/beta.jar OreReference.java
    java -Xmx512m -cp ".:/path/to/beta.jar" OreReference gargamel 0 0 12 gargamel.bin
    java -Xmx512m -cp ".:/path/to/beta.jar" OreReference 1024 0 0 12 1024.bin
    java -Xmx512m -cp ".:/path/to/beta.jar" OreReference -774131146 0 0 12 third.bin
    node measure.mjs gargamel.bin 1024.bin third.bin > revised.jsonl
    node check.mjs revised.jsonl

Each capture warms Java population with a two-chunk halo. The measurement
uses each capture's 23×23 interior and protects the comparisons with an
extra one-chunk margin, for a total of 1,587 sampled chunks. The original
generator was too coal-heavy and placed the deeper ores too low because
the vein center offset used -2 where Beta used +2. Restore the original
offset and the preceding stone-only dirt and gravel deposits, without
forcing identical per-seed coordinates.

| Ore | Java total | 0.5.0 total | 0.5.1 total | Java cave-exposed | 0.5.1 cave-exposed | Java / 0.5.1 median Y |
| - | -: | -: | -: | -: | -: | -: |
| Coal | 291,795 | 324,991 | 293,064 | 7,527 | 7,795 | 37 / 37 |
| Iron | 150,800 | 159,356 | 150,518 | 4,165 | 4,384 | 33 / 33 |
| Gold | 15,397 | 14,747 | 15,054 | 493 | 435 | 18 / 18 |
| Lapis | 5,846 | 6,133 | 5,903 | 234 | 230 | 18 / 18 |
| Redstone | 52,608 | 43,596 | 51,974 | 1,222 | 1,240 | 11 / 10 |
| Diamond | 6,651 | 5,503 | 6,545 | 150 | 153 | 10 / 11 |

Diamond: 72.0% of Java deposits by block were at Y 5–15 versus 72.4%
for Goldenrock; Y 11–12 held 12.7% versus 13.0%. For both, the 10th and
90th percentiles were Y 4 and Y 17. Thus the classic Y 11–12 mining
advice still applies, not because every diamond is there, but because
the useful depth band is preserved. The upper vein edges extend above
the original attempt height. Median-level and total counts are not
guarantees for individual chunks.

Cave-exposed means the ore touches a cardinal air block created by the
shared pre-population cave carve. Air next to cliffs and cavities created
by later lakes/dungeons is reported separately and did not match as
closely. Connected group sizes use six-neighbor components, not internal
vein attempts. This is a block-level generator audit; the dedicated server
spot check independently verifies native Bedrock blocks in the packaged
world. It does not measure retail performance or patch the older save.

A held-out window at seed 260173, centered on chunk (-77, 122), had each
ore volume within 3.0% of Java and all median depths within one block.
Cave exposure is noisier per seed/window: that sample had 67 versus Java's
90 cave-exposed diamond blocks. The three pooled original samples were much
closer (153 versus 150). Do not attempt to force a fixed ore count in each
cave or seed.
