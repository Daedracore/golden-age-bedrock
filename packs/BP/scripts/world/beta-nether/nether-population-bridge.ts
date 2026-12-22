import { system, type Dimension } from "@minecraft/server";
import { BetaNetherGenerator, type NetherChunk } from "./nether-generator.js";
import { planNetherPopulation, planNetherSprings, populationHalo, netherPopulationPriority, springMaterial, type PopulationChunk, type NetherFeature } from "./nether-population.js";
import { NETHER_BLOCK, NETHER_HEIGHT, netherBlockIndex } from "./nether-chunk.js";

const RAW_CACHE_SIZE = 48;
const PLAN_CACHE_SIZE = 16;
const GAME_TICK_BUDGET_MS = 3;
const chunkKey = ({ x, z }: PopulationChunk) => x + "," + z;

async function drain<T>(work: Generator<void, T>): Promise<T> {
    let deadline = Date.now() + GAME_TICK_BUDGET_MS;
    for (let result = work.next(); ; result = work.next()) {
        if (result.done) return result.value;
        if (Date.now() >= deadline) {
            await system.waitTicks(1);
            deadline = Date.now() + GAME_TICK_BUDGET_MS;
        }
    }
}

/** Immutable cache: reading extra halo never acquires a ticking area or touches the save. */
export class NetherPopulationPlanner {
    private readonly generator: BetaNetherGenerator;
    private readonly raw = new Map<string, NetherChunk>();
    private readonly plans = new Map<string, Promise<readonly NetherFeature[]>>();
    private nextPlan: Promise<unknown> = Promise.resolve();
    private readonly seed: bigint;
    constructor(seed: bigint) {
        this.seed = seed;
        this.generator = new BetaNetherGenerator(seed);
    }

    remember(chunk: NetherChunk) {
        const key = chunkKey({ x: chunk.cx, z: chunk.cz });
        this.raw.delete(key);
        this.raw.set(key, chunk);
        if (this.raw.size > RAW_CACHE_SIZE) {
            const oldest = this.raw.keys().next().value;
            if (oldest !== undefined) this.raw.delete(oldest);
        }
    }

    cachedMaterial(x: number, y: number, z: number): number | undefined {
        if (y < 0 || y >= NETHER_HEIGHT) return undefined;
        const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
        return this.raw.get(chunkKey({ x: cx, z: cz }))?.blocks[netherBlockIndex(x - cx * 16, y, z - cz * 16)];
    }

    cachedSprings(owner: PopulationChunk): readonly NetherFeature[] {
        return planNetherSprings(this.seed, owner, (x, y, z) => this.cachedMaterial(x, y, z));
    }

    plan(owner: PopulationChunk): Promise<readonly NetherFeature[]> {
        const key = chunkKey(owner);
        const cached = this.plans.get(key);
        if (cached) return cached;
        const plan = this.nextPlan.then(() => this.createPlan(owner));
        this.nextPlan = plan.catch(() => { if (this.plans.get(key) === plan) this.plans.delete(key); });
        this.plans.set(key, plan);
        if (this.plans.size > PLAN_CACHE_SIZE) {
            const oldest = this.plans.keys().next().value;
            if (oldest !== undefined) this.plans.delete(oldest);
        }
        return plan;
    }

    private async createPlan(owner: PopulationChunk): Promise<readonly NetherFeature[]> {
        const halo: NetherChunk[] = [];
        for (const chunk of populationHalo(owner)) {
            const raw = this.raw.get(chunkKey(chunk)) ?? await drain(this.generator.generateSteps(chunk.x, chunk.z));
            this.remember(raw);
            halo.push(raw);
        }
        return drain(planNetherPopulation(this.seed, owner, halo));
    }
}

const NETHER_PHYSICAL_FEATURE_BUDGET = 48;
const MUSHROOM_FLOORS = new Set(["minecraft:netherrack", "minecraft:soul_sand", "minecraft:gravel"]);

export async function applyNetherPopulation(
    d: Dimension,
    plan: readonly NetherFeature[],
    wasEdited: (position: NetherFeature) => boolean,
    didPlace?: (position: NetherFeature) => void,
) {
    // A glowstone neighbor can close a valid spring opening; apply springs first.
    const ordered = [...plan].sort((a, b) => netherPopulationPriority[a.kind] - netherPopulationPriority[b.kind]);
    let visited = 0;
    for (const p of ordered) {
        if (visited++ % NETHER_PHYSICAL_FEATURE_BUDGET === 0 && visited > 1) await system.waitTicks(1);
        if (wasEdited(p)) continue;
        const target = d.getBlock(p);
        if (target?.typeId !== "minecraft:" + p.replaces) continue;
        if (p.kind === "spring") {
            const read = (x: number, y: number, z: number) => {
                try {
                    const id = d.getBlock({ x, y, z })?.typeId;
                    if (id === "minecraft:netherrack") return NETHER_BLOCK.NETHERRACK;
                    if (id === "minecraft:air") return NETHER_BLOCK.AIR;
                    return undefined;
                } catch { return undefined; }
            };
            if (springMaterial(read, p.x, p.y, p.z) !== p.replaces) continue;
        }
        if (p.kind === "fire" &&
            d.getBlock({ x: p.x, y: p.y - 1, z: p.z })?.typeId !== "minecraft:netherrack") continue;
        if (p.kind === "brown_mushroom" || p.kind === "red_mushroom") {
            const floor = d.getBlock({ x: p.x, y: p.y - 1, z: p.z });
            if (!floor || !MUSHROOM_FLOORS.has(floor.typeId) || target.getLightLevel() >= 13) continue;
        }
        target.setType(p.kind === "spring" ? "minecraft:flowing_lava" : "minecraft:" + p.kind);
        didPlace?.(p);
    }
}
