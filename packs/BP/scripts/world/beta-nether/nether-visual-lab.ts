import { world, system, Player } from "@minecraft/server";
import { runCatching } from "../../core/errorReporter.js";
import { BETA_NETHER } from "./portal-routing.js";

const active = new Set<string>();
const optedIn = new Set<string>();
const SHOW = "_n1";
const CLEAR = "_n0";

function setOverlay(player: Player, enabled: boolean) {
    if (enabled) active.add(player.id);
    else active.delete(player.id);
    runCatching({ system: "netherVisualLab", operation: "writeOverlay", target: player.id }, () => {
        player.onScreenDisplay.setTitle(enabled ? SHOW : CLEAR, {
            fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0,
        });
    });
}

/** Lab-only appearance control; never places lights or reads block light. */
export function installNetherVisualLab() {
    world.afterEvents.playerDimensionChange.subscribe(({ player, fromDimension }) => {
        const leftNether = fromDimension.id === BETA_NETHER;
        system.run(() => {
            if (!player.isValid) return;
            const inNether = player.dimension.id === BETA_NETHER;
            if (inNether || leftNether || active.has(player.id)) {
                setOverlay(player, inNether && optedIn.has(player.id));
            }
        });
    });
    world.afterEvents.playerSpawn.subscribe(({ player }) => {
        system.run(() => {
            if (player.isValid && (player.dimension.id === BETA_NETHER || active.has(player.id))) {
                setOverlay(player, player.dimension.id === BETA_NETHER && optedIn.has(player.id));
            }
        });
    });
    system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
        if (id !== "goldenrock:nether_light" || !(sourceEntity instanceof Player) ||
            sourceEntity.dimension.id !== BETA_NETHER || (message !== "on" && message !== "off")) return;
        if (message === "on") optedIn.add(sourceEntity.id);
        else optedIn.delete(sourceEntity.id);
        setOverlay(sourceEntity, message === "on");
    });
    world.afterEvents.playerLeave.subscribe(({ playerId }) => {
        active.delete(playerId);
        optedIn.delete(playerId);
    });
}
