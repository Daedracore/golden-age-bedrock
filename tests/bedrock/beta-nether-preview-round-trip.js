// Injected only into a disposable Bedrock server copy by the preview CI.
import { Direction, GameMode, ItemStack } from "@minecraft/server";
import { applyNetherPopulation as previewApplyPopulation } from "../beta-nether/nether-population-bridge.js";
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
    const portalWaitStarted = system.currentTick;
    await waitPreview(p, BETA_NETHER);
    if (expected.frontier) {
        log("NETHER FIRST ARRIVAL TICKS " + JSON.stringify({ mode: livePopulationMode, ticks: system.currentTick - portalWaitStarted }));
    }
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
    if (expected.frontier) {
        backThrough = await repairPreviewPortal(test, p, nether, backThrough);
        if (livePopulationMode === "enabled") {
            p.teleport(previewInside(location), { dimension: nether });
            await previewNaturalPopulation(p, nether);
        }
    }
    const reverseEntry = previewInside(backThrough);
    p.teleport(reverseEntry, { dimension: nether });
    await waitPreview(p, ID);
    const returned = previewCell(p.location);
    const target = { x: Math.floor(reverseEntry.x * 8), y: reverseEntry.y, z: Math.floor(reverseEntry.z * 8) };
    const score = (frame) => Math.min(...[...previewAperture(frame)].map((cell) =>
        (cell.x - target.x) ** 2 + (cell.y - target.y) ** 2 + (cell.z - target.z) ** 2
    ));
    const expectedReturn = [...(expected.returnOptions ?? [source])].sort((a, b) => score(a) - score(b))[0].origin;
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

async function previewDecorationSample(d, duration, elapsed = 0) {
    const evidence = globalThis.goldenrockNativePopulationEvidence;
    for (let tick = 0; tick < duration; tick++) await wait();
    const ticks = elapsed + duration;
    const counts = {};
    const surviving = {};
    for (const feature of evidence) {
        counts[feature.kind] = (counts[feature.kind] ?? 0) + 1;
        if (!["fire", "brown_mushroom", "red_mushroom"].includes(feature.kind)) continue;
        if (previewBlock(d, feature) === "minecraft:" + feature.kind) {
            surviving[feature.kind] = (surviving[feature.kind] ?? 0) + 1;
        }
    }
    log("NETHER NATURAL DECORATION SAMPLE " + JSON.stringify({ seed: censusSeed, ticks, counts, surviving }));
}

async function previewNaturalPopulation(player, d) {
    if (censusSeed !== "1024") {
        await previewDecorationSample(d, 410);
        return;
    }
    const evidence = globalThis.goldenrockNativePopulationEvidence;
    const lightAt = (p) => {
        try { return d.getBlock(p)?.getLightLevel() ?? 0; }
        catch { return 0; }
    };
    const lava = (p) => ["minecraft:lava", "minecraft:flowing_lava"].includes(previewBlock(d, p));
    const around = (p) => [
        { ...p, y: p.y - 1 }, { ...p, x: p.x + 1 }, { ...p, x: p.x - 1 },
        { ...p, z: p.z + 1 }, { ...p, z: p.z - 1 },
    ];
    // No manufactured terrain or source at these locations: these are runtime
    // writes belonging to the normal fresh chunks streamed around the traveller.
    for (let ticks = 0; ticks < 750; ticks++) {
        await wait();
        if (ticks % 10 !== 0) continue;
        const glow = evidence.find((p) => p.kind === "glowstone" && around(p).some((q) =>
            previewBlock(d, q) === "minecraft:air" && lightAt(q) > 0));
        const spring = evidence.find((p) => p.kind === "spring" && p.y > 31 && lava(p) && around(p).some(lava));
        if (glow && spring) {
            const foot = previewCell(player.location);
            if (player.dimension.id !== BETA_NETHER || lava(foot) ||
                previewBlock(d, { ...foot, y: 127 }) !== "minecraft:bedrock") {
                throw new Error("Native population interfered with the traveller or roof");
            }
            log("NETHER NATURAL POPULATION PASS " + JSON.stringify({ glow, spring, ticks, placements: evidence.length }));
            await previewDecorationSample(d, 240, ticks);
            return;
        }
    }
    throw new Error("No naturally placed upper flow and light in allotted time; observed " +
        JSON.stringify(evidence.reduce((counts, p) => ({ ...counts, [p.kind]: (counts[p.kind] ?? 0) + 1 }), {})));
}

