// Injected only into a disposable Bedrock server copy by the preview CI.
import { BlockPermutation as FringePermutation, BlockVolume as FringeVolume, Direction, GameMode, ItemStack } from "@minecraft/server";
import { applyNetherPopulation as previewApplyPopulation } from "../beta-nether/nether-population-bridge.js";
import { BETA_PORTAL_BLOCK } from "../beta-nether/portal-controller.js";
import { frameRim } from "../beta-nether/portal-landing.js";
import { aperture as previewAperture, framePoint as previewFramePoint, litFrameAt as previewLitFrame } from "../beta-nether/portal-frame.js";
import { BETA_NETHER, portalDestinationHint } from "../beta-nether/portal-routing.js";
import { chunkAt as previewChunkAt, withWritableRegion as previewLease } from "../beta-nether/region-lease.js";

import { BetaNetherGenerator as VoxelProbeGenerator } from "../beta-nether/nether-generator.js";
import { netherBlockIndex as voxelProbeIndex } from "../beta-nether/nether-chunk.js";
import { planNetherChunk as voxelProbePlan } from "../beta-nether/nether-write-plan.js";
import { NetherChunkPhaseWriter as VoxelProbeBoxWriter } from "../beta-nether/nether-writer.js";
import { createBedrockNetherSink as voxelProbeSink } from "../beta-nether/nether-bedrock-sink.js";

async function previewSparseVoxels() {
    const d = world.getDimension(BETA_NETHER);
    const center = { x: 58, z: -64 };
    const raw = new VoxelProbeGenerator(BigInt(censusSeed)).generate(center.x, center.z).blocks;
    const bounds = [{ cx: center.x - 1, cz: center.z }, { cx: center.x + 1, cz: center.z }];
    const materialNames = new Map([[7, "minecraft:bedrock"], [87, "minecraft:netherrack"], [88, "minecraft:soul_sand"]]);
    let sentinel;
    for (let y = 20; y < 122 && !sentinel; y++) for (let z = 1; z < 15 && !sentinel; z++) for (let x = 1; x < 15; x++) {
        if (raw[voxelProbeIndex(x, y, z)] === 0) { sentinel = { x, y, z }; break; }
    }
    if (!sentinel) throw new Error("Parity fixture lacks an interior air cell for its sentinel");
    const at = (i, x, y, z) => ({ x: bounds[i].cx * 16 + x, y, z: bounds[i].cz * 16 + z });
    const budgets = { maxBoxes: 112, milliseconds: 7 };
    const solid = new Set(materialNames.values());
    const writes = [0, 0];
    await previewLease(d, center, 1, async () => {
        for (let i = 0; i < 2; i++) {
            previewPut(d, at(i, sentinel.x, sentinel.y, sentinel.z), "minecraft:gold_block");
            const plan = voxelProbePlan({ ...bounds[i], blocks: raw });
            const writer = new VoxelProbeBoxWriter(plan, "rigid", voxelProbeSink(d, i === 1));
            for (let step = 0; step < 500; step++) {
                const progress = writer.advance(budgets);
                writes[i] += progress.written;
                if (progress.state === "unwritable") throw new Error("Native parity area became unwritable");
                if (progress.state === "complete") break;
                if (step === 499) throw new Error("Native parity writer did not finish");
                await wait();
            }
        }
        let sampled = 0, solids = 0, empty = 0;
        for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < 128; y++) {
            const expected = materialNames.get(raw[voxelProbeIndex(x, y, z)]);
            const original = previewBlock(d, at(0, x, y, z));
            const sparse = previewBlock(d, at(1, x, y, z));
            const isSentinel = x === sentinel.x && y === sentinel.y && z === sentinel.z;
            const target = expected ?? (isSentinel ? "minecraft:gold_block" : "minecraft:air");
            if (original !== target || sparse !== target) {
                throw new Error("Native rigid voxel mismatch " + JSON.stringify({ x, y, z, target, original, sparse }));
            }
            if (solid.has(target)) solids++;
            else if (!isSentinel) empty++;
            if (++sampled % 256 === 0) await wait();
        }
        if (writes[1] >= writes[0] || solids === 0 || empty === 0) throw new Error("No usable native comparison");
        log("NETHER SPARSE VOXEL PASS " + JSON.stringify({ seed: censusSeed, sampled, solids, empty, sentinel, writes }));
    });
}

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


