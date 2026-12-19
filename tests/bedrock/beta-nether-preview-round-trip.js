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

async function repairPreviewPortal(test, player, d, center) {
    const originCell = nearbyPreviewAperture(d, player);
    const frame = previewLitFrame(originCell, (position) => previewBlock(d, position), BETA_PORTAL_BLOCK);
    if (!frame) throw new Error("Blast test needs an intact destination frame");
    const cells = [...previewAperture(frame)];
    const remnant = d.getBlock(cells[0]).permutation;
    player.addEffect("resistance", 240, { amplifier: 4, showParticles: false });
    let struck = false;
    const control = world.beforeEvents.explosion.subscribe((event) => {
        if (event.dimension.id !== BETA_NETHER) return;
        const before = event.getImpactedBlocks().filter((block) => block.typeId === BETA_PORTAL_BLOCK);
        if (before.length === 0) return;
        event.setImpactedBlocks([before[0]]);
        struck = true;
    });
    try {
        d.createExplosion({ x: center.x + .5, y: center.y + .5, z: center.z + .5 }, 4,
            { breaksBlocks: true, causesFire: false });
        for (let i = 0; i < 10; i++) await wait();
    } finally { world.beforeEvents.explosion.unsubscribe(control); }
    if (!struck || cells.some((cell) => previewBlock(d, cell) === BETA_PORTAL_BLOCK)) {
        throw new Error("A partial native blast left portal remnants");
    }
    // Restore one stale cell like the previous retail build left behind.
    d.getBlock(cells[0]).setPermutation(remnant);
    player.teleport(previewInside(frame.origin), { dimension: d, rotation: { x: 89, y: 0 } });
    player.stopUsingItem();
    player.stopInteracting();
    for (let i = 0; i < 24; i++) await wait();
    const floor = previewFramePoint(frame, 0, -1);
    const slot = player.selectedSlotIndex;
    player.getComponent("minecraft:inventory").container.setItem(slot, new ItemStack("minecraft:flint_and_steel"));
    player.useItemInSlotOnBlock(slot, test.relativeBlockLocation(floor), Direction.Up, { x: .5, y: 1, z: .5 });
    for (let i = 0; i < 12; i++) await wait();
    if (!cells.every((cell) => previewBlock(d, cell) === BETA_PORTAL_BLOCK)) {
        throw new Error("Flint and Steel could not repair a single leftover portal cell");
    }
    log("NETHER PORTAL REPAIR PASS " + JSON.stringify({ frame, clearedRemnants: true, restoredCells: 6 }));
    return frame.origin;
}

