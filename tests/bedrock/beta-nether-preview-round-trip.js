// Injected only into a disposable Bedrock server copy by the preview CI.
import { Direction, GameMode, ItemStack } from "@minecraft/server";
import { BETA_PORTAL_BLOCK } from "../beta-nether/portal-controller.js";
import { frameRim } from "../beta-nether/portal-landing.js";
import { aperture as previewAperture, framePoint as previewFramePoint, litFrameAt as previewLitFrame } from "../beta-nether/portal-frame.js";
import { BETA_NETHER, portalDestinationHint } from "../beta-nether/portal-routing.js";
import { chunkAt as previewChunkAt, withWritableRegion as previewLease } from "../beta-nether/region-lease.js";

const previewBlock = (d, p) => d.getBlock(p)?.typeId;
const previewPut = (d, p, material) => d.getBlock(p).setType(material);
const previewCell = (p) => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
const previewInside = (p) => ({ x: p.x + .5, y: p.y, z: p.z + .5 });

async function waitPreview(p, expected, until = 460) {
    for (let i = 0; i < until; i++) {
        const id = p.dimension.id;
        if (id === expected) return;
        if (id === "minecraft:nether") throw new Error("Travel entered the modern Nether");
        await wait();
    }
    throw new Error("Preview never entered " + expected + "; was " + p.dimension.id);
}

function nearbyPreviewAperture(d, p) {
    const here = previewCell(p.location);
    for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
        const cell = { x: here.x + dx, y: here.y, z: here.z + dz };
        if (previewBlock(d, cell) === BETA_PORTAL_BLOCK) return cell;
    }
    throw new Error("Arrival is not beside a generated portal");
}

