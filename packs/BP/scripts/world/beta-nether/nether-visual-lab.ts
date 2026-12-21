import { world, system, Player } from "@minecraft/server";
import { runCatching } from "../../core/errorReporter.js";
import { BETA_NETHER } from "./portal-routing.js";

const DEFAULT_OVERLAY = "_n2";
const OFF_OVERLAY = "_n0";

const PRESETS = new Map<string, string>([
    ["off", OFF_OVERLAY], ["on", DEFAULT_OVERLAY],
    ["original", "_n1"],
    ["warm", DEFAULT_OVERLAY],
    ["rich", "_n3"],
    ["strong", "_n4"],
    ["extreme", "_n5"],
]);
const selected = new Map<string, string>();
const active = new Set<string>();

function setOverlay(player: Player, token: string) {
    if (token === OFF_OVERLAY) active.delete(player.id);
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
                setOverlay(player, inNether ? (selected.get(player.id) ?? DEFAULT_OVERLAY) : OFF_OVERLAY);
            }
        });
    });
    world.afterEvents.playerSpawn.subscribe(({ player }) => {
        system.run(() => {
            if (!player.isValid) return;
            const inNether = player.dimension.id === BETA_NETHER;
            if (inNether || active.has(player.id)) {
                setOverlay(player, inNether ? (selected.get(player.id) ?? DEFAULT_OVERLAY) : OFF_OVERLAY);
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
        selected.set(sourceEntity.id, token);
        setOverlay(sourceEntity, token);
        sourceEntity.onScreenDisplay.setActionBar("Nether light: " + (preset === "on" ? "warm" : preset));
    });
    world.afterEvents.playerLeave.subscribe(({ playerId }) => {
        active.delete(playerId);
        selected.delete(playerId);
    });
}