async function previewRoundTrip(test, p, source, goal, floorMaterial, expected = {}) {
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
    if (!expected.reuse && (Math.abs(location.x - goal.x) > 20 || Math.abs(location.z - goal.z) > 20)) {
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
    let backThrough = nearbyPreviewAperture(nether, p);
    const destination = previewLitFrame(backThrough, (position) => previewBlock(nether, position), BETA_PORTAL_BLOCK);
    if (!destination) throw new Error("Could not identify the actual destination frame");
    if (expected.reuse) {
        if (JSON.stringify(destination) !== JSON.stringify(expected.reuse)) {
            throw new Error("A nearby source generated a duplicate instead of reusing its destination");
        }
        log("NETHER PORTAL SHARED DESTINATION PASS " + JSON.stringify({ source, goal, destination }));
    }
    for (let i = 0; i < 6; i++) await wait();
    if (p.dimension.id !== BETA_NETHER) throw new Error("Portal arrival bounced");
    if (expected.frontier) {
        // Force one attempted step far beyond the generated area while the void
        // chunk is writable. The controller must return Survival players to dry
        // ground, not silently succeed because an unloaded teleport never ran.
        const ahead = { x: location.x + 160.5, y: location.y, z: location.z + .5 };
        await previewLease(nether, previewChunkAt(ahead), 0, async () => {
            if (previewBlock(nether, { ...ahead, y: 127 }) !== "minecraft:air") {
                throw new Error("Frontier fixture needs unfinished void");
            }
            if (!p.tryTeleport(ahead, { dimension: nether, checkForBlocks: true }) ||
                Math.abs(p.location.x - ahead.x) > 1) throw new Error("Frontier fixture did not reach the void");
            const crossing = system.currentTick;
            let returnedAfterTicks;
            for (let tick = 0; tick < 6; tick++) {
                await wait();
                if (Math.abs(p.location.x - location.x) < 2) {
                    returnedAfterTicks = system.currentTick - crossing;
                    break;
                }
            }
            const returnedToDry = previewCell(p.location);
            if (p.dimension.id !== BETA_NETHER ||
                Math.abs(returnedToDry.x - location.x) > 1 || Math.abs(returnedToDry.z - location.z) > 1 ||
                returnedToDry.y < location.y - 1) throw new Error("Survival crossed the unfinished Nether frontier");
            log("NETHER FRONTIER PASS " + JSON.stringify({ started: ahead, dry: returnedToDry, returnedAfterTicks }));
        });
    }
    if (expected.frontier) backThrough = await repairPreviewPortal(test, p, nether, backThrough);
    p.teleport(previewInside(backThrough), { dimension: nether });
    await waitPreview(p, ID);
    const returned = previewCell(p.location);
    const expectedReturn = expected.returnFrame?.origin ?? source.origin;
    if (Math.abs(returned.x - expectedReturn.x) > 2 || Math.abs(returned.z - expectedReturn.z) > 2 || returned.y !== expectedReturn.y) {
        throw new Error("Did not return to the exact source frame");
    }
    log("NETHER TEMPLATE TRIP PASS " + JSON.stringify({ source, goal, location, destination, returned, floor }));
    return destination;
}

register("grwalk", "nether_template", (test) => {
    bootstrap = true;
    selectSeed("1024");
    const p = test.spawnSimulatedPlayer({ x: 0, y: 1, z: 0 }, "NetherTemplateVisitor");
    p.setGameMode(GameMode.Survival);
    void (async () => {
        try {
            const source = { dimension: ID, origin: { x: -129, y: 81, z: 137 }, axis: "x" };
            const first = await previewRoundTrip(test, p, source,
                { x: -17, y: 81, z: 17 }, "minecraft:netherrack", { frontier: true });
            const second = { dimension: ID, origin: { x: 32, y: 81, z: 137 }, axis: "x" };
            await previewRoundTrip(test, p, second,
                { x: 4, y: 81, z: 17 }, "minecraft:netherrack", { reuse: first, returnFrame: source });
            world.setDynamicProperty("grprobe:nether_catalog_reopen", JSON.stringify({ second, first, source }));
            await previewRoundTrip(test, p, { dimension: ID, origin: { x: 1281, y: 81, z: 249 }, axis: "z" },
                { x: 160, y: 81, z: 31 }, "minecraft:oak_planks");
            log("NETHER TEMPLATE PASS");
            test.succeed();
        } catch (error) {
            log("ERROR NETHER TEMPLATE " + String(error) + " " + error.stack);
            test.fail(String(error));
        } finally { bootstrap = false; }
    })();
}).structureName("grwalk:marker").maxTicks(3000);

register("grwalk", "nether_catalog_reopen", (test) => {
    bootstrap = true;
    const p = test.spawnSimulatedPlayer({ x: 0, y: 1, z: 0 }, "NetherCatalogReopenedVisitor");
    p.setGameMode(GameMode.Survival);
    void (async () => {
        try {
            const { second, first, source } = JSON.parse(world.getDynamicProperty("grprobe:nether_catalog_reopen"));
            if (selectedBetaTerrainSeed()?.toString() !== "1024") throw new Error("Saved Beta seed was not restored");
            const beta = world.getDimension(ID);
            await previewLease(beta, previewChunkAt(second.origin), 1, async () => {
                for (const point of previewAperture(second)) {
                    if (previewBlock(beta, point) !== BETA_PORTAL_BLOCK) {
                        throw new Error("Originally unpaired second entrance was not saved");
                    }
                }
                p.teleport(previewInside(second.origin), { dimension: beta });
            });
            await waitPreview(p, BETA_NETHER);
            const nether = p.dimension;
            const cell = nearbyPreviewAperture(nether, p);
            const actual = previewLitFrame(cell, (position) => previewBlock(nether, position), BETA_PORTAL_BLOCK);
            if (JSON.stringify(actual) !== JSON.stringify(first)) {
                throw new Error("Reopened save built an alternative instead of reusing the shared frame");
            }
            for (let i = 0; i < 6; i++) await wait();
            p.teleport(previewInside(cell), { dimension: nether });
            await waitPreview(p, ID);
            const back = previewCell(p.location);
            if (Math.abs(back.x - source.origin.x) > 2 ||
                Math.abs(back.z - source.origin.z) > 2 || back.y !== source.origin.y) {
                throw new Error("Reopened portal chose a different Overworld return");
            }
            log("NETHER CATALOG REOPEN PASS " + JSON.stringify({ second, actual, back }));
            test.succeed();
        } catch (error) {
            log("ERROR NETHER CATALOG REOPEN " + String(error) + " " + error.stack);
            test.fail(String(error));
        } finally { bootstrap = false; }
    })();
}).structureName("grwalk:marker").maxTicks(1100);
