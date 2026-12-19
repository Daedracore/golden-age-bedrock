# Isolated Beta Nether atmosphere

This fixture extends the disposable seeded Nether integration from `b6da93fde616b931f6ed434ae04787ccebf8f991`. It does not modify shipped packs, the existing Beta Overworld, the native Overworld, or the native Nether. No builds from this branch publish a release.

The copied probe dimension is the only one assigned to `goldenrock:beta_nether_climate`. The behavior biome has zero downfall, the unique `goldenrock_beta_nether` tag, and no native-generation rules or generic `nether` tag. The cloud component is absent in this dimension only. The corresponding client biome points to five namespaced assets: the biome itself, red haze, dark-red sky settings, Vibrant Visuals atmospheric scattering, and the matching lighting profile. No `minecraft:` visual definition or legacy `biomes_client.json` is replaced. Classic sky color and render-relative red fog are specified separately from the Vibrant Visuals sky/lighting profile. The latter uses constant dark red sky shades and zero solar/lunar illuminance.

The arriving player alone gets a short black camera fade requested before teleport. This is timed, not a rendering acknowledgement, and neither fog nor camera perspective is pushed permanently. The effect is not a fix for missing chunks: the seeded integration still prepares and checks the natural safe arrival before crossing.

## What to verify

`run.py` adds the namespaced files to the temporary copied packs, refuses to overwrite existing pack files, and runs the two signed-coordinate generated trips. The server checks the biome ID and tag at both generated landings, and checks the three other dimensions do not pick up the ID or tag. It logs skylight where the current script API supports it. Server checks cannot certify that the client loaded the correct fog, sky, dynamic-lighting assets, or any frame of the fade.

Run retail smoke on iPhone and Windows with this exact resource/behavior-pack pairing. On each graphics mode the device offers, record a portal crossing at both noon and night, then walk into the caverns and return. Check the first visible frame and the intervening video frame-by-frame for blue sky or daylight flash, red haze stable during motion, any cloud or solar disc, and unchanged Beta and native Overworld appearance on return. Confirm the native Nether is also unchanged on a comparable save. A steady dark haze and no blue frame are acceptance criteria; this branch does not declare them passed. Water, beds, population, visuals outside natural roofed terrain, and migration of old disposable probe worlds are not covered here.

## Primary platform references

- [Custom dimensions, a default biome, and omission of clouds](https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/custom-dimension-api-tutorial?view=minecraft-bedrock-stable)
- [Client biomes and the modern resource-pack loading model](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/clientbiomesreference/examples/clientbiomesoverview?view=minecraft-bedrock-stable)
- [Render-relative fog](https://learn.microsoft.com/en-us/minecraft/creator/documents/foginresourcepacks)
- [Vibrant Visuals sky colors](https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/atmosphericscustomization) and [per-biome directional/ambient lighting](https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/lightingcustomization)
