import { InputPermissionCategory, system, world, type Player } from "@minecraft/server";

const pendingKey = "goldenrock:portal_input_restore_v1";
const category = InputPermissionCategory.Movement;
const active = new Set<string>();

function restoreMovement(player: Player, attempts = 6) {
    if (active.has(player.id)) return;
    if (!player.isValid) {
        if (attempts > 0) system.run(() => restoreMovement(player, attempts - 1));
        return;
    }
    try {
        if (player.getDynamicProperty(pendingKey) !== true) return;
        player.inputPermissions.setPermissionCategory(category, true);
        player.setDynamicProperty(pendingKey, undefined);
    } catch (error) {
        if (attempts > 0) system.run(() => restoreMovement(player, attempts - 1));
        else console.warn("Goldenrock could not restore portal movement: " + String(error));
    }
}

export async function withPortalMovementLock(player: Player, finish: () => Promise<void>) {
    let held = false;
    try {
        if (player.inputPermissions.isPermissionCategoryEnabled(category)) {
            player.setDynamicProperty(pendingKey, true);
            active.add(player.id);
            held = true;
            player.inputPermissions.setPermissionCategory(category, false);
        }
    } catch (error) {
        console.warn("Goldenrock could not pause input for the portal fade: " + String(error));
    }
    try {
        await finish();
    } finally {
        if (held) {
            active.delete(player.id);
            restoreMovement(player);
        }
    }
}

export function startPortalMovementRecovery() {
    world.afterEvents.playerSpawn.subscribe(({ player }) => {
        system.run(() => restoreMovement(player));
    });
}
