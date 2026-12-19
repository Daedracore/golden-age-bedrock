// Injected only into a disposable Bedrock server copy by the preview CI.
import { BlockPermutation as FringePermutation, BlockVolume as FringeVolume, Direction, GameMode, ItemStack } from "@minecraft/server";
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
    throw new Error("Preview never entered " + expected + "; was " + p.dimension.id +
        " at " + JSON.stringify(p.location) + "; contact=" + previewBlock(p.dimension, previewCell(p.location)) +
        "; wider leases=" + (world.getDynamicProperty(widerPortalLeaseCounter) ?? 0));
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
        if (expected.fringe) {
            const outside = { ...source.origin, z: source.origin.z - 1 };
            if (previewBlock(beta, outside) !== "minecraft:air") throw new Error("Fringe source has no clear approach");
            p.stopUsingItem();
            p.stopInteracting();
            p.teleport(previewInside(outside), { dimension: beta });
            for (let i = 0; i < 6; i++) await wait();
            if (previewBlock(beta, previewCell(p.location)) !== "minecraft:air") throw new Error("Fringe approach did not clear portal contact");
            p.teleport(previewInside(source.origin), { dimension: beta });
            for (let i = 0; i < 6; i++) await wait();
            if (previewBlock(beta, previewCell(p.location)) !== BETA_PORTAL_BLOCK) throw new Error("Fringe source did not register aperture position");
            log("NETHER FRINGE SOURCE CONTACT " + JSON.stringify(p.location));
        }
    });
    await waitPreview(p, BETA_NETHER, expected.fringe ? 900 : 460);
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


function streamFairnessSlot(x, z) {
    const rx = Math.floor(x / 16), rz = Math.floor(z / 16);
    const bit = (x - 16 * rx) * 16 + z - 16 * rz;
    return { key: "goldenrock:nether_done:" + rx + ":" + rz, index: bit >> 2, mask: 1 << (bit & 3) };
}

function streamFairnessComplete(x, z) {
    const { key, index, mask } = streamFairnessSlot(x, z);
    const raw = world.getDynamicProperty(key);
    return typeof raw === "string" && (parseInt(raw[index], 16) & mask) !== 0;
}

function streamFairnessMarkCenter({ x, z }) {
    const { key, index, mask } = streamFairnessSlot(x, z);
    const raw = world.getDynamicProperty(key) ?? "0".repeat(64);
    const flag = (parseInt(raw[index], 16) | mask).toString(16);
    world.setDynamicProperty(key, raw.slice(0, index) + flag + raw.slice(index + 1));
}

function streamFairnessNeighborCount(center) {
    let count = 0;
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
        if ((dx || dz) && streamFairnessComplete(center.x + dx, center.z + dz)) count++;
    }
    return count;
}

async function previewStreamFairness(test, host, expectation) {
    const nether = world.getDimension(BETA_NETHER);
    const guest = test.spawnSimulatedPlayer({ x: 1, y: 1, z: 0 }, "NetherStreamGuest");
    const positions = [{ x: -511.5, y: 107, z: 512.5 }, { x: 512.5, y: 107, z: -511.5 }];
    const centers = positions.map(previewChunkAt);
    const place = (player, pos, center) => {
        player.setGameMode(GameMode.Creative);
        const cell = previewCell(pos);
        previewPut(nether, { ...cell, y: cell.y - 1 }, "minecraft:obsidian");
        previewPut(nether, cell, "minecraft:air");
        previewPut(nether, { ...cell, y: cell.y + 1 }, "minecraft:air");
        streamFairnessMarkCenter(center);
        player.teleport(pos, { dimension: nether });
    };
    await previewLease(nether, centers[0], 0, () => previewLease(nether, centers[1], 0, async () => {
        if (centers.some((point) => streamFairnessNeighborCount(point) !== 0)) {
            throw new Error("Fairness fixture needs two untouched Nether frontiers");
        }
        place(host, positions[0], centers[0]);
        place(guest, positions[1], centers[1]);
        let counts = [0, 0];
        for (let ticks = 0; ticks < 850; ticks++) {
            await wait();
            if ([host, guest].some((p, i) => p.dimension.id !== BETA_NETHER ||
                Math.abs(p.location.x - positions[i].x) > 1 || Math.abs(p.location.z - positions[i].z) > 1)) {
                throw new Error("Fairness player moved or left the Nether before measurement");
            }
            counts = centers.map(streamFairnessNeighborCount);
            if (counts[0] + counts[1] >= 8) break;
        }
        if (counts[0] + counts[1] !== 8) throw new Error("Expected eight committed stream chunks: " + counts);
        const observed = counts.every((count) => count >= 3) ? "fair" : counts.includes(0) ? "starved" : "other";
        if (observed !== expectation) throw new Error("Unexpected streaming split: " + counts);
        log("NETHER STREAM FAIRNESS PASS " + JSON.stringify({ expectation, counts, centers }));
    }));
}


const widerPortalLeaseCounter = "goldenrock:test_portal_5x5_count";

