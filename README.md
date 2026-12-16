# Golden Age for Bedrock

Experimental iPhone builds derived from [Relica Betafied 5.16](https://github.com/relica-studios/betafied/tree/c201ed027847c00c84b380cad5e401a388b9db3e). Target Minecraft Bedrock 26.70 with **Beta APIs**. Later Bedrock updates may change the required beta versions.

## Test on iPhone

1. Sign in to GitHub in Safari. Open [Actions](https://github.com/Daedracore/golden-age-bedrock/actions/workflows/build.yml) and choose a successful **main** push or manual run. Download **Golden-Age-Installers-…** under Artifacts.
2. In Files, tap the ZIP to extract it. Share **Golden-Age-Complete-….mcaddon** with Minecraft. Under Create New, choose the matching Golden Age Worlds template. Leave pack selection alone even if the creation screen shows no active packs.
3. Enter the world and check for Scripts ON, Resources ON and Y 0 to 255. Keep the globally installed packs for future worlds. Single-file import worked on retail iPhone with v5.16.41.

Use a fresh test world. Each build has distinct pack IDs. The template supports random seeds. For a single preconfigured save, open the **.mcworld** from the ZIP instead. It uses seed 1024 on push. Manual builds accept a signed integer or random for that file.

Cheats and coordinates are enabled by default. Use `/ga:archive` to test the experimental Archive dimension and `/ga:return` to travel back.

### World purity trial

[The build 53 audit](research/terrain/purity/README.md) lists residual blocks and coordinates. The template and standalone world now request base game 1.13.0 while the packs retain the modern script API. This targets legacy terrain only.

The device build enables cleanup at first load if world time is below 600 ticks. This is a heuristic. Avoid applying the global packs to existing saves. Once per nearby Overworld chunk, a filtered fill removes bamboo, bamboo saplings, vines, cocoa and sweet berry bushes across Y0–255. Players can see plants disappear. Placing a target plant protects its chunk. Imported structures and command edits made before a first visit lack this protection. The pass also removes modern flowers, melons and giant mushrooms, clears submerged kelp, seagrass and coral back to water through Y127 and converts podzol, coarse dirt, rooted dirt and mycelium to grass or dirt according to the block above at Y32–159. It does not remove villages.

## Terrain and loot

[Server test results](research/terrain/README.md) cover sparse single grass, double grass and fern removal, classic stone and ore features, and 35 chest tables. Ravines are unchanged. Loot tables can be regenerated with `python3 scripts/classic-loot.py`.

## Build

Use Node 24 and Python 3.12. Run `npm ci --ignore-scripts`, `npm run check`, `npm run build`, then `WORLD_SEED=24680 python3 scripts/device.py`. The build retains local add-on and random-seed template intermediates. Run `python3 scripts/device.py --template` for the reusable template. Run `python3 scripts/export-packs.py build/Golden-Age-Worlds-v5.16.0.mctemplate` (adjust the filename for your build) to make Complete. Actions publishes only Complete and the standalone world together in one ZIP. The iPhone template may require manually enabling both matching packs. Check for the startup title before playing. To adjust fog, open the active Golden Age resource pack settings. The Actions run number and retry suffix identify the build. For local comparisons set GITHUB_RUN_NUMBER to a different integer for each new build.

## Changes and attribution

Modified 2026-12-15. New pack IDs, 26.70 beta dependency pins, build automation, seed and height greeting, and native-height gameplay. Legacy packaging omits unsupported server biomes and the slime immunity to oozing. The blank no-player level.dat comes from Bedrock Dedicated Server 1.26.70.3. No saved chunks are bundled. This is a first test of native terrain, not Java seed parity. Client import and gameplay still need device verification.

See [research](research/RESEARCH.md), [experiments](research/EXPERIMENTS.md), [roadmap](research/ROADMAP.md), [upstream authors and credits](UPSTREAM.md) and [AGPL-3.0-only license](LICENSE). Corresponding source is in this repository at each build's commit. Preserve upstream notices. Unofficial project, unaffiliated with Mojang or Microsoft.
