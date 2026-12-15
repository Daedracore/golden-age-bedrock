# Golden Age for Bedrock

Experimental iPhone builds derived from [Relica Betafied 5.16](https://github.com/relica-studios/betafied/tree/c201ed027847c00c84b380cad5e401a388b9db3e). Target Minecraft Bedrock 26.70 with **Beta APIs**. Later Bedrock updates may change the required beta versions.

## Test on iPhone

1. Open [Actions](https://github.com/Daedracore/golden-age-bedrock/actions/workflows/build.yml), select the latest successful run and download the Golden-Age-iPhone artifact while signed in. Extract the outer ZIP in Files.
2. For older native terrain, share **Golden-Age-Legacy.mctemplate** with Minecraft. Choose Golden Age Legacy from the new world templates. It includes both packs and requests the Beta APIs experiment. Use a fresh world. Try seed 24680, then two random worlds. Look for the seed and Y range in chat after joining. Expected legacy range is 0 to 255.
3. For a modern control, share **Golden-Age.mcaddon** with Minecraft. In a separate new world, activate the Golden Age behavior and resource packs and enable Beta APIs under Experiments. Expect Y −64 to 319. This add-on alone does not select legacy generation.
4. Record game version, import messages, seed, height, screenshots and whether builds survive save and reload. Do not mix the two profiles or use existing saves. Experiments can affect achievements and world compatibility.

## Build

Use Node 24 and Python 3.10+. Run `npm ci --ignore-scripts`, `npm run check` and `npm run build`. Both installers land in build/. Actions increments the pack patch version using the workflow run number. For a local update set GITHUB_RUN_NUMBER to a larger integer. The build does not need Regolith or an installed game. Upstream release scripts are for the original project and should not be run here.

## Changes and attribution

Modified 2026-12-15. New pack IDs, 26.70 beta dependency pins, build automation, seed and height greeting, and native-height gameplay. Legacy packaging omits unsupported server biomes and the slime immunity to oozing. The blank no-player level.dat comes from Bedrock Dedicated Server 1.26.70.3. No saved chunks are bundled. This is a first test of native terrain, not Java seed parity. Client import and gameplay still need device verification.

See [research](research/RESEARCH.md), [experiments](research/EXPERIMENTS.md), [roadmap](research/ROADMAP.md), [upstream authors and credits](UPSTREAM.md) and [AGPL-3.0-only license](LICENSE). Corresponding source is in this repository at each build's commit. Preserve upstream notices. Unofficial project, unaffiliated with Mojang or Microsoft.
