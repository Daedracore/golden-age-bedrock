# Empty hills generation tests

Windows BDS 1.26.70.3, base 1.13.0. Fresh disposable build 77 worlds with RandomSeed changed before first opening. Use purity/overworld.js in place of scripts/main.js with forest cleanup disabled. Each sample spans 64 by 64 blocks at Y 0 through 255, starting two chunks northwest of the locator chunk. The candidate adds the files from scripts/sites.py at normal rates.

| Seed | Village X Z | Paths before / after | Glass panes before / after | Bells before / after |
| --- | --- | --- | --- | --- |
| 1024 | 568 -328 | 561 / 0 | 23 / 0 | 1 / 0 |
| 12345 | -296 -248 | 523 / 0 | 43 / 0 | 1 / 0 |
| 24680 | -280 136 | 521 / 0 | 13 / 0 | 1 / 0 |

Mirroring native .nbt paths failed. Empty .mcstructure files at structures/minecraft/village also failed. Only the 16 starting pieces at structures/village are overridden in the build. Each preserves terrain and supplies no connectors. The locator still reports positions. Plains, taiga and sunflower plains were sampled. Desert, snowy and savanna starting pieces need device testing.

Mirroring shipwreck templates in both folders did not suppress wrecks at (-632,-616), (1144,1288) and (-904,536) respectively. On seed 1024 the outpost retained 383 dark oak planks despite the template test. The monument retained 6059 prismarine. No overrides for these sites are shipped. Strongholds, mansions, mineshafts and other native structures remain unresolved.

## Landmark tests

In separate worlds set both new scatter chances to 100 percent, retaining slope checks. Scan for wooden doors, crafting tables, mossy cobblestone and spawners. Seed 12345 produced north-facing doors at (-712,84,-346) and (-760,80,-106) with three air cells in front and three behind, stone at the rear and natural cover above. Underground spawners remained at (-755,47,-274) and (-648,46,-268). These are diagnostic coordinates, not guaranteed landmarks at normal rates.

The retail rules attempt one hillside room per 32 chunks and one broken threshold per 384 chunks on average before terrain rejection. A doorway needs a level approach and steep rise. The threshold needs level ground. No entities, chests or spawners are placed. The tests do not measure final encounter rates.
