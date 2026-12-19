import { system, world, type Dimension } from "@minecraft/server";
import { BetaNetherGenerator } from "./nether-generator.js";
import { createBedrockNetherSink } from "./nether-bedrock-sink.js";
import { NETHER_WRITE_PHASES, planNetherChunk, type NetherWritePlan } from "./nether-write-plan.js";
import { NetherChunkPhaseWriter } from "./nether-writer.js";
import { BETA_NETHER, BETA_OVERWORLD } from "./portal-routing.js";
import { chunkAt, chunkRing, withWritableRegion, type ChunkPoint } from "./region-lease.js";
import { type WithPortalRegion } from "./portal-transfer.js";
import { INITIAL_NETHER_PORTAL_RADIUS } from "./portal-landing.js";
import { startSurvivalFrontier } from "./survival-frontier.js";
import { nextStreamRequest } from "./stream-fairness.js";

const STREAM_RADIUS = 3;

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

async function generateRegion(d: Dimension, generator: BetaNetherGenerator, chunks: readonly ChunkPoint[]) {
    const plans: Array<{ chunk: ChunkPoint; write: NetherWritePlan }> = [];
    for (const chunk of chunks) {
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
        plans.push({ chunk, write: planNetherChunk(result.value) });
        await system.waitTicks(1);
    }

    const sink = createBedrockNetherSink(d);
    for (const phase of NETHER_WRITE_PHASES) {
        for (const { chunk, write } of plans) {
            const writer = new NetherChunkPhaseWriter(write, phase, sink);
            while (true) {
                const progress = writer.advance();
                if (progress.state === "unwritable") throw new Error("Beta Nether chunk became unwritable");
                if (progress.state === "complete") break;
                await system.waitTicks(1);
            }
            if (phase === "lava") markBuilt(chunk);
            await system.waitTicks(1);
        }
    }
}

export type PrepareOverworld = (d: Dimension, center: ChunkPoint) => Promise<void>;

export function createNetherRegionService(getSeed: () => bigint | undefined, prepareOverworld: PrepareOverworld) {
    let generator: BetaNetherGenerator | undefined;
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
                else await generateRegion(d, worldGenerator(), chunkRing(center, radius));
            }
            return work(d);
        });
    });

    function startBackgroundStreaming() {
        startSurvivalFrontier(built);
        let lastServed: string | undefined;
        system.runInterval(() => {
            if (reserved > 0) return;
            const players = world.getAllPlayers().filter((p) => p.dimension.id === BETA_NETHER);
            const selection = nextStreamRequest(players, lastServed, (player) => {
                const center = chunkAt(player.location);
                const heading = player.getViewDirection();
                const priority = ({ x, z }: ChunkPoint) => {
                    const dx = x - center.x, dz = z - center.z;
                    return 4 * (dx * dx + dz * dz) - (dx * heading.x + dz * heading.z);
                };
                return chunkRing(center, STREAM_RADIUS)
                    .sort((a, b) => priority(a) - priority(b)).find((chunk) => !built(chunk));
            });
            if (!selection) return;
            const { player, request: next } = selection;
            const d = player.dimension;
            // Advance even on a failed lease so one player's unavailable chunk cannot stall the other.
            lastServed = player.id;
            void useOrdered(() => withWritableRegion(d, next, 0,
                () => generateRegion(d, worldGenerator(), [next])))
                .catch((error: unknown) => console.warn("Goldenrock Nether stream: " + String(error)));
        }, 10);
    }

    return { withRegion, startBackgroundStreaming };
}