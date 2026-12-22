import { system, world, type Dimension } from "@minecraft/server";
import { BetaNetherGenerator, type NetherChunk } from "./nether-generator.js";
import { createBedrockNetherSink } from "./nether-bedrock-sink.js";
import { NETHER_WRITE_PHASES, planNetherChunk, type NetherWritePlan } from "./nether-write-plan.js";
import { NetherChunkPhaseWriter, type NetherWriteSlice } from "./nether-writer.js";
import { BETA_NETHER, BETA_OVERWORLD } from "./portal-routing.js";
import { chunkAt, chunkRing, withLiveNetherChunk, withNetherFirstView, withWritableRegion, type ChunkPoint } from "./region-lease.js";
import { type PrepareNetherArrival, type WithPortalRegion } from "./portal-transfer.js";
import { INITIAL_NETHER_PORTAL_RADIUS } from "./portal-landing.js";
import { startSurvivalFrontier } from "./survival-frontier.js";
import { nextStreamRequest } from "./stream-fairness.js";
import { applyNetherPopulation, NetherPopulationPlanner } from "./nether-population-bridge.js";
import { arrivalFall, placeArrivalFall } from "./nether-arrival-flow.js";

const POPULATION_RADIUS = 4;
const ARRIVAL_DECORATION_TICKS = 45;
const ARRIVAL_DECORATION_OWNERS = 6;
const ARRIVAL_SPRINGS = 6;
const POPULATION_POLL_TICKS = 3;
const STREAM_RADIUS = 5;
const LIVE_STREAM_POLL_TICKS = 5;
const LIVE_STREAM_RETRY_TICKS = 60;
const MAX_DEFERRED_TILES = 128;
// Only the one-chunk background writer uses the larger slice. Portal preparation keeps its existing budget.
const LIVE_STREAM_WRITE_SLICE: NetherWriteSlice = { maxBoxes: 112, milliseconds: 7 };
const STREAM_OFFSETS = chunkRing({ x: 0, z: 0 }, STREAM_RADIUS);
const MAX_MOTION_SAMPLE_TICKS = 15;
const MIN_STREAM_MOTION_PER_TICK = 0.045;
const MAX_STREAM_MOTION_PER_TICK = 0.8;
const MAX_MOTION_SAMPLE_BLOCKS = 6;
const STREAM_MOTION_MEMORY_TICKS = 15;

type MotionSample = { x: number; z: number; tick: number };
type StreamMotion = MotionSample & { direction?: { x: number; z: number; tick: number } };

function movementDirection(previous: MotionSample | undefined, current: MotionSample) {
    if (!previous) return undefined;
    const dx = current.x - previous.x, dz = current.z - previous.z;
    const distance = Math.hypot(dx, dz);
    const elapsed = current.tick - previous.tick;
    if (elapsed < 1 || elapsed > MAX_MOTION_SAMPLE_TICKS || distance > MAX_MOTION_SAMPLE_BLOCKS ||
        distance < MIN_STREAM_MOTION_PER_TICK * elapsed ||
        distance > MAX_STREAM_MOTION_PER_TICK * elapsed) return undefined;
    return { x: dx / distance, z: dz / distance };
}

function streamPriority(x: number, z: number, heading: { x: number; z: number },
    movement: { x: number; z: number } | undefined,
) {
    const distance = x * x + z * z;
    const radial = 4 * distance - (x * heading.x + z * heading.z);
    // Keep the player's immediate ring ahead of any view-distance work.
    if (!movement || Math.max(Math.abs(x), Math.abs(z)) <= 1) return radial;
    const forward = Math.max(0, x * movement.x + z * movement.z);
    return 100 + 6 * distance - 5.4 * forward * forward;
}

function nearChunkPriority(chunk: ChunkPoint, point: { x: number; z: number }) {
    return (chunk.x * 16 + 8 - point.x) ** 2 + (chunk.z * 16 + 8 - point.z) ** 2;
}

function chunkSlot({ x, z }: ChunkPoint) {
    const rx = Math.floor(x / 16), rz = Math.floor(z / 16);
    const bit = (x - 16 * rx) * 16 + (z - 16 * rz);
    return { key: `goldenrock:nether_done:${rx}:${rz}`, digit: bit >> 2, mask: 1 << (bit & 3) };
}

