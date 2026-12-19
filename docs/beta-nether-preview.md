# Goldenrock Beta Nether preview

The latest template sent for retail testing is **5.20.94**, built from `18465f16be720d1e559c7fc7f6cba93bc19452d9`. This is a fresh-world preview, not part of the stable Overworld build on `main`. Its behavior and resource packs have separate preview pack IDs; do not install it over a stable save.

## Where the responsibilities live

- `portal-frame.ts`, `portal-contact.ts`: pure frame geometry, ignition eligibility and dwell; no world writes.
- `portal-controller.ts`: scoped input, frame repair, tracking the first contact position, and a no-bounce state per traveller.
- `portal-catalog.ts`, `portal-routing.ts`, `portal-transfer.ts`: remember lit frames independently of one-to-one recovery pairs; compute a search point; check loaded candidates; transfer or build a safe entrance.
- `nether-region.ts`, `region-lease.ts`, `nether-generator.ts`, `nether-writer.ts`: prepare and release native writable regions, seeded generation, and phased writes. Only completed terrain is eligible as a Survival recovery anchor.
- `world-rules.ts` and the namespaced client biome: dimension-specific bed/water rules, red haze, and the owner’s preferred modern Nether Wastes soundtrack. Neither native Nether nor native Overworld is the target.

## Portal invariants

1. Start from where the player enters. Divide X/Z by 8 into the Nether or multiply by 8 into the Beta Overworld. Y is not scaled. The target is not necessarily the actual landing.
2. Reuse the closest verified active aperture in three dimensions within the destination search square. An existing association does not reserve that exit against a second source. On return, rank independently. Search registered records first; never generate the whole search square just to look for a frame.
3. Build only when no existing usable candidate is found and the local site is dry, clear and supported. Missing chunks are not air. Do not excavate headroom into a player build; construction can only replace allowlisted foundation blocks. An unavailable recorded frame should not be treated as destroyed.
4. A blast should leave either an intact aperture or no custom remnants. An intact obsidian rectangle can relight compatible remnants. After returning, require leaving the aperture before crossing again.

[Vanilla Bedrock reference tests](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50513943861) observed signed coordinate scaling, nearby sources sharing one exit, Y mattering, independent reverse choice, square rather than circular search, and creating a frame on a safe loaded site when a distant decoy was out of range. Goldenrock intentionally does not duplicate destructive fallback behavior.

## Check before handing someone another import

- Run `npm run check` plus the actual seed-neutral-template Bedrock test. Keep fixture actors, platforms, special commands and GameTest dependencies out of the installable archive.
- Use [portable preview CI](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50513658301) for blast + relight, shared and independent routes, oak-floor return, and Survival frontier. [Additional signed seeds](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50514295245) and [two-process catalog persistence](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50517203512) tested the same shipping runtime.
- Confirm archive version, stable preview-only pack IDs, no bundled world database, and Beta APIs. Use new worlds for preview validation. iPhone/Windows checks still own actual audio, sky/fog, and first-person rendering.

## Light and generated terrain

Keep decoration off the initial departure/arrival gate. [Native glowstone proof](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50514399522) produced block light up to 14 but [cold-halo profiling](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50514662908) found enough latency to reject the current plan for first arrival. Future decoration should reuse naturally filled raw terrain cache, apply only to an owning chunk’s freshly generated air, and preserve completed or player-edited terrain. Red fog affects distance contrast, not the local cave light level.
