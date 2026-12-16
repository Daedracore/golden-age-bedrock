import { system, world } from "@minecraft/server";
import { eventBus } from "../core/eventBus.js";

const CONFIG = Object.freeze({
    VERSION: "5.16",
    DELAY_TICKS: 70
});

const welcomed = new Set<string>();

eventBus.onPlayerSpawn((ev) => {
    if (!ev.initialSpawn) return;

    const player = ev.player;
    if (welcomed.has(player.id)) return;

    welcomed.add(player.id);

    system.runTimeout(() => {
        if (!player.isValid) return;
        const range = world.getDimension("overworld").heightRange;
        player.sendMessage(`§eGolden Age §r(v${CONFIG.VERSION}) | seed ${world.seed} | Y ${range.min} to ${range.max - 1}`);
    }, CONFIG.DELAY_TICKS);
});

eventBus.onPlayerLeave((event) => {
    welcomed.delete(event.playerId);
});