async function previewNetherPopulation() {
    const d = world.getDimension(BETA_NETHER);
    const spring = { x: -503, y: 80, z: 521, kind: "spring", replaces: "air" };
    const glow = { ...spring, x: -510, kind: "glowstone" };
    const edited = { ...glow, z: 522 };
    const sentinel = { ...glow, z: 523 };
    const openBelow = { ...spring, y: 79 };
    await previewLease(d, previewChunkAt(spring), 0, async () => {
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) {
            previewPut(d, { x: spring.x + dx, y: spring.y + dy, z: spring.z + dz }, "minecraft:netherrack");
        }
        // Close the lamp box: total light in an open void is already dominated by skylight.
        for (let x = -511; x <= -508; x++) for (let z = 520; z <= 524; z++) {
            for (let y = 79; y <= 81; y++) {
                if (x === -511 || x === -508 || z === 520 || z === 524 || y === 79 || y === 81) {
                    previewPut(d, { x, y, z }, "minecraft:netherrack");
                }
            }
        }
        previewPut(d, sentinel, "minecraft:chest");
        const glowProbe = { ...glow, x: glow.x + 1 };
        for (let tick = 0; tick < 8; tick++) await wait();
        const oldLight = d.getBlock(glowProbe).getLightLevel();
        if (d.getBlock(glowProbe).getSkyLightLevel() !== 0 || oldLight !== 0) {
            throw new Error("Covered light probe must start dark: " + oldLight);
        }
        await previewApplyPopulation(d, [spring, glow, edited, sentinel], (p) => p === edited);
        const lava = (p) => ["minecraft:lava", "minecraft:flowing_lava"].includes(previewBlock(d, p));
        for (let tick = 0; tick < 40 && !lava(openBelow); tick++) await wait();
        if (!lava(spring) || !lava(openBelow)) throw new Error("Upper lava spring did not produce native downward flow");
        for (let tick = 0; tick < 12 && d.getBlock(glowProbe).getLightLevel() <= oldLight; tick++) await wait();
        const newLight = d.getBlock(glowProbe).getLightLevel();
        if (previewBlock(d, glow) !== "minecraft:glowstone" || newLight <= oldLight) {
            throw new Error("Glowstone failed to light nearby air: " + oldLight + " -> " + newLight);
        }
        if (previewBlock(d, edited) !== "minecraft:air" || previewBlock(d, sentinel) !== "minecraft:chest") {
            throw new Error("Population overwrote recorded edits");
        }
        log("NETHER POPULATION NATIVE PASS " + JSON.stringify({ springHeight: spring.y, flow: true, glowLight: d.getBlock(glowProbe).getLightLevel(), editsPreserved: true }));
    });
}

async function previewNetherFire() {
    const d = world.getDimension(BETA_NETHER);
    const fire = { x: -503, y: 100, z: 521, kind: "fire", replaces: "air" };
    const edited = { ...fire, x: -504 };
    const changedFloor = { ...fire, x: -502 };
    const probe = { ...fire, z: 522 };
    await previewLease(d, previewChunkAt(fire), 0, async () => {
        for (let x = -505; x <= -501; x++) for (let z = 519; z <= 523; z++) {
            for (let y = 99; y <= 102; y++) {
                if (x === -505 || x === -501 || z === 519 || z === 523 || y === 99 || y === 102) {
                    previewPut(d, { x, y, z }, "minecraft:netherrack");
                }
            }
        }
        previewPut(d, { ...changedFloor, y: 99 }, "minecraft:blackstone");
        for (let tick = 0; tick < 8; tick++) await wait();
        if (d.getBlock(probe).getSkyLightLevel() !== 0 || d.getBlock(probe).getLightLevel() !== 0) {
            throw new Error("Covered fire control must start at zero light");
        }
        await previewApplyPopulation(d, [fire, edited, changedFloor], (p) => p === edited);
        for (let tick = 0; tick < 20; tick++) await wait();
        const light = d.getBlock(probe).getLightLevel();
        if (previewBlock(d, fire) !== "minecraft:fire" || light <= 0 ||
            previewBlock(d, edited) !== "minecraft:air" || previewBlock(d, changedFloor) !== "minecraft:air") {
            throw new Error("Fire did not persist/light correctly or crossed the edit/support guard");
        }
        log("NETHER CLASSIC FIRE PASS " + JSON.stringify({ light, editsPreserved: true }));
    });
}

