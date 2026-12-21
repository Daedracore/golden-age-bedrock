import { world, system, Player } from "@minecraft/server";
import { runCatching } from "../../core/errorReporter.js";
import { BETA_NETHER } from "./portal-routing.js";

const PRESETS = new Map<string, string>([
    ["off", "_n0"], ["on", "_n1"],
    ["original", "_n1"],
    ["warm", "_n2"],
    ["rich", "_n3"],
    ["strong", "_n4"],
    ["extreme", "_n5"],
]);
const selected = new Map<string, string>();
const active = new Set<string>();

function setOverlay(player: Player, token: string) {
    if (token === "_n0") active.delete(player.id);
    else active.add(player.id);
    runCatching({ system: "netherVisualLab", operation: "writeOverlay", target: player.id }, () => {
        player.onScreenDisplay.setTitle(token, { fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0 });
    });
}

export function installNetherVisualLab() {
    world.afterEvents.playerDimensionChange.subscribe(({ player, fromDimension }) => {
        const leftNether = fromDimension.id === BETA_NETHER;
        system.run(() => {
            if (!player.isValid) return;
            const inNether = player.dimension.id === BETA_NETHER;
            if (inNether || leftNether || active.has(player.id)) {
                setOverlay(player, inNether ? (selected.get(player.id) ?? "_n0") : "_n0");
            }
        });
    });
    world.afterEvents.playerSpawn.subscribe(({ player }) => {
        system.run(() => {
            if (!player.isValid) return;
            const inNether = player.dimension.id === BETA_NETHER;
            if (inNether || active.has(player.id)) {
                setOverlay(player, inNether ? (selected.get(player.id) ?? "_n0") : "_n0");
            }
        });
    });
    system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
        if (id !== "goldenrock:nether_light" || !(sourceEntity instanceof Player) ||
            sourceEntity.dimension.id !== BETA_NETHER) return;
        const preset = message.trim().toLowerCase();
        const token = PRESETS.get(preset);
        if (!token) {
            sourceEntity.onScreenDisplay.setActionBar("Nether light: off | original | warm | rich | strong | extreme");
            return;
        }
        if (token === "_n0") selected.delete(sourceEntity.id);
        else selected.set(sourceEntity.id, token);
        setOverlay(sourceEntity, token);
        sourceEntity.onScreenDisplay.setActionBar("Nether light: " + (preset === "on" ? "original" : preset));
    });
    world.afterEvents.playerLeave.subscribe(({ playerId }) => {
        active.delete(playerId);
        selected.delete(playerId);
    });
}