async function previewRoundTrip(test, p, source, goal, floorMaterial) {
    const beta = world.getDimension(ID);
    const center = previewChunkAt(source.origin);
    await previewLease(beta, center, 1, async () => {
        await prepareBetaOverworldPortalTerrain(beta, center);
        // Source fixture only. The destination must be naturally generated.
        for (let x = -2; x <= 3; x++) for (let z = -2; z <= 3; z++) {
            const { x: sx, y, z: sz } = source.origin;
            previewPut(beta, { x: sx + x, y: y - 1, z: sz + z }, floorMaterial);
            for (let h = 0; h <= 3; h++) previewPut(beta, { x: sx + x, y: y + h, z: sz + z }, "minecraft:air");
        }
        for (const cell of frameRim(source)) previewPut(beta, cell, "minecraft:obsidian");
        p.teleport(previewInside(source.origin), { dimension: beta, rotation: { x: 89, y: 0 } });
        for (let i = 0; i < 4; i++) await wait();
        const floor = previewFramePoint(source, 0, -1);
        const slot = p.selectedSlotIndex;
        p.getComponent("minecraft:inventory").container.setItem(slot, new ItemStack("minecraft:flint_and_steel"));
        p.useItemInSlotOnBlock(slot, test.relativeBlockLocation(floor), Direction.Up, { x: .5, y: 1, z: .5 });
        for (let i = 0; i < 12 && previewBlock(beta, source.origin) !== BETA_PORTAL_BLOCK; i++) await wait();
        for (const cell of previewAperture(source)) {
            if (previewBlock(beta, cell) !== BETA_PORTAL_BLOCK) throw new Error("Genuine Flint and Steel did not light this frame");
        }
    });
    await waitPreview(p, BETA_NETHER);
    const nether = p.dimension;
    const location = previewCell(p.location);
    const hint = portalDestinationHint(source).near;
    if (hint.x !== goal.x || hint.y !== goal.y || hint.z !== goal.z) throw new Error("Incorrect signed 8:1 mapping");
    if (Math.abs(location.x - goal.x) > 20 || Math.abs(location.z - goal.z) > 20) {
        throw new Error("Portal arrival not near scaled X and Z");
    }
    if (nether.getBiome(location)?.id !== "goldenrock:beta_nether_climate" ||
        previewBlock(nether, { ...location, y: 127 }) !== "minecraft:bedrock") {
        throw new Error("Wrong custom Nether biome or absent generated bedrock roof");
    }
    const floor = previewBlock(nether, { ...location, y: location.y - 1 });
    if (!["minecraft:netherrack", "minecraft:gravel", "minecraft:soul_sand"].includes(floor)) {
        throw new Error("Nether arrival must be naturally supported: " + floor);
    }
    const backThrough = nearbyPreviewAperture(nether, p);
    for (let i = 0; i < 6; i++) await wait();
    if (p.dimension.id !== BETA_NETHER) throw new Error("Portal arrival bounced");
    let replacement;
    if (source.axis === "x") {
        const old = previewLitFrame(backThrough, (cell) => previewBlock(nether, cell), BETA_PORTAL_BLOCK);
        if (!old) throw new Error("Existing Nether portal frame was not found");
        const repairOrigin = { x: old.origin.x + (old.axis === "z" ? 6 : 0),
            z: old.origin.z + (old.axis === "x" ? 6 : 0), y: old.origin.y };
        replacement = { origin: repairOrigin, dimension: BETA_NETHER, axis: old.axis };
        await previewLease(nether, previewChunkAt(old.origin), 1, async () => {
            previewPut(nether, previewFramePoint(old, -1, 0), "minecraft:air");
            // Leave the old aperture visible but positively broken; prepare a distinct fixture nearby.
            if (previewBlock(nether, old.origin) !== BETA_PORTAL_BLOCK) throw new Error("Missing orphaned aperture fixture");
            for (let x = -2; x <= 3; x++) for (let z = -2; z <= 3; z++) {
                const { x: sx, y, z: sz } = replacement.origin;
                previewPut(nether, { x: sx + x, y: y - 1, z: sz + z }, "minecraft:netherrack");
                for (let h = 0; h <= 3; h++) previewPut(nether, { x: sx + x, y: y + h, z: sz + z }, "minecraft:air");
            }
            for (const cell of frameRim(replacement)) previewPut(nether, cell, "minecraft:obsidian");
            p.teleport(previewInside(replacement.origin), { dimension: nether, rotation: { x: 89, y: 0 } });
            for (let i = 0; i < 4; i++) await wait();
            const slot = p.selectedSlotIndex;
            const floor = previewFramePoint(replacement, 0, -1);
            p.getComponent("minecraft:inventory").container.setItem(slot, new ItemStack("minecraft:flint_and_steel"));
            p.useItemInSlotOnBlock(slot, test.relativeBlockLocation(floor), Direction.Up, { x: .5, y: 1, z: .5 });
            for (let i = 0; i < 12 && previewBlock(nether, replacement.origin) !== BETA_PORTAL_BLOCK; i++) await wait();
            for (const cell of previewAperture(replacement)) {
                if (previewBlock(nether, cell) !== BETA_PORTAL_BLOCK) throw new Error("Local replacement did not light");
            }
        });
    } else p.teleport(previewInside(backThrough), { dimension: nether });
    await waitPreview(p, ID);
    const returned = previewCell(p.location);
    if (Math.abs(returned.x - source.origin.x) > 2 || Math.abs(returned.z - source.origin.z) > 2 || returned.y !== source.origin.y) {
        throw new Error("Did not return to the exact source frame");
    }
    if (replacement) {
        const { links } = JSON.parse(world.getDynamicProperty("goldenrock:beta_nether_portal_links_v1"));
        const bound = links.find((pair) => pair.overworld.origin.x === source.origin.x &&
            pair.overworld.origin.z === source.origin.z);
        if (links.length !== 1 || !bound || bound.nether.origin.x !== replacement.origin.x ||
            bound.nether.origin.z !== replacement.origin.z || bound.nether.origin.y !== replacement.origin.y) {
            throw new Error("Local repair did not persist exactly one reciprocal replacement");
        }
        log("NETHER LOCAL REPAIR PASS " + JSON.stringify({ replacement, restored: source, returned }));
    }
    log("NETHER TEMPLATE TRIP PASS " + JSON.stringify({ source, goal, location, returned, floor }));
}

register("grwalk", "nether_template", (test) => {
    bootstrap = true;
    selectSeed("1024");
    const p = test.spawnSimulatedPlayer({ x: 0, y: 1, z: 0 }, "NetherTemplateVisitor");
    p.setGameMode(GameMode.Survival);
    void (async () => {
        try {
            await previewRoundTrip(test, p, { dimension: ID, origin: { x: -129, y: 81, z: 137 }, axis: "x" },
                { x: -17, y: 81, z: 17 }, "minecraft:netherrack");
            await previewRoundTrip(test, p, { dimension: ID, origin: { x: 257, y: 81, z: 249 }, axis: "z" },
                { x: 32, y: 81, z: 31 }, "minecraft:oak_planks");
            log("NETHER TEMPLATE PASS");
            test.succeed();
        } catch (error) {
            log("ERROR NETHER TEMPLATE " + String(error) + " " + error.stack);
            test.fail(String(error));
        } finally { bootstrap = false; }
    })();
}).structureName("grwalk:marker").maxTicks(2400);