function built(chunk: ChunkPoint) {
    const { key, digit, mask } = chunkSlot(chunk);
    const data = world.getDynamicProperty(key);
    return typeof data === "string" && (parseInt(data[digit], 16) & mask) !== 0;
}

function markBuilt(chunk: ChunkPoint) {
    const { key, digit, mask } = chunkSlot(chunk);
    const old = world.getDynamicProperty(key);
    const data = old === undefined ? "0".repeat(64) : old;
    if (typeof data !== "string" || !/^[\da-f]{64}$/.test(data)) {
        throw new Error("Malformed Beta Nether chunk state");
    }
    const updated = (parseInt(data[digit], 16) | mask).toString(16);
    world.setDynamicProperty(key, data.slice(0, digit) + updated + data.slice(digit + 1));
}

async function generateRegion(
    d: Dimension, generator: BetaNetherGenerator, chunks: readonly ChunkPoint[], onBuilt: (raw: NetherChunk) => void,
    writeSlice?: NetherWriteSlice,
    keepPlanning: () => boolean = () => true,
) {
    const plans: Array<{ chunk: ChunkPoint; write: NetherWritePlan; raw: NetherChunk }> = [];
    for (const chunk of chunks) {
        if (!keepPlanning()) return;
        if (built(chunk)) continue;
        const steps = generator.generateSteps(chunk.x, chunk.z);
        let result = steps.next(), deadline = Date.now() + 4;
        while (!result.done) {
            if (Date.now() >= deadline) {
                await system.waitTicks(1);
                deadline = Date.now() + 4;
            }
            result = steps.next();
        }
        plans.push({ chunk, write: planNetherChunk(result.value), raw: result.value });
        await system.waitTicks(1);
    }

    if (!keepPlanning()) return;
    // Only rigid fills batch; the phase writer keeps gravel and lava ordered.
    const sink = createBedrockNetherSink(d, true);
    for (const phase of NETHER_WRITE_PHASES) {
        for (const { chunk, write, raw } of plans) {
            const writer = new NetherChunkPhaseWriter(write, phase, sink);
            while (true) {
                const progress = writer.advance(writeSlice);
                if (progress.state === "unwritable") throw new Error("Beta Nether chunk became unwritable");
                if (progress.state === "complete") break;
                await system.waitTicks(1);
            }
            if (phase === "lava") {
                markBuilt(chunk);
                onBuilt(raw);
            }
            if (!writeSlice || write.phases[phase].length > 0) await system.waitTicks(1);
        }
    }
}

export type PrepareOverworld = (d: Dimension, center: ChunkPoint) => Promise<void>;

