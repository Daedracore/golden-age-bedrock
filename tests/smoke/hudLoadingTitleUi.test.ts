import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

it("uses only the action bar for first arrival, while retaining actual chunk progress", () => {
    const runtime = readFileSync("packs/BP/scripts/world/terrain/runtime.js", "utf8");
    const start = runtime.indexOf("async function enter(");
    const end = runtime.indexOf("function exit(", start);
    assert.ok(start >= 0 && end > start, "found the first-arrival controller");
    const entry = runtime.slice(start, end);
    assert.doesNotMatch(entry, /setTitle|updateSubtitle/, "no blank title or fallback square can be produced by arrival");
    assert.match(runtime, /WAIT_TEXT='Building your world…'/);
    assert.match(entry, /setActionBar\(firstVisit\?WAIT_TEXT\+' '\+progressLabel\+' · First visit only':progressLabel\)/);
    assert.match(entry, /progressLabel=ready\+' of '\+total\+' chunks'/);
    assert.match(entry, /runInterval\(renderProgress,10\)/);
});