async function previewPortalFringe(test, player) {
    const d = world.getDimension(BETA_NETHER);
    const source = { dimension: ID, origin: { x: -4095, y: 81, z: -4095 }, axis: "x" };
    const hint = { x: -512, y: 81, z: -512 };
    const center = previewChunkAt(hint);
    const protectedCell = { ...hint, y: 90 };
    // This disposable save deliberately leaves no standing pocket in the initial area.
    // Neighboring chunks are neither seeded with blocks nor marked ready.
    await previewLease(d, center, 1, async () => {
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
            const chunk = { x: center.x + dx, z: center.z + dz };
            const x = chunk.x * 16, z = chunk.z * 16;
            for (let y = 0; y < 128; y += 32) {
                const box = new FringeVolume({ x, y, z }, { x: x + 15, y: y + 31, z: z + 15 });
                d.fillBlocks(box, FringePermutation.resolve("minecraft:obsidian"));
                await wait();
            }
            streamFairnessMarkCenter(chunk);
        }
        previewPut(d, protectedCell, "minecraft:chest");
    });
    if ((world.getDynamicProperty(widerPortalLeaseCounter) ?? 0) !== 0) {
        throw new Error("Ordinary portal trips requested the exceptional larger lease");
    }
    log("NETHER NO EXPANSION CONTROL PASS");
    const frame = await previewRoundTrip(test, player, source, hint, "minecraft:netherrack", { fringe: true });
    if (Math.abs(frame.origin.x - hint.x) < 16 && Math.abs(frame.origin.z - hint.z) < 16) {
        throw new Error("Out-of-area test selected an inner portal");
    }
    if (world.getDynamicProperty(widerPortalLeaseCounter) !== 1) {
        throw new Error("Expected exactly one wider Nether lease for the fringe trip");
    }
    await previewLease(d, center, 0, async () => {
        if (previewBlock(d, protectedCell) !== "minecraft:chest") throw new Error("Blocked inner site was overwritten");
        if (previewBlock(d, { ...hint, y: 91 }) !== "minecraft:obsidian") throw new Error("Inner area was carved");
    });
    log("NETHER PORTAL FRINGE PASS " + JSON.stringify({ hint, frame, preservedInner: true, widerLeases: 1 }));
}

async function previewManualPortalBreak(test, player, frame) {
    const d = world.getDimension(frame.dimension);
    const near = previewChunkAt(frame.origin);
    const parts = [...previewAperture(frame)];
    await previewLease(d, near, 1, async () => {
        const mode = player.getGameMode();
        player.setGameMode(GameMode.Creative);
        try {
            const optionalCorner = previewFramePoint(frame, -1, -1);
            const mandatoryRim = previewFramePoint(frame, 0, -1);
            const stand = { ...frame.origin, x: frame.origin.x + 1 };
            player.teleport(previewInside(stand), { dimension: d });
            if (!parts.every((cell) => previewBlock(d, cell) === BETA_PORTAL_BLOCK)) {
                throw new Error("Manual break must start with all six aperture blocks");
            }
            player.breakBlock(test.relativeBlockLocation(optionalCorner), Direction.Up);
            for (let tick = 0; tick < 6; tick++) await wait();
            if (previewBlock(d, optionalCorner) !== "minecraft:air" ||
                !parts.every((cell) => previewBlock(d, cell) === BETA_PORTAL_BLOCK)) {
                throw new Error("Breaking an optional corner incorrectly collapsed the portal");
            }
            player.breakBlock(test.relativeBlockLocation(mandatoryRim), Direction.Up);
            for (let tick = 0; tick < 8; tick++) await wait();
            if (previewBlock(d, mandatoryRim) !== "minecraft:air" ||
                !parts.every((cell) => previewBlock(d, cell) === "minecraft:air") ||
                previewBlock(d, previewFramePoint(frame, 1, -1)) !== "minecraft:obsidian") {
                throw new Error("Breaking required obsidian failed to clear exactly the six portal blocks");
            }
            log("NETHER MANUAL PORTAL BREAK PASS " + JSON.stringify({ dimension: frame.dimension, removed: parts.length }));
        } finally { player.setGameMode(mode); }
    });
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
            await previewRoundTrip(test, p, { dimension: ID, origin: { x: 32, y: 81, z: 137 }, axis: "x" },
                { x: 4, y: 81, z: 17 }, "minecraft:netherrack", { reuse: first, returnFrame: source });
            await previewRoundTrip(test, p, { dimension: ID, origin: { x: 1281, y: 81, z: 249 }, axis: "z" },
                { x: 160, y: 81, z: 31 }, "minecraft:oak_planks");
            if (!portalFringeFixture) await previewManualPortalBreak(test, p,
                { dimension: ID, origin: { x: 1281, y: 81, z: 249 }, axis: "z" });
            if (portalFringeFixture) await previewPortalFringe(test, p);
            if (streamFairnessExpectation) await previewStreamFairness(test, p, streamFairnessExpectation);
            log("NETHER TEMPLATE PASS");
            test.succeed();
        } catch (error) {
            log("ERROR NETHER TEMPLATE " + String(error) + " " + error.stack);
            test.fail(String(error));
        } finally { bootstrap = false; }
    })();
}).structureName("grwalk:marker").maxTicks(4000);
