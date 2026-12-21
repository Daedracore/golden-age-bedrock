# Goldenrock

![Goldenrock: Beta 1.7.3 add-on for Minecraft Bedrock](assets/banner.png)

**The feel of Minecraft Beta 1.7.3, with a new world every time.** Goldenrock is an independent Bedrock add-on built on [Betafied](https://github.com/relica-studios/betafied/tree/c201ed027847c00c84b380cad5e401a388b9db3e). It keeps the classic gameplay and look, then adds its own seed-driven Overworld and Nether.

> **Release status:** v1.0.0 is in preparation. The custom Nether is in the [Nether preview](https://github.com/Daedracore/golden-age-bedrock/tree/research/beta-nether-warm-default), not the older iPhone prereleases or the current Overworld-only build from `main`.

## Quick start

**Use Minecraft Bedrock 26.70 and start with a fresh world.** Goldenrock uses Bedrock's **Beta APIs** experiment.

1. Open the Goldenrock **New World** `.mctemplate` in Minecraft. It sets up both packs and enables Beta APIs.
2. Create a world. Leave the seed blank for a random world, or enter a numeric seed. Try `-1623774494` for **Gargamel**.
3. Wait for the first-load chunk counter, then play. In the Nether preview, light and enter an obsidian portal to travel between the two Beta dimensions.

The latest files are listed under [Releases](https://github.com/Daedracore/golden-age-bedrock/releases) when published. During development, use a preview shared for your platform, not an older prerelease with a different feature set.

| File | Choose it if… |
| --- | --- |
| **New World** `.mctemplate` | You want a new seed and the simplest setup. Start here. |
| **Ready World** `.mcworld` | You want to start in an already generated area. The seed is fixed and exploration carries on from there. |
| **Add-on** `.mcaddon` | You want to set up the world yourself. Enable both Goldenrock packs and Beta APIs when creating it. |

Don't mix the preview and stable pack sets. Updating an older preview save to the stable release isn't guaranteed; keep a backup.

## What Goldenrock adds to Betafied

Betafied is the foundation, not just a reference. Its classic textures and UI, instant-heal food, combat, mob behaviour and other Beta mechanics are a big part of how Goldenrock plays. The comparison below is with the **Betafied 5.16** snapshot we forked, not a claim about later upstream releases.

- **New Beta worlds from a seed.** Goldenrock runs its own terrain generator in a separate dimension. It builds the hills, caves, beaches, biomes and ores as you explore, rather than requiring a particular prebuilt world. The core terrain was checked against Java Beta; tree and ore placements aren't guaranteed to match block for block.
- **A generated Beta Nether.** The Nether preview builds its own terrain, lava and glowstone instead of cleaning up modern Nether terrain. Two-way portals link the Beta dimensions with 8:1 horizontal coordinate scaling. The Nether has ghasts and zombie pigmen, and its own bed and water rules.
- **A simpler start.** The seed-neutral template puts both packs, Beta APIs and automatic first arrival together. A chunk counter explains the first-time wait, and the ready world is there if you'd rather skip setup.
- **A small addition of our own.** Granite and diorite can appear in stone pockets without replacing the classic ores.

## What to expect in a preview

The first visit needs time to build terrain. Nether chunks, lava and glowstone can appear late when you move into a new area, and the distant sky can occasionally show through. Warm lighting is on by default in the Nether preview; it's a visual adjustment, not a change to torch light or mob spawning. Beta terrain and biome placement are recreated, but some native Bedrock rendering and biome behaviour still differ from Java Beta.

[Report a Goldenrock issue](https://github.com/Daedracore/golden-age-bedrock/issues/new) with your Goldenrock version, Bedrock version, device, seed and coordinates. For visual issues, include your graphics mode if you know it.

## Build from source

Use Node.js 24 and Python 3.12 on Linux or WSL.

```sh
npm ci --ignore-scripts
npm run check
npm run build:addon
```

`npm run build` also builds a ready world and New World template on the Overworld release-prep base. For a custom-Nether template, use the [Nether preview workflow](https://github.com/Daedracore/golden-age-bedrock/actions/workflows/beta-nether-overlay-command-proof.yml) and its matching preview branch. The local world build uses pinned Bedrock Dedicated Server 1.26.70.3; `GOLDENROCK_BDS_DIR` points it at a matching local installation. See the [release checklist](https://github.com/Daedracore/golden-age-bedrock/blob/release/v1-preparation/docs/v1-release-checklist.md) before preparing public packages.

## Thanks to the Betafied team

Goldenrock wouldn't exist without **the Betafied team and its contributors**. Thank you for bringing Beta gameplay to Bedrock, for the art and mechanics that still shape Goldenrock, and for making your work open source so projects like this can build on it. See [the original project](https://betafied.net), [the fork point](https://github.com/relica-studios/betafied/tree/c201ed027847c00c84b380cad5e401a388b9db3e), and the [upstream credits and project history](UPSTREAM.md).

Goldenrock is licensed under [AGPL-3.0](LICENSE). It's an unofficial fan project, not affiliated with or endorsed by Mojang or Microsoft.
