# Goldenrock

A Golden Age Minecraft add-on for Bedrock Edition derived from [Relica Betafied 5.16](https://github.com/relica-studios/betafied/tree/c201ed027847c00c84b380cad5e401a388b9db3e). Targets Minecraft Bedrock **26.70**. The existing gameplay requires **Beta APIs**; later retail updates may change the required versions.

## Play

Download the latest successful [build](https://github.com/Daedracore/golden-age-bedrock/actions/workflows/build.yml), then choose one:

- **New World (.mctemplate)** is the easiest install: it includes both packs and Beta APIs, but does not fix the seed. Leave the seed box blank to generate a new world. Imports in `build/releases/` have versioned filenames and in-game names.
- **Gargamel fast start**: enter `-1623774494` in the seed box. The same generator made the bundled 7×7 starter tiles at build time; the pack places them as their chunks become available, then generates normal Beta terrain beyond them. All other seeds still generate live and show first-join progress.
- The experimental native BP settings build is opt-in (`npm run build:template -- --preview-settings`): **Use world seed** is default, or choose **Gargamel (fast start)**. It is an alternative import, not a second pack to install alongside the normal one. Until retail supports the menu, use the seed box above.
- **Golden-Age-Beta.mcworld** is the ready world. Open it in Minecraft and play **Golden Age Beta Terrain**. The build generates a wide starting region from the seed ahead of time and automatically moves first-time players into the Beta terrain dimension after verifying the landing. Normal exploration continues to generate new chunks. The linked packs, needed experiments, cheats and coordinates are already configured.
- **Golden-Age.mcaddon** installs both packs. Activate them when creating a new world and enable **Beta APIs**. You start in Beta automatically. A blank seed uses Bedrock's random seed; a numeric seed is reused by the Beta generator. Startup terrain is built on-device, so the initial view is smaller than in the ready world. Worlds with more than 10 seconds of elapsed game time when the pack first loads stay in manual mode. In those worlds, enable cheats and use `/scriptevent ga:beta` to enter manually; pass a signed integer or Java text seed to override the default before any Beta chunks are made. The saved Beta seed never changes on rejoin.

Use a fresh save rather than applying test terrain to a world you care about. The terrain is isolated from the native Overworld and Nether, so the add-on does not redirect existing worlds or overwrite saved chunks. `/scriptevent ga:beta_return` deliberately returns to the native Overworld. `/scriptevent ga:beta_biome` reports the logical Beta biome. Archive travel remains available via `/ga:archive` and `/ga:return`. A portal bridge from the custom terrain into the native Nether is not implemented yet.

## Give feedback

[Report a reproducible issue](https://github.com/Daedracore/golden-age-bedrock/issues/new?template=goldenrock-bug.md) with your Goldenrock and Bedrock versions, platform, world seed and coordinates. For rendering issues, include your graphics mode. Test in a fresh world first and remove account details from screenshots.

## Maintainer releases

Pull requests validate the packs, safe first arrival on separate seeds, and a live walk in a fresh and reopened Bedrock save. Successful builds export three versioned imports: the add-on, the seed-neutral New World template, and a ready-to-play world. On a successful push to `main`, the build also stages those files in an unpublished [GitHub release](https://github.com/Daedracore/golden-age-bedrock/releases). Review and publish the draft when ready. PR and branch builds do not publish releases.

## Terrain

Golden Age's independent Beta generator replaces the legacy-world trick, terrain cleanup and native Overworld feature overrides. Core density, surface, climate and cave placement were checked against Java Beta 1.7.3. Tree locations and ore veins are deterministic, not the exact Java population at each coordinate. [Ore audit](research/integrated-ore-audit/README.md) compares counts and mining heights with the original. A custom dimension still has one native Bedrock biome; the Beta climate map drives logical biomes and tree types.

Granite and diorite use the existing custom blocks, cobbled drops, smelting and crafting recipes. Their rare underground pockets replace only stone, after ores, so they do not consume ore or fill caves. The existing resource pack assets and Beta gameplay are preserved. The older legacy template/erosion files are historical experiments and are not used by this build.

## Build

Use Node 24 and Python 3.12 on Linux x64 (or WSL). Run:

    npm ci --ignore-scripts
    npm run check
    npm run build

Outputs: `build/Golden-Age.mcaddon` and `build/Golden-Age-Beta.mcworld`. The world build uses pinned Bedrock Dedicated Server 1.26.70.3 in a temporary directory. Set `GOLDENROCK_BDS_DIR` to an unpacked matching Linux server to avoid the pinned download. No server binary, Java binary or build-only structure tiles ship. The builder reopens an extracted copy and verifies arrival, saved regional state, new terrain outside the prep area, and native Nether. Full builds take several minutes.

`npm run build:addon` makes the packs only, without BDS. `WORLD_SEED=1024 WORLD_RADIUS=3 npm run build` makes a smaller development world. The default is Gargamel with a radius of 24 chunks (49×49); CI PR checks use a smaller prefill. The add-on and ready world share the matching BP/RP IDs and linked version.

## Credits

See [upstream credits](UPSTREAM.md) and the [AGPL-3.0-only license](LICENSE). The official game was used to verify the generator; no Java source, game binaries, or Terrain Beta assets were copied into this implementation. Unofficial project, unaffiliated with Mojang or Microsoft.
