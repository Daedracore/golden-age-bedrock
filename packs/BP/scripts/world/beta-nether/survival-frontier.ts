import { GameMode, system, world, type Dimension, type Player } from "@minecraft/server";
import {
    frontierFallbacks, needsFrontierRecovery, normalizedFrontierFoot, persistentFrontierPoint, type FrontierPoint,
} from "./frontier-policy.js";
import { BETA_NETHER } from "./portal-routing.js";
import { chunkAt, type ChunkPoint } from "./region-lease.js";

const PROPERTY = "goldenrock:nether_safe_foot_v1";
const MOVING_BACK = "Beta Nether terrain is still loading ahead.";
const PERSIST_INTERVAL = 100;
const DAMAGE_FLOOR = new Set([
    "minecraft:magma", "minecraft:magma_block", "minecraft:cactus", "minecraft:campfire",
    "minecraft:soul_campfire", "minecraft:powder_snow",
]);

interface Session {
    recent?: FrontierPoint;
    saved?: FrontierPoint;
    nextWrite: number;
    nextMessage: number;
}

function dryPoint(dimension: Dimension, p: FrontierPoint): boolean {
    if (p.y < 1 || p.y > 126) return false;
    try {
        if (!dimension.isChunkLoaded(p)) return false;
        const below = dimension.getBlock({ ...p, y: p.y - 1 });
        const foot = dimension.getBlock(p);
        const head = dimension.getBlock({ ...p, y: p.y + 1 });
        return !!below && (below.isSolid || below.typeId === "minecraft:soul_sand") && !below.isLiquid && !DAMAGE_FLOOR.has(below.typeId) &&
            !!foot?.isAir && !!head?.isAir;
    } catch { return false; }
}

function restore(player: Player, dimension: Dimension, session: Session, finished: (chunk: ChunkPoint) => boolean) {
    const anchors = frontierFallbacks(session.recent, session.saved,
        (point) => finished(chunkAt(point)) && dryPoint(dimension, point));
    for (const point of anchors) {
        if (player.tryTeleport(point, { dimension, checkForBlocks: true, keepVelocity: false })) {
            if (system.currentTick >= session.nextMessage) {
                player.onScreenDisplay.setActionBar(MOVING_BACK);
                session.nextMessage = system.currentTick + 40;
            }
            return;
        }
    }
}

/** Check finished readiness every tick; never attempt to load a rollback destination. */
export function startSurvivalFrontier(finished: (chunk: ChunkPoint) => boolean) {
    const sessions = new Map<string, Session>();
    world.afterEvents.playerLeave.subscribe(({ playerId }) => { sessions.delete(playerId); });
    system.runInterval(() => {
        for (const player of world.getAllPlayers()) {
            const d = player.dimension;
            if (d.id !== BETA_NETHER || player.getGameMode() !== GameMode.Survival) {
                sessions.delete(player.id);
                continue;
            }
            try {
                let session = sessions.get(player.id);
                if (!session) {
                    session = {
                        saved: persistentFrontierPoint(player.getDynamicProperty(PROPERTY)),
                        nextWrite: system.currentTick,
                        nextMessage: system.currentTick,
                    };
                    sessions.set(player.id, session);
                }
                const pos = player.location;
                if (needsFrontierRecovery(finished(chunkAt(pos)), pos)) {
                    restore(player, d, session, finished);
                    continue;
                }
                if (!player.isOnGround) continue;
                const point = normalizedFrontierFoot(pos);
                const last = session.recent;
                if (!last || last.x !== point.x || last.y !== point.y || last.z !== point.z) {
                    if (!dryPoint(d, point)) continue;
                    session.recent = point;
                }
                const current = chunkAt(point);
                const previous = session.saved && chunkAt(session.saved);
                if ((!previous || previous.x !== current.x || previous.z !== current.z) &&
                    system.currentTick >= session.nextWrite && dryPoint(d, point)) {
                    player.setDynamicProperty(PROPERTY, JSON.stringify(point));
                    session.saved = point;
                    session.nextWrite = system.currentTick + PERSIST_INTERVAL;
                }
            } catch (error) {
                const session = sessions.get(player.id);
                if (session && system.currentTick >= session.nextMessage) {
                    session.nextMessage = system.currentTick + 40;
                    console.warn("Goldenrock Beta Nether frontier: " + String(error));
                }
            }
        }
    }, 1);
}
