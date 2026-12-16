# Golden Age for Bedrock

Experimental iPhone builds derived from [Relica Betafied 5.16](https://github.com/relica-studios/betafied/tree/c201ed027847c00c84b380cad5e401a388b9db3e). Target Minecraft Bedrock 26.70 with **Beta APIs**. Later Bedrock updates may change the required beta versions.

## Test on iPhone

1. Sign in to GitHub in Safari. Open [Actions](https://github.com/Daedracore/golden-age-bedrock/actions/workflows/build.yml) and choose the latest successful push or manual run, then tap the Golden-Age versioned .mcworld artifact.
2. In Files, share the .mcworld with Minecraft. Open the newly imported Golden Age world directly. Both packs are bundled. No manual pack installation or template selection is required by design.
3. Check the versioned title for Scripts ON, Resources ON and Y 0 to 255. Confirm both packs under Active if the title is missing.

Each build is a separate experimental test world, with distinct pack IDs. Your previous saves are independent. Standalone push builds use the forest test seed 1024. The template retains random seed support. The build script accepts WORLD_SEED=random or a signed integer. The manual workflow input becomes available when this workflow reaches the default branch. The seed is fixed in each download. The fixture retains the test spawn X/Z, so first-spawn conditions may vary. Reimporting the identical file is not an update mechanism. Beta APIs, Upcoming Creator Features, experimental MoLang, creator cameras, data-driven biome and item flags, and jigsaw structures are requested. Some older toggles may have no effect. Experiments can affect achievements and future compatibility.

## Terrain and loot

[Server test results](research/terrain/README.md) cover sparse single grass, double grass and fern removal, classic stone and ore features, and 35 chest tables. Ravines are unchanged. Loot tables can be regenerated with `python3 scripts/classic-loot.py`.

## Build

Use Node 24 and Python 3.12. Run `npm ci --ignore-scripts`, `npm run check`, `npm run build`, then `WORLD_SEED=24680 python3 scripts/device.py`. The build retains local add-on and random-seed template intermediates. Run `python3 scripts/device.py --template` for the reusable template. Both files are uploaded. The iPhone template may require manually enabling both matching packs. Check for the startup title before playing. To adjust fog, open the active Golden Age resource pack settings. The Actions run number and retry suffix identify the build. For local comparisons set GITHUB_RUN_NUMBER to a different integer for each new build.

## Changes and attribution

Modified 2026-12-15. New pack IDs, 26.70 beta dependency pins, build automation, seed and height greeting, and native-height gameplay. Legacy packaging omits unsupported server biomes and the slime immunity to oozing. The blank no-player level.dat comes from Bedrock Dedicated Server 1.26.70.3. No saved chunks are bundled. This is a first test of native terrain, not Java seed parity. Client import and gameplay still need device verification.

See [research](research/RESEARCH.md), [experiments](research/EXPERIMENTS.md), [roadmap](research/ROADMAP.md), [upstream authors and credits](UPSTREAM.md) and [AGPL-3.0-only license](LICENSE). Corresponding source is in this repository at each build's commit. Preserve upstream notices. Unofficial project, unaffiliated with Mojang or Microsoft.
