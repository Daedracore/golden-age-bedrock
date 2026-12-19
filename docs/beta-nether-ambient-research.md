# Beta Nether ambient A/B (research only)

The custom Nether previously set 0.02 lux and a warm surface tint. Mojang's
Bedrock samples use 0.02 lux in the Overworld lighting file and 0.5 lux,
neutral white, in the Nether file. Java Beta 1.7.3's higher Nether render floor
is dimensionless, not an illuminance value. Do not copy 0.10 into a lux value.

This candidate opts a disposable Nether preview into PBR and changes only the
ambient part of the custom Nether biome's lighting definition. It retains no
sun/moon, dark sky, red fog, stock modern Nether music and byte-identical gameplay.
It adds no light blocks, emissions, post-effects or global profiles.
`GOLDENROCK_NETHER_AMBIENT_PROBE=1` is explicitly opt-in and rejected outside
the Nether preview. The stock release and ordinary Nether preview do not opt in.

## Acceptance on a client before promotion

- Load the same matched save/seed and coordinates with control and candidate.
  Record device, Bedrock version, actual Graphics Mode and Brightness. Use a
  genuinely unlit room, then repeat near outdoor lava or glowstone. Compare
  close, medium and distance views. Use fixed screenshot settings; measure
  nearby netherrack patches rather than HUD or sky. Look for readability, not
  uniform brightness. .94’s screenshot near (-2, 70, 3) is useful if its seed
  is available; reproduce in a known seed if not.
- Verify both with Vibrant Visuals enabled and Classic graphics (Simple/Fancy).
  In Classic there should be no change from this probe. Verify importing the
  optional pack does not flip an explicitly chosen Graphics Mode. Some supported
  clients already default to Vibrant Visuals, and enabling PBR for an entire
  resource pack may change how a client falls back; the package diff cannot
  prove device behavior.
- Use matching Overworld crops in both graphics modes, and a portal transition.
  Reject blue sky flashes, cross-dimension changes, persistent mode changes,
  excessively raised darks or lost camera frame rate.
- The dedicated server can verify physical lava/glowstone block light,
  non-emitting dark control sites, equal spawn rules, no sky-light change,
  and no existing-chunk rewrites. It cannot render the ambient A/B result.
  Do not claim a retail visual improvement until an actual client confirms it.

Sources: [Microsoft: Vibrant Visuals opt-in](https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/introvibrantvisuals),
[Microsoft: per-biome light](https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/lightingcustomization),
[Mojang: stock Nether lighting](https://github.com/Mojang/bedrock-samples/blob/main/resource_pack/lighting/nether_lighting.json).
