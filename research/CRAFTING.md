# Mobile recipe book

scripts/book.py prepares separate recipe identifiers for the Betafied table (143 source recipes) and personal grid (56 that fit). Each entry uses one station tag and is always unlocked. The two starter recipes have explicit oak variants at both stations alongside the general plank recipes. Some clients may group variants or show more than one icon. The existing oak and general workbench overrides now supply the personal recipes. Both produce bh:crafting_table. Logs produce oak planks and two vertical planks produce four sticks.

The 1.26.70.3 server item registry reported no minecraft:dye, minecraft:planks or minecraft:wool items. The packager converts legacy dye metadata to individual item IDs and uses valid plank and wool tags. ItemStack.getTags confirmed minecraft:planks includes oak. The registry check covers names and tag membership, not UI behavior.

scripts/vanilla-crafting-ids.txt lists identifiers from the 1.26.70.3 dedicated server vanilla*/__brarchive/recipes.brarchive records tagged crafting_table. The packager shadows other vanilla IDs on an unused tag. Recheck IDs on game updates. The checked-in source pack and the packaged build differ. Use the packaged world for testing.

CI runs scripts/check-book.py against the actual mcworld. Check Pocket and Classic on iPhone with craftable-only both on and off. Craft a table from four planks in inventory, then sticks from two planks at the table. Check torches, wooden and stone tools, chest, bed, dyes and cake including returned buckets. Check manual placement and menu fill separately. Shield and barrel should stay unavailable.

## Granite and Diorite

The build recolors the indexed palettes of the pack's stone and cobblestone tiles. Only the two smooth blocks generate, using the legacy granite and diorite feature slots. The build leaves andesite suppressed. Build 49 uses the vanilla tool and crafting tags for both cobbled items. Smooth variants share ga:smooth_rock and positional recipes allow mixing them with vanilla stone. Each family has its own furnace recipe. Slabs, stairs, tools and other crafted outputs retain the original Beta recipe outputs.

Server check on seed 12345, X/Z 0–63 and Y 0–100, counted 1,897 Granite, 1,671 Diorite and 279,511 regular stone blocks. The server loot API returned the corresponding cobbled block with wooden and iron pickaxes and nothing without a tool. Two burning furnaces produced the smooth variants after 230 ticks. Client recipe grouping and rendering require device testing.

## Material-specific building pieces, build 51

Only identical inputs make a building piece. Three Granite or three Diorite make three matching smooth slabs. Three Cobbled Granite or three Cobbled Diorite make three matching rough slabs. Six identical cobbled blocks in the stair pattern make four matching stairs. The standard gray recipes use the original exact ingredient IDs. The recipe checker rejects shared tags in these nine recipes. Functional outputs including tools, furnaces, buttons and pressure plates keep mixed inputs.

Matching halves merge and drop two slabs. As with Betafied cobblestone stairs, the stair loot table returns one unit of its source cobble. Server placement and loot checks passed on all ten generated block IDs including doubles. Check the touch recipe book and stair orientation on device.
