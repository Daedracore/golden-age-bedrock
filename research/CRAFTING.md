# Mobile recipe book trial

The packager restores the retail Classic layout and leaves only the hidden offhand slot in Pocket. The Betafied table accepts beta_crafting. The 143 existing Betafied station recipes are always unlocked and 56 fitting the personal grid also receive crafting_table. Ingredients and outputs are unchanged. Furnace behavior is separate.

scripts/vanilla-crafting-ids.txt contains only identifiers from the 1.26.70.3 dedicated server vanilla*/__brarchive/recipes.brarchive records tagged crafting_table. The packager shadows 1293 IDs on an unused tag with an unobtainable ingredient. The remaining IDs already have upstream definitions. This list is version-specific. Check new vanilla releases and special engine recipes separately. A probe with the generated recipes, blocks and items loaded without recipe errors. Only a client can confirm actual visibility and tap behavior.

Check both Personal and Table views in Pocket. Craft planks, sticks and a table from a log. At the table craft a wooden pickaxe. Disable craftable-only, search shield and barrel, and verify that neither appears or crafts. Repeat with Classic. Check ingredient consumption, inventory persistence and whether other resource packs override the layout.
