# Beta 1.7.3 Nether terrain: isolated reference and prototype

This is generator research, not a game build. It neither changes main nor depends on the disposable portal proof branch. It does not include Mojang binaries, capture files, game source, or Terrain Beta assets.

## Reference from the original client

`NetherReference.java` drives the official launcher client released as b1.7.3, calling its dimension provider in fresh temporary storage. The pin is checked by `get_reference_client.py`. The capture separates the three stages so an apparent cave mismatch is not accidentally blamed on density or a material replacement:

1. Density, raw netherrack, still lava and air.
2. Surface shell, including bedrock caps, gravel and soul sand.
3. Final pre-decoration chunk after cave carving.

Each file starts with ASCII `GRN1`, a signed 64-bit seed and two signed 32-bit chunk coordinates in big endian order. Three 32,768-byte chunks follow, in `(localX * 16 + localZ) * 128 + y` order. Use local temporary files only. Branch CI independently builds the oracle, checks reproducibility on reversed request order, checks closure of both bedrock bands, and compares independent TypeScript output against the oracle.

Across 28 signed-coordinate chunks on four seeds, the original had an exact Y0 floor and Y127 roof, with the sampled bedrock bands extending to Y4 and down to Y123. Raw standing lava reached Y31 and never Y32. The pre-decoration palette included only air, bedrock, still lava, gravel, netherrack and soul sand in these samples. This is not a final-population or ecology claim.

## Reproduce

From this repository's root, using a clean terminal with Node 24, Python 3 and JDK 21:

```sh
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
src=research/beta-nether-reference
python3 "$src/get_reference_client.py" "$tmp/beta.jar"
javac -cp "$tmp/beta.jar" -d "$tmp" "$src/NetherReference.java"
java -Xmx512m -cp "$tmp:$tmp/beta.jar" NetherReference --verify
java -Xmx512m -cp "$tmp:$tmp/beta.jar" NetherReference gargamel -3 2 "$tmp/sample.grn"
node --import ./tests/mocks/register.mjs "$src/compare.mjs" "$tmp/sample.grn"
```

The prototype compares density, surface and cave carving separately, sharing Goldenrock's existing Perlin sampler and Java-compatible RNG. The cave pass can run synchronously for comparison or yield between origin groups; the random order and target-chunk bounds are unchanged. Nether tunnels use a different start distribution and scale from Overworld tunnels, avoid existing lava, and do not add lava to their carve volume.

The [three-pass oracle check](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50504816362) matched 11 chunks on eight seeds, including both signed 64-bit endpoints and mixed signed coordinates. It checked 360,448 blocks per pass with zero mismatches. Caves changed 3,412 blocks, preserved both bedrock caps, and replayed identically in reverse chunk order. The original-client captures and launcher JAR stay ephemeral.

This remains disconnected from Bedrock and the portal probe. Population (glowstone, lava springs, fire and mushrooms) and spawn tests are still separate gates. Keep the retail gates separate: dark reddish haze and no blue sky/daylight/clouds or blue entry flash, genuine survival water-bucket evaporation, either half of a bed exploding without changing spawn, and only period ghasts/zombie pigmen. Do not use this comparison to claim any of those player-facing features work.

The separate boxed-room portal/travel proof is in [research/beta-nether-portal-proof](https://github.com/Daedracore/golden-age-bedrock/tree/research/beta-nether-portal-proof/research/beta-nether-portal-proof).

## Integration boundaries

The existing Overworld runtime already owns player arrival, scheduling, streaming and several build-time benchmarks. Do not turn it into a shared Nether subsystem. In an integration branch, keep these responsibilities separate:

- **Pure Nether generation:** typed density, surfaces, caves and population with explicit seed and chunk coordinates. No world/player access. Keep the material palette and exact-reference fixtures near the generator.
- **World writes and landing:** a small Bedrock adapter for ticket lifetime, chunk writes, and safe landing/return. Share only narrow primitives that actually match the Overworld. Keep per-dimension queues and placement records separate; don't rename or migrate existing Overworld keys as a side effect.
- **Portals:** pure coordinate and link-selection policy, typed persisted links, and one interaction/travel adapter. Frame validation, re-linking and cooldown are testable without generation. Explicitly bound every hook to the two Goldenrock dimensions.
- **Nether rules and resources:** scope beds, buckets and mob spawning to the Nether. Keep sky/fog/audio declarative where supported, with transition setup and clearing in one place.
- **Fixtures:** reference oracles, instrumentation and test controls stay in `research/`, `scripts/` or `tests/` and are only enabled in disposable test worlds. Do not append a prototype into shipped `runtime.js`.

Use small reviewable changes in this order: generator parity, safe placement, persistence and round-trip travel, atmosphere, then each gameplay rule. Every change must preserve the Overworld startup and fresh/reopened walking gates. Bedrock Dedicated Server checks do not replace an actual iPhone/Windows smoke test for portal input or rendering. Relocate the existing Overworld benchmark hooks separately from any behaviour change rather than combining a runtime rewrite with the Nether launch.