export function createNetherRegionService(getSeed: () => bigint | undefined, prepareOverworld: PrepareOverworld) {
    let generator: BetaNetherGenerator | undefined;
    let population: NetherPopulationPlanner | undefined;
    type PendingDecoration = { chunk: ChunkPoint; edits: Set<string>; retryAt: number };
    const pendingPopulation = new Map<string, PendingDecoration>();
    let populating = false;
    const populationKey = ({ x, z }: ChunkPoint) => x + "," + z;
    const editKey = (p: { x: number; y: number; z: number }) => p.x + "," + p.y + "," + p.z;
    function enqueuePopulation(raw: NetherChunk) {
        const chunk = { x: raw.cx, z: raw.cz };
        population?.remember(raw);
        pendingPopulation.set(populationKey(chunk), { chunk, edits: new Set<string>(), retryAt: 0 });
        // This queue is best-effort decoration, never a terrain/readiness dependency.
        if (pendingPopulation.size > 256) {
            const oldest = pendingPopulation.keys().next().value;
            if (oldest !== undefined) pendingPopulation.delete(oldest);
        }
    }
    let reserved = 0;
    let tail: Promise<unknown> = Promise.resolve();

    const useOrdered = <T>(task: () => Promise<T>): Promise<T> => {
        reserved++;
        const pending = tail.then(task);
        const done = pending.finally(() => { reserved--; });
        tail = done.catch(() => undefined);
        return done;
    };

    function worldGenerator() {
        if (!generator) {
            const seed = getSeed();
            if (seed === undefined) throw new Error("The Beta world seed is not ready");
            generator = new BetaNetherGenerator(seed);
            population = new NetherPopulationPlanner(seed);
        }
        return generator;
    }

    const withRegion: WithPortalRegion = (dimension, point, work,
        { existingOnly = false, radius = INITIAL_NETHER_PORTAL_RADIUS } = {},
    ) => useOrdered(async () => {
        const d = world.getDimension(dimension);
        const center = chunkAt(point);
        return withWritableRegion(d, center, radius, async () => {
            if (!existingOnly) {
                if (dimension === BETA_OVERWORLD) await prepareOverworld(d, center);
                else await generateRegion(d, worldGenerator(), chunkRing(center, radius), enqueuePopulation);
            }
            return work(d);
        });
    });

    function startBackgroundStreaming() {
        startSurvivalFrontier(built);
        const markEdit = (block: { dimension: Dimension; location: { x: number; y: number; z: number } }) => {
            if (block.dimension.id !== BETA_NETHER) return;
            const p = block.location;
            pendingPopulation.get(populationKey(chunkAt(p)))?.edits.add(editKey(p));
        };
        world.afterEvents.playerBreakBlock.subscribe(({ block }) => markEdit(block));
        world.afterEvents.playerPlaceBlock.subscribe(({ block }) => markEdit(block));
        system.runInterval(() => {
            if (populating || reserved > 0 || !population || pendingPopulation.size === 0) return;
            const players = world.getAllPlayers().filter((p) => p.dimension.id === BETA_NETHER);
            if (players.length === 0) return;
            const tick = system.currentTick;
            const observers = players.map((player) => ({ pos: player.location, direction: player.getViewDirection() }));
            let entry: [string, PendingDecoration] | undefined;
            let nearest = Infinity;
            for (const candidate of pendingPopulation) {
                const { chunk, retryAt } = candidate[1];
                if (retryAt > tick) continue;
                for (const { pos, direction } of observers) {
                    const center = chunkAt(pos);
                    if (Math.max(Math.abs(center.x - chunk.x), Math.abs(center.z - chunk.z)) > POPULATION_RADIUS) continue;
                    const priority = nearChunkPriority(chunk, { x: pos.x + direction.x * 12, z: pos.z + direction.z * 12 });
                    if (priority >= nearest) continue;
                    nearest = priority;
                    entry = candidate;
                }
            }
            if (!entry) return;
            const [key, task] = entry;
            const { chunk, edits } = task;
            const d = players[0].dimension;
            const defer = () => {
                if (pendingPopulation.get(key) !== task) return;
                task.retryAt = system.currentTick + LIVE_STREAM_RETRY_TICKS;
                pendingPopulation.delete(key);
                pendingPopulation.set(key, task);
            };
            populating = true;
            // Planning holds no travel ticket; native writes use a one-chunk lease.
            void population.plan(chunk).then((plan) => {
                if (pendingPopulation.get(key) !== task || plan.length === 0) return true;
                return useOrdered(() => withLiveNetherChunk(d, chunk, async () => {
                    const nearby = world.getAllPlayers().filter((p) => p.dimension.id === BETA_NETHER);
                    return applyNetherPopulation(d, plan, (p) => edits.has(editKey(p)) || nearby.some((visitor) => {
                        if (!visitor.isValid || visitor.dimension.id !== BETA_NETHER) return false;
                        const foot = visitor.location;
                        const distance = Math.max(Math.abs(p.x + 0.5 - foot.x), Math.abs(p.z + 0.5 - foot.z));
                        // Never decorate a live player's headroom or start lava above their column.
                        return p.kind === "spring" ? distance <= 4 && p.y >= foot.y - 2 :
                            distance <= 2 && Math.abs(p.y - foot.y) <= 3;
                    }));
                }));
            }).then((placed) => {
                if (!placed) defer();
                else if (pendingPopulation.get(key) === task) pendingPopulation.delete(key);
            }).catch((error: unknown) => {
                console.warn("Goldenrock Nether population: " + String(error));
                defer();
            }).finally(() => { populating = false; });
        }, POPULATION_POLL_TICKS);
        let lastServed: string | undefined;
        const retryAt = new Map<string, number>();
        const backOff = (tile: ChunkPoint) => {
            retryAt.set(populationKey(tile), system.currentTick + LIVE_STREAM_RETRY_TICKS);
            if (retryAt.size > MAX_DEFERRED_TILES) {
                const oldest = retryAt.keys().next().value;
                if (oldest !== undefined) retryAt.delete(oldest);
            }
        };
        let motionSamples = new Map<string, StreamMotion>();
        system.runInterval(() => {
            const players = world.getAllPlayers().filter((p) => p.dimension.id === BETA_NETHER);
            if (players.length === 0) {
                motionSamples.clear();
                return;
            }
            // Motion sampling continues while a tile is writing, so long fills cannot hide a turn.
            const tick = system.currentTick;
            const positions = new Map<string, StreamMotion>();
            for (const player of players) {
                const { x, z } = player.location;
                const next = { x, z, tick };
                const previous = motionSamples.get(player.id);
                const direction = movementDirection(previous, next);
                const previousDirection = previous?.direction;
                // Low displacement can be a gap between steps. Never carry direction across a jump.
                const smallStep = previous !== undefined && Math.hypot(x - previous.x, z - previous.z) < 1;
                const remembered = smallStep && previousDirection && tick - previousDirection.tick <= STREAM_MOTION_MEMORY_TICKS
                    ? previousDirection : undefined;
                positions.set(player.id, { ...next, direction: direction ? { ...direction, tick } : remembered });
            }
            motionSamples = positions;
            if (reserved > 0) return;
            const selection = nextStreamRequest(players, lastServed, (player) => {
                const sample = positions.get(player.id);
                if (!sample) return undefined;
                const center = chunkAt(sample);
                const heading = player.getViewDirection();
                const movement = sample.direction;
                let nearest: ChunkPoint | undefined;
                let best = Infinity;
                for (const { x, z } of STREAM_OFFSETS) {
                    const priority = streamPriority(x, z, heading, movement);
                    if (priority >= best) continue;
                    const candidate = { x: center.x + x, z: center.z + z };
                    const delay = retryAt.get(populationKey(candidate));
                    if (delay !== undefined && delay > tick) continue;
                    if (built(candidate)) continue;
                    nearest = candidate;
                    best = priority;
                }
                return nearest;
            });
            if (!selection) return;
            const { player, request: next } = selection;
            const d = player.dimension;
            // Advance even on a failed lease so one player's unavailable chunk cannot stall the other.
            lastServed = player.id;
            void useOrdered(async () => {
                const placed = await withLiveNetherChunk(d, next,
                    () => generateRegion(d, worldGenerator(), [next], enqueuePopulation, LIVE_STREAM_WRITE_SLICE));
                if (placed) retryAt.delete(populationKey(next));
                else backOff(next);
            }).catch((error: unknown) => {
                backOff(next);
                console.warn("Goldenrock Nether stream: " + String(error));
            });
        }, LIVE_STREAM_POLL_TICKS);
    }


    const progress = (point: { x: number; z: number }, radius: number) =>
        chunkRing(chunkAt(point), radius).filter(built).length;

    function warmPopulation(point: { x: number; z: number }) {
        const planner = population;
        if (!planner) return;
        const owners = chunkRing(chunkAt(point), 1).filter((chunk) => pendingPopulation.has(populationKey(chunk)));
        owners.sort((a, b) => nearChunkPriority(a, point) - nearChunkPriority(b, point));
        for (const chunk of owners.slice(0, 2)) {
            void planner.plan(chunk).catch((error: unknown) => {
                console.warn("Goldenrock Beta Nether ignition decoration: " + String(error));
            });
        }
    }

    const prepareArrival: PrepareNetherArrival = async (d, stand, stillInPortal, reveal) => {
        const center = chunkAt(stand);
        const ring = chunkRing(center, 2);
        if (!stillInPortal()) return false;
        return withNetherFirstView(d, center, async () => {
            await generateRegion(d, worldGenerator(), ring, enqueuePopulation, LIVE_STREAM_WRITE_SLICE, stillInPortal);
            if (!stillInPortal()) return;
            if (!population) {
                await reveal();
                return;
            }
            const start = system.currentTick;
            const visitors = () => world.getAllPlayers().filter((p) => p.dimension.id === BETA_NETHER).map((p) => p.location);
            const clearances = (positions: ReturnType<typeof visitors>) => (p: { x: number; y: number; z: number; kind: string }) =>
                [stand, ...positions].some((pos) => {
                    const distance = Math.max(Math.abs(p.x + 0.5 - pos.x), Math.abs(p.z + 0.5 - pos.z));
                    return p.kind === "spring" ? distance <= 4 && p.y >= pos.y - 2 :
                        distance <= 2 && Math.abs(p.y - pos.y) <= 3;
                });
            const protectLanding = clearances(visitors());
            const springs = ring.filter((chunk) => pendingPopulation.has(populationKey(chunk)))
                .flatMap((chunk) => population?.cachedSprings(chunk) ?? [])
                .filter((p) => Math.abs(p.y - stand.y) <= 36 && !protectLanding(p))
                .sort((a, b) => (a.x - stand.x) ** 2 + (a.z - stand.z) ** 2 + (a.y - stand.y) ** 2 -
                    ((b.x - stand.x) ** 2 + (b.z - stand.z) ** 2 + (b.y - stand.y) ** 2))
                .slice(0, ARRIVAL_SPRINGS);
            await applyNetherPopulation(d, springs,
                (p) => Boolean(pendingPopulation.get(populationKey(chunkAt(p)))?.edits.has(editKey(p))),
                (spring) => {
                    const sourceOwner = populationKey(chunkAt(spring));
                    const task = pendingPopulation.get(sourceOwner);
                    if (!task || !population) return;
                    const protectedPositions = [stand, ...visitors()];
                    const fall = arrivalFall(spring,
                        (x, y, z) => population?.cachedMaterial(x, y, z),
                        (p) => { try { return d.getBlock(p)?.typeId; } catch { return undefined; } },
                        (p) => populationKey(chunkAt(p)) === sourceOwner && !task.edits.has(editKey(p)) &&
                            !protectedPositions.some((pos) =>
                                Math.max(Math.abs(p.x + 0.5 - pos.x), Math.abs(p.z + 0.5 - pos.z)) <= 7 &&
                                p.y >= pos.y - 2));
                    if (fall.length > 0) placeArrivalFall(d, fall);
                });
            const nearby = chunkRing(center, 1).filter((chunk) => pendingPopulation.has(populationKey(chunk)));
            nearby.sort((a, b) => nearChunkPriority(a, stand) - nearChunkPriority(b, stand));
            const ready = nearby.slice(0, ARRIVAL_DECORATION_OWNERS).map((chunk) => {
                const key = populationKey(chunk);
                const task = pendingPopulation.get(key);
                const result = { key, task, plan: undefined as Awaited<ReturnType<NetherPopulationPlanner["plan"]>> | undefined };
                void population?.plan(chunk).then((plan) => { result.plan = plan; }).catch((error: unknown) => {
                    console.warn("Goldenrock Beta Nether first-view decoration: " + String(error));
                });
                return result;
            });
            while (ready.length > 0 && stillInPortal() && system.currentTick - start < ARRIVAL_DECORATION_TICKS) {
                const i = ready.findIndex(({ plan }) => plan !== undefined);
                if (i < 0) {
                    await system.waitTicks(1);
                    continue;
                }
                const { key, task, plan } = ready.splice(i, 1)[0];
                if (!task || !plan || pendingPopulation.get(key) !== task) continue;
                const needsSpace = clearances(visitors());
                await applyNetherPopulation(d, plan, (p) => task.edits.has(editKey(p)) || needsSpace(p));
                if (pendingPopulation.get(key) === task) pendingPopulation.delete(key);
            }
            if (stillInPortal()) await reveal();
        });
    };

    return { withRegion, startBackgroundStreaming, progress, prepareArrival, warmPopulation };
}