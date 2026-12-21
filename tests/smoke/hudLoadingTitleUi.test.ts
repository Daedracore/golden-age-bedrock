import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

it("hides the first-arrival placeholder title backdrop without replacing the subtitle", () => {
    const hudSource = readFileSync("packs/RP/ui/hud_screen.json", "utf8");
    const hud = JSON.parse(hudSource.split(/\r?\n/).filter(line => !line.trim().startsWith("//")).join("\n"));
    const runtime = readFileSync("packs/BP/scripts/world/terrain/runtime.js", "utf8");
    const patch = hud["hud_title_text/title_frame/title_background"];
    const binding = patch?.bindings?.find(row => row.target_property_name === "#visible");
    assert.equal(binding?.source_property_name,
        "(not (#hud_title_text_string = ' ') and not (#hud_title_text_string = ''))");
    assert.ok("hud_title_text/title_frame" in hud, "keep the existing title channel filtering");
    assert.ok(!("hud_title_text" in hud), "leave the vanilla title and subtitle layout intact");
    assert.match(runtime, /setTitle\(' ',\{subtitle:WAIT_TEXT,/);
    assert.match(runtime, /setActionBar\(progressLabel\+\(firstVisit\?' · First visit only'/);
});
