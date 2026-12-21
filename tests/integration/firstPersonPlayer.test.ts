import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const player = JSON.parse(readFileSync(new URL(
  "../../packs/RP/entity/player.entity.json", import.meta.url,
), "utf8"))["minecraft:client_entity"].description;
const assignments = new Map<string, { expression: string; index: number }>();
(player.scripts.pre_animation as string[]).forEach((line, index) => {
  const match = /^variable\.([a-z_]+)\s*=\s*(.*);$/.exec(line);
  if (match) assignments.set(match[1], { expression: match[2], index });
});

test("player override supplies the first-person arm and map inputs", () => {
  for (const [variable, slot] of [["mainhand_map_or_photo", "main_hand"], ["offhand_map_or_photo", "off_hand"]]) {
    const input = assignments.get(variable);
    assert.ok(input, variable);
    assert.match(input.expression, new RegExp("get_equipped_item_name\\('" + slot + "'\\)"));
    assert.match(input.expression, /filled_map/);
    assert.match(input.expression, /photo_item/);
  }
  const twoHanded = assignments.get("two_handed_map");
  const mainHand = assignments.get("mainhand_map_or_photo");
  assert.ok(twoHanded && mainHand && twoHanded.index > mainHand.index);
  assert.match(twoHanded.expression, /variable\.mainhand_map_or_photo/);
  assert.match(twoHanded.expression, /get_equipped_item_name\('off_hand'\) == ''/);
  assert.ok(assignments.get("first_person_item_rotation_factor"));
  assert.equal(player.animations.first_person_empty_hand, "animation.player.first_person.empty_hand");
});

test("uses the stock first-person render controller and keeps third-person shading", () => {
    const manifest = JSON.parse(readFileSync("packs/RP/render_controllers/beta_mob_shading.render_controllers.json", "utf8"));
    const controllers = manifest.render_controllers;
    assert.ok(!("controller.render.player.first_person" in controllers));
    assert.ok("controller.render.player.third_person" in controllers);
    assert.ok("controller.render.player.first_person_spectator" in controllers);
});
