# Gargamel Forests 0.5.0

This version adds the first survival population pass on top of the already
verified Beta 1.7.3 density, surface and caves. The optional /scriptevent
grlive:biome displays Goldenrock's logical Beta biome rather than Bedrock's
native plains biome. Bedrock allows just one native default biome in this
custom dimension, so grass/foliage tint, weather and per-biome spawning are
not implemented by this feature.

The logical climate lookup reproduced 4,096 of 4,096 temperature/rainfall
bins in the pinned Java Beta 1.7.3 client. Use the same verified jar as
BetaStages.java:

    javac -cp /path/to/beta.jar BetaBiomes.java
    java -cp ".:/path/to/beta.jar" BetaBiomes > biomes.txt
    node compare-biomes.mjs biomes.txt

Forest produces mostly oak with some birch, taiga spruce, and exposed dry
biomes have little or no tree coverage. The ore pass uses Beta 1.7.3 attempt
counts, vein sizes and seed height distributions for coal, iron, gold, lapis,
redstone and diamond. These are independently seeded population streams:
individual tree and ore positions are **not** exact Java parity. Population
uses stable feature origins that can extend across chunk boundaries, projects
each feature only into the destination chunk being built, and neither depends
on exploration order nor writes into a finished neighbor. Oaks, birches and
spruces use normal Bedrock logs and leaves, and deposits use normal ore
blocks. Beta drops/smelting, special tree variants, dungeons and other plants
remain separate work.

Use WIDE.md's bake procedure with the version 0.5.0 behavior and resource
packs and new disposable world. The starter uses the same 49×49 extent,
automatic arrival and steady fog as Wide. Reimport as a fresh world instead
of updating the old world in place: finished chunks are intentionally not
repainted. Run node --test core/population.test.mjs for feature rules,
stone-only ore replacement and order independence. Use
scriptevent grlive:populationprobe on a BDS console to compare native
populated block types around the origin to the generator.