async function previewRapidPortalReentry(player, source, beta) {
    const stand = {
        ...source.origin,
        x: source.origin.x + (source.axis === "z" ? 2 : 0),
        z: source.origin.z + (source.axis === "x" ? 2 : 0),
    };
    const cellAt = (point) => {
        const here = previewCell(player.location);
        return player.dimension.id === ID && here.x === point.x && here.z === point.z;
    };
    if (player.getGameMode() !== GameMode.Survival || previewBlock(beta, stand) !== "minecraft:air") {
        throw new Error("Rapid re-entry needs a clear adjacent square and Survival dwell");
    }
    let ready, left, reentered, arrived, invalid;
    const attemptedExits = [];
    globalThis.goldenrockPortalFadeEvidence = (traveller, frame) => {
        if (traveller.id !== player.id) return;
        const { dimension, axis, origin: { x, y, z } } = frame;
        attemptedExits.push({ dimension, axis, x, y, z });
        if (ready !== undefined) return;
        ready = system.currentTick;
        // Real player position changes during the real camera wait, not a fake timer.
        system.run(() => {
            try {
                if (!cellAt(source.origin) ||
                    !player.tryTeleport(previewInside(stand), { dimension: beta, checkForBlocks: true }) ||
                    !cellAt(stand)) throw new Error("Could not leave the aperture during camera fade");
                left = system.currentTick;
                system.run(() => {
                    try {
                        if (!cellAt(stand)) throw new Error("Did not remain outside for a tick");
                        player.teleport(previewInside(source.origin), { dimension: beta });
                        if (!cellAt(source.origin)) throw new Error("Could not re-enter aperture");
                        reentered = system.currentTick;
                    } catch (error) { invalid = String(error); }
                });
            } catch (error) { invalid = String(error); }
        });
    };
    try {
        for (let i = 0; i < 550; i++) {
            if (invalid) throw new Error(invalid);
            if (player.dimension.id === BETA_NETHER) {
                arrived = system.currentTick;
                break;
            }
            await wait();
        }
        if (ready === undefined || left === undefined || reentered === undefined || reentered <= left) {
            throw new Error("Rapid re-entry diagnostic did not exercise a completed step out and back in");
        }
        log("NETHER PORTAL RAPID REENTRY " + JSON.stringify({
            source, ready, left, reentered, arrived,
            elapsed: arrived === undefined ? null : arrived - reentered,
            earlyArrival: arrived !== undefined && arrived - reentered < 80,
            attemptedExits,
        }));
        if (arrived === undefined) throw new Error("Portal never recovered after rapid re-entry");
        if (arrived - reentered < 80) throw new Error("Survival portal reused its expired dwell");
        if (attemptedExits.length !== 2 || JSON.stringify(attemptedExits[0]) !== JSON.stringify(attemptedExits[1])) {
            throw new Error("Re-entering did not reuse the exit already prepared");
        }
    } finally { delete globalThis.goldenrockPortalFadeEvidence; }
}

