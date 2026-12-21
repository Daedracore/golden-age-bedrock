# Goldenrock v1.0.0 release checklist

**The first stable release must include the custom Beta Nether in every format:** `.mcaddon`, seed-neutral `.mctemplate` and ready-world `.mcworld`. The existing Overworld-only draft is not v1.0.0 and must not be published as such.

## Packaging

- Use `v1.0.0` as the public GitHub tag and release title, and `1.0.0` in the public package names and in-game labels. Keep the stable Bedrock pack UUIDs and a matching internal manifest version higher than previous stable packs; the public version and the internal upgrade counter are separate.
- Verify that Create New shows **Goldenrock v1.0.0 - New World**, not the dev build name, and that the join message has no old product name or test version.
- Confirm all three packages contain the custom Overworld and Nether runtime, the approved gold artwork and Warm lighting as the Nether default. Exclude test fixtures, downloaded game binaries and lab-only assets. Preserve upstream credits and the license.
- Open each exact release candidate. Check pack links, clean import, custom Nether portal travel in both directions, a fresh seed, a saved/reopened world, saved blocks, and co-op arrival. Test the public template with a blank seed, and use the ready world as shipped.
- On a fresh retail world, confirm the first-load heading and live chunk counter show without an extra square, and that the empty first-person hand is visible at rest and while punching. Both are release blockers.
- Development playtesting was done in Minecraft Bedrock on **iPhone 17 Pro**. Before publishing, verify the actual release packages in retail client play: fresh portal entry, return, Simple/Fancy lighting and initial chunk fill. Also check a Windows import and portal round trip. Do not claim Windows or exact-release retail results before they happen.
- Stage the verified assets before publishing. Don't promise exact Java parity or compatibility with older test saves.

## Draft GitHub release notes

**Goldenrock v1.0.0** brings new, seed-driven Beta 1.7.3-inspired worlds to Minecraft Bedrock. Both the Overworld and Nether generate as you explore. Light an obsidian portal to travel between them. Classic gameplay and much of the look come from Betafied: thank you to the Betafied team and its contributors.

- **New World** `.mctemplate`: Start here for a random seed or enter your own. Both packs and Beta APIs are set up for you.
- **Ready World** `.mcworld`: Open an already generated starting area and explore from there.
- **Add-on** `.mcaddon`: Enable both Goldenrock packs and Beta APIs in a fresh world you set up yourself.

**Development playtesting:** Minecraft Bedrock on iPhone 17 Pro.

**Known limitations:** The first visit takes time to generate terrain. Distant Nether terrain, lava or glowstone can appear late, and the sky can occasionally show through. Use a fresh save for v1.0.0.

[Report an issue](https://github.com/Daedracore/golden-age-bedrock/issues/new) with your game version, device, seed and coordinates.