async function previewNetherMushrooms() {
    const d = world.getDimension(BETA_NETHER);
    const brown = { x: -510, y: 110, z: 519, kind: "brown_mushroom", replaces: "air" };
    const red = { ...brown, z: 522, kind: "red_mushroom" };
    const edited = { ...brown, x: -509, z: 520 };
    const wrongFloor = { ...red, x: -508, z: 522 };
    const bright = { ...red, x: -500, z: 520 };
    await previewLease(d, previewChunkAt(brown), 0, async () => {
        for (let x = -511; x <= -498; x++) for (let z = 518; z <= 523; z++) {
            for (let y = 109; y <= 112; y++) {
                if (x === -511 || x === -498 || z === 518 || z === 523 || y === 109 || y === 112) {
                    previewPut(d, { x, y, z }, "minecraft:netherrack");
                }
            }
        }
        previewPut(d, { ...wrongFloor, y: 109 }, "minecraft:blackstone");
        previewPut(d, { ...bright, x: -499 }, "minecraft:glowstone");
        const lightAt = (p) => d.getBlock(p).getLightLevel();
        for (let tick = 0; tick < 20 && (lightAt(bright) < 13 || d.getBlock(brown).getSkyLightLevel() !== 0); tick++) await wait();
        const dim = lightAt(brown);
        const illuminated = lightAt(bright);
        if (dim >= 13 || lightAt(red) >= 13 || illuminated < 13 || d.getBlock(brown).getSkyLightLevel() !== 0) {
            throw new Error("Covered mushroom controls did not establish distinct light levels: " + dim + "/" + illuminated);
        }
        await previewApplyPopulation(d, [brown, red, edited, wrongFloor, bright], (p) => p === edited);
        for (let tick = 0; tick < 30; tick++) await wait();
        const observed = [brown, red, edited, wrongFloor, bright].map((p) => previewBlock(d, p));
        const expected = ["minecraft:brown_mushroom", "minecraft:red_mushroom", "minecraft:air", "minecraft:air", "minecraft:air"];
        if (!expected.every((id, i) => observed[i] === id)) {
            throw new Error("Mushrooms did not persist or crossed the light/edit/support guard: " + observed.join(","));
        }
        log("NETHER CLASSIC MUSHROOMS PASS " + JSON.stringify({ dim, illuminated, observed }));
    });
}

async function examinePreviewWaterPaths(test, player, frame) {
    const trials = ["air-above-floor", "slab-above-floor", "slab-under-solid"];
    const results = [];
    for (const dimensionId of ["minecraft:overworld", BETA_NETHER]) {
        const d = world.getDimension(dimensionId);
        const x = Math.floor(frame.origin.x / 16) * 16 + 6;
        const z = Math.floor(frame.origin.z / 16) * 16 + 6;
        const y = dimensionId === BETA_NETHER ? 114 : 155;
        await previewLease(d, previewChunkAt({ x, z }), 0, async () => {
            const inventory = player.getComponent("minecraft:inventory").container;
            for (const [i, trial] of trials.entries()) {
                const at = { x: x + i * 2, y, z };
                const above = { ...at, y: y + 1 };
                const stand = { ...at, z: z + 2, y: y + 1 };
                for (const side of [-1, 0, 1, 2, 3]) {
                    previewPut(d, { ...at, z: z + side }, "minecraft:stone");
                    previewPut(d, { ...above, z: z + side }, "minecraft:air");
                    previewPut(d, { ...above, y: y + 2, z: z + side }, "minecraft:air");
                }
                if (trial === "slab-above-floor") previewPut(d, above, "minecraft:oak_slab");
                if (trial === "slab-under-solid") {
                    previewPut(d, at, "minecraft:oak_slab");
                    previewPut(d, above, "minecraft:stone");
                }
                player.teleport(previewInside(stand), { dimension: d, rotation: { x: 45, y: 180 } });
                player.stopUsingItem();
                player.stopInteracting();
                for (let tick = 0; tick < 24; tick++) await wait();
                player.selectedSlotIndex = 0;
                inventory.setItem(0, new ItemStack("minecraft:water_bucket"));
                const used = player.useItemInSlotOnBlock(0, test.relativeBlockLocation(at), Direction.Up, { x: .5, y: 1, z: .5 });
                for (let tick = 0; tick < 20; tick++) await wait();
                const observe = (position) => {
                    const block = d.getBlock(position);
                    return { type: block.typeId, waterlogged: block.isWaterlogged };
                };
                results.push({ dimensionId, trial, used, slot: inventory.getItem(0)?.typeId,
                    playerDimension: player.dimension.id, clicked: observe(at), adjacent: observe(above) });
            }
        });
    }
    const native = results.slice(0, trials.length);
    const nether = results.slice(trials.length);
    const usable = (row) => row.used && row.slot === "minecraft:bucket" && row.playerDimension === row.dimensionId;
    if (results.length !== trials.length * 2 || !results.every(usable) ||
        native[0].adjacent.type !== "minecraft:water" ||
        !native[1].adjacent.waterlogged || !native[2].clicked.waterlogged) {
        throw new Error("Native water bucket controls were not valid: " + JSON.stringify(results));
    }
    if (nether[0].adjacent.type !== "minecraft:air" ||
        nether[1].adjacent.type !== "minecraft:oak_slab" || nether[1].adjacent.waterlogged ||
        nether[2].clicked.type !== "minecraft:oak_slab" || nether[2].clicked.waterlogged) {
        throw new Error("Water persisted or destroyed a slab in the Beta Nether: " + JSON.stringify(results));
    }
    log("NETHER BUCKET COVERAGE PASS " + JSON.stringify(results));
}