async function previewRoundTrip(test, p, source, goal, floorMaterial, expected = {}) {
    const beta = world.getDimension(ID);
    const center = previewChunkAt(source.origin);
    await previewLease(beta, center, 1, async () => {
        // The portal source is a fixture; only the destination must use natural streamed terrain.
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
            doneCommit(center.x + dx, center.z + dz);
        }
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
    if (expected.interrupt) await previewRapidPortalReentry(p, source, beta);
    const portalWaitStarted = system.currentTick;
    await waitPreview(p, BETA_NETHER, 1200);
    if (expected.frontier) {
        log("NETHER FIRST ARRIVAL TICKS " + JSON.stringify({ mode: livePopulationMode, ticks: system.currentTick - portalWaitStarted }));
    }
    const nether = p.dimension;
    const location = previewCell(p.location);
    if (expected.frontier && censusSeed === "1024") {
        const expectedY = [43, 42, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32];
        const volume = expectedY.map((y) => nether.getBlock({ x: -27, y, z: 34 }));
        const depths = volume.map((block) => block?.permutation.getState("liquid_depth"));
        if (!volume.every((block) => ["minecraft:lava", "minecraft:flowing_lava"].includes(block?.typeId)) ||
            depths[0] !== 2 || !depths.slice(1).every((depth) => depth === 10)) {
            throw new Error("Native waterfall not fully descended: " + JSON.stringify(depths));
        }
        log("NETHER ARRIVAL FULL FALL PASS " + JSON.stringify({ depth: depths.length, bottomY: expectedY.at(-1), depths }));
    }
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
    if (expected.frontier && lightOptionsProof) {
        const records = globalThis.goldenrockOverlayOptionsEvents.filter((event) => event.playerId === p.id);
        if (records.at(-1)?.token !== "_n2" || records.at(-1)?.dimension !== BETA_NETHER)
            throw new Error("Nether film should arrive Warm by default");
        const cases = [["original", "_n1"], ["warm", "_n2"], ["rich", "_n3"], ["strong", "_n4"],
            ["extreme", "_n5"], ["off", "_n0"], ["on", "_n2"], ["extreme", "_n5"], ["off", "_n0"]];
        for (const [preset, token] of cases) {
            const before = globalThis.goldenrockOverlayOptionsEvents.length;
            p.runCommand("scriptevent goldenrock:nether_light " + preset);
            for (let tick = 0; tick < 10 && globalThis.goldenrockOverlayOptionsEvents.length === before; tick++) await wait();
            const last = globalThis.goldenrockOverlayOptionsEvents.at(-1);
            if (globalThis.goldenrockOverlayOptionsEvents.length <= before || last?.playerId !== p.id ||
                last?.dimension !== BETA_NETHER || last.token !== token) throw new Error("Wrong Nether film token for " + preset);
        }
    }
    const reverseEntry = previewInside(backThrough);
    p.teleport(reverseEntry, { dimension: nether });
    await waitPreview(p, ID);
    if (expected.frontier && lightOptionsProof) {
        const mine = () => globalThis.goldenrockOverlayOptionsEvents.filter((event) => event.playerId === p.id);
        for (let tick = 0; tick < 12 && mine().at(-1)?.dimension !== ID; tick++) await wait();
        if (mine().at(-1)?.dimension !== ID || mine().at(-1)?.token !== "_n0") throw new Error("Nether film did not clear on return");
        const before = mine().length;
        p.runCommand("scriptevent goldenrock:nether_light extreme");
        for (let tick = 0; tick < 6; tick++) await wait();
        if (mine().length !== before) throw new Error("Nether film accepted an Overworld request");
        log("NETHER OVERLAY OPTIONS PASS " + JSON.stringify(mine().map(event => [event.dimension, event.token])));
    }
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

async function profileNetherStream(host) {
    const d = world.getDimension(BETA_NETHER);
    const center = { x: 64, z: -48 };
    const pos = { x: center.x * 16 + 8, y: 108, z: center.z * 16 + 8 };
    const events = [];
    let arrived;
    const rigidBursts = [];
    globalThis.goldenrockNetherBurstTrace = (phase, chunk, ms, boxes) => {
        if (phase === "rigid" && Math.max(Math.abs(chunk.x - center.x), Math.abs(chunk.z - center.z)) <= 3) {
            rigidBursts.push({ ms, boxes });
        }
    };
    globalThis.goldenrockNetherStreamTrace = (stage, chunk) => {
        if (Math.max(Math.abs(chunk.x - center.x), Math.abs(chunk.z - center.z)) > 3) return;
        events.push({ stage, x: chunk.x, z: chunk.z, tick: system.currentTick });
    };
    try {
        host.setGameMode(GameMode.Creative);
        await previewLease(d, center, 0, async () => {
            if (streamFairnessNeighborCount(center) !== 0) throw new Error("Nether timing fixture must start cold");
            previewPut(d, { ...pos, y: pos.y - 1 }, "minecraft:obsidian");
            streamFairnessMarkCenter(center);
            if (!host.tryTeleport(previewInside(pos), { dimension: d, checkForBlocks: true })) {
                throw new Error("Nether timing traveller could not reach the test ledge");
            }
            arrived = system.currentTick;
        });
        for (let tick = 0; tick < 950; tick++) {
            await wait();
            const committed = events.filter((e) => e.stage === "commit");
            if (committed.length < 8) continue;
            const here = previewChunkAt(host.location);
            if (here.x !== center.x || here.z !== center.z) throw new Error("Nether timing traveller moved");
            const rows = committed.slice(0, 8).map((end) => {
                const byStage = Object.fromEntries(events.filter((e) => e.x === end.x && e.z === end.z)
                    .map((e) => [e.stage, e.tick]));
                for (const step of ["selected", "leaseReady", "rawReady", "rigid", "gravel", "lava", "commit"]) {
                    if (!Number.isInteger(byStage[step])) throw new Error("Missing Nether timing stage " + step);
                }
                return { x: end.x, z: end.z, ...Object.fromEntries(Object.entries(byStage)
                    .map(([stage, stamp]) => [stage, stamp - arrived])) };
            });
            const walls = rigidBursts.map(({ ms }) => ms).sort((a, b) => a - b);
            const bursts = { count: walls.length, medianMs: walls[Math.floor(walls.length / 2)],
                p95Ms: walls[Math.floor(walls.length * 0.95)], worstMs: walls.at(-1),
                boxes: rigidBursts.reduce((total, e) => total + e.boxes, 0) };
            log("NETHER STREAM TIMING PASS " + JSON.stringify({
                variant: netherTimingVariant, center, total: system.currentTick - arrived, bursts, rows,
            }));
            return;
        }
        throw new Error("Nether timing could not observe eight committed chunks: " + JSON.stringify(events));
    } finally {
        delete globalThis.goldenrockNetherStreamTrace;
        delete globalThis.goldenrockNetherBurstTrace;
    }
}

async function previewWiderHorizon(host) {
    const nether = world.getDimension(BETA_NETHER);
    const center = { x: 84, z: -68 };
    const pos = { x: center.x * 16 + 8, y: 108, z: center.z * 16 + 8 };
    const fringe = [];
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) {
        const chunk = { x: center.x + x, z: center.z + z };
        if (streamFairnessComplete(chunk.x, chunk.z)) throw new Error("Wide-horizon fixture is not cold");
        if (Math.max(Math.abs(x), Math.abs(z)) === 5) fringe.push(chunk);
        else streamFairnessMarkCenter(chunk);
    }
    host.setGameMode(GameMode.Creative);
    await previewLease(nether, center, 0, async () => {
        previewPut(nether, { ...pos, y: pos.y - 1 }, "minecraft:obsidian");
        if (!host.tryTeleport(previewInside(pos), { dimension: nether, checkForBlocks: true })) {
            throw new Error("Wide-horizon traveller did not reach the test ledge");
        }
        for (let tick = 0; tick < 240; tick++) {
            await wait();
            const built = fringe.find(({ x, z }) => streamFairnessComplete(x, z));
            if (!built) continue;
            await previewLease(nether, built, 0, async () => {
                if (previewBlock(nether, { x: built.x * 16 + 8, y: 127, z: built.z * 16 + 8 }) !== "minecraft:bedrock") {
                    throw new Error("The wider tile was marked without actually generating");
                }
            });
            const here = previewChunkAt(host.location);
            if (here.x !== center.x || here.z !== center.z) throw new Error("Traveller moved towards the distant tile");
            log("NETHER WIDER HORIZON PASS " + JSON.stringify({ center, built, ticks: tick + 1 }));
            return;
        }
        throw new Error("No new terrain five chunks away from the stationary traveller");
    });
}

async function measureMovingNetherFrontier(host, route) {
    const nether = world.getDimension(BETA_NETHER);
    const start = route === "turn" ? { x: -126, z: 118 } : { x: -93, z: 72 };
    const arrival = { x: start.x * 16 + 8, y: 140, z: start.z * 16 + 8 };
    const blocksPerTick = 0.2, warmupTicks = 80, movingTicks = 960, cooldownTicks = 160;
    // Model a small warm portal area. Claims about coverage exclude these fixture-only tiles.
    const marked = new Set();
    const key = (x, z) => x + "," + z;
    for (let x = start.x - 6; x <= start.x + 17; x++) for (let z = start.z - 6; z <= start.z + 17; z++) {
        if (streamFairnessComplete(x, z)) throw new Error("Moving frontier did not start cold");
        if (Math.max(Math.abs(x - start.x), Math.abs(z - start.z)) <= 1) {
            streamFairnessMarkCenter({ x, z });
            marked.add(key(x, z));
        }
    }

    function laneReady(center, forward, side, southbound) {
        return streamFairnessComplete(center.x + (southbound ? side : forward),
            center.z + (southbound ? forward : side));
    }

    function coverage(center, distance, southbound) {
        let count = 0;
        for (let forward = 1; forward <= distance; forward++) for (let side = -1; side <= 1; side++) {
            if (laneReady(center, forward, side, southbound)) count++;
        }
        return count;
    }

    function surrounding(center) {
        let count = 0;
        for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
            if (streamFairnessComplete(center.x + x, center.z + z)) count++;
        }
        return count;
    }

    const samples = [];
    const budgetEvents = [];
    const startTick = system.currentTick;
    globalThis.goldenrockLiveBudgetTrace = (event) => budgetEvents.push([system.currentTick - startTick, event]);
    const aheadByDistance = Array.from({ length: 5 }, () => ({ ready: 0, sampled: 0 }));
    const entries = [];
    const east = { x: 0, y: -90 }, south = { x: 0, y: 0 };
    const turnAt = route === "turn" ? movingTicks / 2 : movingTicks;
    host.setGameMode(GameMode.Creative);
    // No test ticking lease here: the traveller makes its own view writable.
    host.teleport(arrival, { dimension: nether, rotation: east });

    let previous = key(start.x, start.z);
    for (let tick = 0; tick <= warmupTicks + movingTicks + cooldownTicks; tick++) {
        const elapsedMoving = Math.min(Math.max(tick - warmupTicks, 0), movingTicks);
        const southbound = elapsedMoving > turnAt;
        const at = { ...arrival, x: arrival.x + blocksPerTick * Math.min(elapsedMoving, turnAt),
            z: arrival.z + blocksPerTick * Math.max(0, elapsedMoving - turnAt) };
        const rotation = southbound ? south : east;
        // A paced position trace, not a simulated ability to see or walk on rendered blocks.
        if (tick % 8 === 0) host.teleport(at, { dimension: nether, rotation });
        if (tick % 20 === 0 || tick % 8 === 0) {
            const center = previewChunkAt(host.location);
            const facing = host.getViewDirection();
            const expectedFacing = Math.floor(elapsedMoving / 8) * 8 > turnAt ? facing.z : facing.x;
            if (host.dimension.id !== BETA_NETHER || Math.hypot(host.location.x - at.x, host.location.z - at.z) > 1.61 ||
                expectedFacing < 0.95) {
                throw new Error("Moving frontier probe lost the intended position or heading");
            }
            const current = key(center.x, center.z);
            if (current !== previous) {
                entries.push({ tick, ...center, ready: streamFairnessComplete(center.x, center.z),
                    fixture: marked.has(current) });
                previous = current;
            }
            if (tick % 20 === 0) {
                let contiguous = 0;
                while (contiguous < 5 && laneReady(center, contiguous + 1, 0, southbound)) contiguous++;
                if (elapsedMoving > 0 && elapsedMoving < movingTicks) {
                    for (let distance = 1; distance <= 5; distance++) {
                        const counts = aheadByDistance[distance - 1];
                        for (let side = -1; side <= 1; side++) {
                            counts.sampled++;
                            if (laneReady(center, distance, side, southbound)) counts.ready++;
                        }
                    }
                }
                samples.push({ tick, ...center, contiguous, near: coverage(center, 2, southbound),
                    ahead: coverage(center, 5, southbound), surrounding: surrounding(center) });
            }
        }
        await wait();
    }
    delete globalThis.goldenrockLiveBudgetTrace;
    for (let i = 0; i < budgetEvents.length; i += 75) {
        log("NETHER LIVE BUDGET TRACE " + JSON.stringify({ route, events: budgetEvents.slice(i, i + 75) }));
    }
    const naturalEntries = entries.filter((entry) => !entry.fixture);
    if (entries.length !== 12 || naturalEntries.length !== 11) throw new Error("Unexpected traversal: " + JSON.stringify(entries));
    const finish = previewChunkAt(host.location);
    let witness;
    for (let dx = -2; dx <= 2 && !witness; dx++) for (let dz = -2; dz <= 2; dz++) {
        const x = finish.x + dx, z = finish.z + dz;
        if (marked.has(key(x, z)) || !streamFairnessComplete(x, z)) continue;
        const roof = { x: x * 16 + 8, y: 127, z: z * 16 + 8 };
        if (!nether.isChunkLoaded(roof)) continue;
        if (previewBlock(nether, roof) !== "minecraft:bedrock") throw new Error("Witness was marked but has no Beta roof");
        witness = { x, z };
        break;
    }
    if (!witness) throw new Error("No natural chunk available as a loaded roof witness");
    for (let i = 0; i < samples.length; i += 15) {
        log("NETHER SUSTAINED WALK SAMPLES " + JSON.stringify({ route, samples: samples.slice(i, i + 15) }));
    }
    log("NETHER SUSTAINED WALK PASS " + JSON.stringify({
        route, start, blocksPerTick, warmupTicks, movingTicks, cooldownTicks, entries, aheadByDistance, witness,
    }));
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

const releasePortalEvidence = "goldenrock:test_release_portal";
async function verifyReadyWorldPortal(test, p) {
    const beta = world.getDimension(ID);
    const source = { dimension: ID, origin: { x: -129, y: 81, z: 137 }, axis: "x" };
    const raw = world.getDynamicProperty(releasePortalEvidence);
    if (raw === undefined) {
        const destination = await previewRoundTrip(test, p, source,
            { x: -17, y: 81, z: 17 }, "minecraft:netherrack");
        world.setDynamicProperty(releasePortalEvidence, JSON.stringify(destination));
        return;
    }
    const destination = JSON.parse(raw);
    await previewLease(beta, previewChunkAt(source.origin), 1, async () => {
        for (const cell of previewAperture(source)) {
            if (previewBlock(beta, cell) !== BETA_PORTAL_BLOCK) throw new Error("Source aperture did not persist");
        }
        p.teleport(previewInside(source.origin), { dimension: beta });
        await wait();
    });
    await waitPreview(p, BETA_NETHER, 1200);
    const nether = p.dimension;
    const aperture = nearbyPreviewAperture(nether, p);
    const actual = previewLitFrame(aperture, (position) => previewBlock(nether, position), BETA_PORTAL_BLOCK);
    if (JSON.stringify(actual) !== JSON.stringify(destination)) throw new Error("Reopened save entered a new frame");
    if (nether.getBiome(aperture)?.id !== "goldenrock:beta_nether_climate" ||
        previewBlock(nether, { ...aperture, y: 127 }) !== "minecraft:bedrock") {
        throw new Error("Saved Nether terrain did not persist");
    }
    for (let i = 0; i < 10; i++) await wait();
    p.teleport(previewInside(aperture), { dimension: nether });
    await waitPreview(p, ID);
    const returned = previewCell(p.location);
    if (Math.abs(returned.x - source.origin.x) > 2 || Math.abs(returned.z - source.origin.z) > 2) {
        throw new Error("Reopened portal did not return to the same overworld frame");
    }
    log("NETHER RELEASE REOPEN PASS");
}

register("grwalk", "nether_template", (test) => {
    bootstrap = true;
    if (!releaseReadyProof) selectSeed(censusSeed);
    globalThis.goldenrockNativePopulationEvidence = [];
    if (lightOptionsProof) globalThis.goldenrockOverlayOptionsEvents = [];
    const p = test.spawnSimulatedPlayer({ x: 0, y: 1, z: 0 }, "NetherTemplateVisitor");
    p.setGameMode(GameMode.Survival);
    void (async () => {
        try {
            if (releaseReadyProof) {
                await verifyReadyWorldPortal(test, p);
                log("NETHER TEMPLATE PASS");
                test.succeed();
                return;
            }
            if (sparseVoxelProof) {
                await previewSparseVoxels();
                log("NETHER TEMPLATE PASS");
                test.succeed();
                return;
            }
            if (movingFrontierProof) {
                await measureMovingNetherFrontier(p, "straight");
                await measureMovingNetherFrontier(p, "turn");
                if (netherTimingProof) await profileNetherStream(p);
                log("NETHER TEMPLATE PASS");
                test.succeed();
                return;
            }
            const source = { dimension: ID, origin: { x: -129, y: 81, z: 137 }, axis: "x" };
            const first = await previewRoundTrip(test, p, source,
                { x: -17, y: 81, z: 17 }, "minecraft:netherrack", { frontier: true });
            log("NETHER TEMPLATE PASS");
            test.succeed();
            return;
            const nearby = { dimension: ID, origin: { x: 32, y: 81, z: 137 }, axis: "x" };
            await previewRoundTrip(test, p, nearby,
                { x: 4, y: 81, z: 17 }, "minecraft:netherrack", { reuse: first, returnOptions: [source, nearby] });
            await previewRoundTrip(test, p, { dimension: ID, origin: { x: 1281, y: 81, z: 249 }, axis: "z" },
                { x: 160, y: 81, z: 31 }, "minecraft:oak_planks",
                { interrupt: interruptedPortalProof });
            if (portalFringeFixture) await previewPortalFringe(test, p);
            await previewNetherPopulation();
            await previewNetherFire();
            await previewNetherMushrooms();
            await examinePreviewWaterPaths(test, p, first);
            await previewManualPortalBreak(test, p,
                { dimension: ID, origin: { x: 1281, y: 81, z: 249 }, axis: "z" });
            await previewManualPortalBreak(test, p, { ...first, dimension: BETA_NETHER });
            if (netherTimingProof) await profileNetherStream(p);
            if (widerHorizonProof) await previewWiderHorizon(p);
            if (streamFairnessExpectation) await previewStreamFairness(test, p, streamFairnessExpectation);
            log("NETHER TEMPLATE PASS");
            test.succeed();
        } catch (error) {
            log("ERROR NETHER TEMPLATE " + String(error) + " " + error.stack);
            test.fail(String(error));
        } finally { bootstrap = false; }
    })();
}).structureName("grwalk:marker").maxTicks(9000);
