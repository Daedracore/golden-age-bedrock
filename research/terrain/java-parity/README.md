# Goldenrock Beta 1.7.3 parity pilot

This is a research checkpoint, not an installable Bedrock pack. It contains an original reference harness, a differential checker, and a TypeScript implementation of the public Java PRNG contract. No Mojang game binaries, generated world files, or Terrain Beta source/assets are included. The optional Terrain Beta comparator loads a user-supplied copy only. Do not incorporate its code or assets into Goldenrock without permission.

## Measured baseline

Reference: Mojang b1.7.3 client, SHA-1 `43db9b498cb67058d2e12d394e6507722e71bb45`. External candidate: MS_Frisk's Terrain Beta file 8060496 (SHA-256 `3066d1491dc51f891202b78f1e083f7bf457ff9b217cf158d6ab7f1a1ffe6412`), Beta 1.7.3 mode, default options, sampled directly from its JavaScript generator before Bedrock placement. Compared 25 chunks in each sample: X/Z -32 through 47; Y 0 through 127. This window is around Java's reported spawn for gargamel, but near the origin rather than the Java spawn for 1024.

| Seed | Ground-height proxy differences | Worst height gap | Solid/non-solid disagreements | Block-ID disagreements |
| --- | ---: | ---: | ---: | ---: |
| gargamel (-1623774494) | 10 / 6,400 | 1 block | 6,086 / 819,200 | 22,259 / 819,200 |
| 1024 | 265 / 6,400 | 14 blocks | 47,107 / 819,200 | 127,471 / 819,200 |

Both independently exported gargamel reference samples were byte-identical with this fixed traversal order. Ground height is the highest selected natural surface block, excluding liquids and vegetation; it does not count overhangs or measure cave geometry on its own. Solid/non-solid is an occupancy proxy: excludes air and water/lava, but is not a collision-geometry test. The block-ID comparison normalizes Terrain Beta's species/snow extension IDs to historical base IDs and ignores metadata, loot and entities. Two windows do not establish general seed parity. No Minecraft device or multiplayer test was run.

## Reproduce

Required: Node 24 and a JDK (17+). Supply your own verified Java client jar; use the official launcher/version manifest.

```sh
javac -cp /path/to/beta.jar BetaReference.java
java -cp ".:/path/to/beta.jar" BetaReference gargamel ref-gargamel.bin
java -cp ".:/path/to/beta.jar" BetaReference 1024 ref-1024.bin
node --test java-random.test.ts
node sample-terrain-beta.mjs /path/to/bedrockGenerator.js gargamel candidate-gargamel.bin
node measure.mjs ref-gargamel.bin candidate-gargamel.bin
```

On Windows use semicolons in Java classpaths, for example `java -cp ".;C:\path\to\beta.jar" BetaReference gargamel ref-gargamel.bin`. For safety these scripts refuse to overwrite output files. The capture harness runs in a temporary world and cleans it up.

## Next implementation gate

Write the independent density and surface stages against the reference, without using Mojang or Terrain Beta source as distributable code. Compare an undecorated baseline before adding caves and vegetation; expand the measurement to negative-coordinate coast, cliff and ordinary inland fixtures. Don't tune noise from the gargamel surface numbers alone: first split the 1024 mismatch into base terrain, carving, and population. Then put the resulting generator behind a budgeted writer in a separate test dimension. Check seams, preserved player edits and return to the native dimensions before touching the current release template.

Sources: [Mojang versions](https://piston-meta.mojang.com/mc/game/version_manifest_v2.json), [Terrain Beta file 8060496](https://www.curseforge.com/minecraft-bedrock/addons/terrain-beta/files/8060496), [Java Random contract](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Random.html).