async function examineEmptyHandBed(test, player, frame) {
    const inventory = player.getComponent("minecraft:inventory").container;
    const events = [];
    const explosions = [];
    const listen = world.beforeEvents.playerInteractWithBlock.subscribe((e) => {
        if (e.player.id === player.id && e.block.typeId === "minecraft:bed") {
            events.push({ cancelled: e.cancel, held: e.itemStack?.typeId ?? null, dimension: e.block.dimension.id });
        }
    });
    const listenExplosion = world.afterEvents.explosion.subscribe((e) => explosions.push(e.dimension.id));
    try {
        const d = world.getDimension(BETA_NETHER);
        const over = world.getDimension("minecraft:overworld");
        const savedSpawn = player.getSpawnPoint();
        const stableSpawn = { x: 1, y: 150, z: 1, dimension: over };
        const bed = (p) => previewBlock(d, p) === "minecraft:bed";
        const x = Math.floor(frame.origin.x / 16) * 16 + 6;
        const z = Math.floor(frame.origin.z / 16) * 16 + 6;
        const y = 100;
        const origin = { x, y, z };
        const rows = [];
        await previewLease(d, previewChunkAt(origin), 0, async () => {
            player.addEffect("resistance", 500, { amplifier: 4, showParticles: false });
            for (const mode of ["raycast-empty", "block-empty", "held-control"]) {
                for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
                    const p = { x: x + dx, y, z: z + dz };
                    previewPut(d, { ...p, y: y - 1 }, "minecraft:stone");
                    for (let dy = 0; dy < 3; dy++) previewPut(d, { ...p, y: y + dy }, "minecraft:air");
                }
                player.setSpawnPoint(stableSpawn);
                player.teleport(previewInside(origin), { dimension: d, rotation: { x: 30, y: 180 } });
                player.stopUsingItem();
                player.stopInteracting();
                for (let tick = 0; tick < 24; tick++) await wait();
                player.selectedSlotIndex = 0;
                inventory.setItem(0, new ItemStack("minecraft:bed"));
                const usedToPlace = player.useItemInSlotOnBlock(0,
                    test.relativeBlockLocation({ ...origin, y: y - 1 }), Direction.Up, { x: .5, y: 1, z: .5 });
                for (let tick = 0; tick < 6; tick++) await wait();
                const pair = [origin, ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => ({ x: x + dx, y, z: z + dz }))].filter(bed);
                if (!usedToPlace || pair.length !== 2) throw new Error("Empty-hand probe could not place a real bed: " + mode);
                const at = pair[0];
                player.teleport({ x: at.x + .5, y: y + 1, z: at.z + .5 }, { dimension: d, rotation: { x: 89, y: 0 } });
                player.stopUsingItem();
                player.stopInteracting();
                for (let tick = 0; tick < 24; tick++) await wait();
                inventory.setItem(0, mode === "held-control" ? new ItemStack("minecraft:stick") : undefined);
                const before = events.length;
                const priorExplosions = explosions.length;
                const relative = test.relativeBlockLocation(at);
                const held = inventory.getItem(0)?.typeId ?? null;
                let rayTarget;
                if (mode === "raycast-empty") {
                    const foot = { x: at.x + .5, y, z: at.z + (bed({ ...at, z: at.z + 1 }) ? -1.5 : 2.5) };
                    player.teleport(foot, { dimension: d });
                    await wait();
                    const eye = player.getHeadLocation();
                    const target = { x: at.x + .5, y: y + .3, z: at.z + .5 };
                    const dx = target.x - eye.x, dy = target.y - eye.y, dz = target.z - eye.z;
                    const rotation = { x: Math.atan2(-dy, Math.hypot(dx, dz)) * 180 / Math.PI,
                        y: Math.atan2(-dx, dz) * 180 / Math.PI };
                    player.setRotation(rotation);
                    const hit = player.getBlockFromViewDirection({ maxDistance: 5 });
                    rayTarget = hit ? { type: hit.block.typeId, at: hit.block.location, rotation: player.getRotation() } : null;
                }
                const used = mode === "raycast-empty" ? player.interact() : mode === "block-empty" ?
                    player.interactWithBlock(relative, Direction.Up) :
                    player.useItemInSlotOnBlock(0, relative, Direction.Up, { x: .5, y: .5, z: .5 });
                for (let tick = 0; tick < 12; tick++) await wait();
                const s = player.getSpawnPoint();
                rows.push({ mode, held, used, rayTarget, events: events.slice(before),
                    explosions: explosions.slice(priorExplosions),
                    bedRemaining: pair.filter(bed).length,
                    spawnUnchanged: s?.dimension.id === over.id && s.x === stableSpawn.x && s.y === stableSpawn.y && s.z === stableSpawn.z });
            }
        });
        if (savedSpawn) player.setSpawnPoint(savedSpawn);
        log("NETHER BED INPUT DIAGNOSTIC " + JSON.stringify(rows));
    } finally {
        world.beforeEvents.playerInteractWithBlock.unsubscribe(listen);
        world.afterEvents.explosion.unsubscribe(listenExplosion);
    }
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
            const stands = [...previewAperture(frame)].filter((cell) => cell.y === frame.origin.y)
                .flatMap((cell) => [-1, 1].map((side) => ({
                    x: cell.x + (frame.axis === "z" ? side : 0), y: cell.y,
                    z: cell.z + (frame.axis === "x" ? side : 0),
                })));
            const stand = stands.find((cell) =>
                previewBlock(d, cell) === "minecraft:air" &&
                previewBlock(d, { ...cell, y: cell.y + 1 }) === "minecraft:air");
            if (!stand) throw new Error("No clear adjacent cell for manual portal break");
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
    selectSeed(censusSeed);
    globalThis.goldenrockNativePopulationEvidence = [];
    const p = test.spawnSimulatedPlayer({ x: 0, y: 1, z: 0 }, "NetherTemplateVisitor");
    p.setGameMode(GameMode.Survival);
    void (async () => {
        try {
            const source = { dimension: ID, origin: { x: -129, y: 81, z: 137 }, axis: "x" };
            const first = await previewRoundTrip(test, p, source,
                { x: -17, y: 81, z: 17 }, "minecraft:netherrack", { frontier: true });
            const nearby = { dimension: ID, origin: { x: 32, y: 81, z: 137 }, axis: "x" };
            await previewRoundTrip(test, p, nearby,
                { x: 4, y: 81, z: 17 }, "minecraft:netherrack", { reuse: first, returnOptions: [source, nearby] });
            await previewRoundTrip(test, p, { dimension: ID, origin: { x: 1281, y: 81, z: 249 }, axis: "z" },
                { x: 160, y: 81, z: 31 }, "minecraft:oak_planks");
            await previewNetherPopulation();
            await previewNetherFire();
            await previewNetherMushrooms();
            await examinePreviewWaterPaths(test, p, first);
            await examineEmptyHandBed(test, p, first);
            await previewManualPortalBreak(test, p,
                { dimension: ID, origin: { x: 1281, y: 81, z: 249 }, axis: "z" });
            await previewManualPortalBreak(test, p, { ...first, dimension: BETA_NETHER });
            if (streamFairnessExpectation) await previewStreamFairness(test, p, streamFairnessExpectation);
            log("NETHER TEMPLATE PASS");
            test.succeed();
        } catch (error) {
            log("ERROR NETHER TEMPLATE " + String(error) + " " + error.stack);
            test.fail(String(error));
        } finally { bootstrap = false; }
    })();
}).structureName("grwalk:marker").maxTicks(4600);
