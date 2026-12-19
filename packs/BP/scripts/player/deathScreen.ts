import { ActionFormData, uiManager } from "@minecraft/server-ui";
import type { ActionFormResponse } from "@minecraft/server-ui";
import type { Player } from "@minecraft/server";
import { eventBus } from "../core/eventBus.js";
import { reportError } from "../core/errorReporter.js";

export const DEATH_SCREEN_COPY = Object.freeze({
    title: "Game over!",
    body: "Score: &e0",
    respawnButton: "Respawn",
    titleMenuButton: "Title menu"
});

export interface DeathScreenHandlers {
    onRespawn: (player: Player) => void;
    onTitleMenu: (player: Player) => void;
}

const pendingScreens = new Map<string, number>();
let showSequence = 0;

export function isDeathScreenPending(playerId: string): boolean {
    return pendingScreens.has(playerId);
}

// Generation-guarded: a form resolving after a re-death, leave or respawn belongs to a screen nobody is looking at.
function releasePendingScreen(playerId: string, generation: number): boolean {
    if (pendingScreens.get(playerId) !== generation) return false;
    pendingScreens.delete(playerId);
    return true;
}

function applyScreenResponse(
    player: Player,
    playerId: string,
    generation: number,
    handlers: DeathScreenHandlers,
    response: ActionFormResponse
): void {
    if (!releasePendingScreen(playerId, generation)) return;
    if (response.canceled || !player.isValid) return;

    if (response.selection === 0) handlers.onRespawn(player);
    else if (response.selection === 1) handlers.onTitleMenu(player);
}

function reportScreenFailure(playerId: string, name: string, generation: number, error: unknown): void {
    if (!releasePendingScreen(playerId, generation)) return;
    reportError({ system: "deathScreen", operation: "show", target: name }, error);
}

export function showDeathScreen(player: Player, handlers: DeathScreenHandlers): void {
    if (!player.isValid) return;
    const { id: playerId, name } = player;
    if (pendingScreens.has(playerId)) return;

    const generation = ++showSequence;
    pendingScreens.set(playerId, generation);

    const form = new ActionFormData()
        .title(DEATH_SCREEN_COPY.title)
        .body(DEATH_SCREEN_COPY.body)
        .button(DEATH_SCREEN_COPY.respawnButton)
        .button(DEATH_SCREEN_COPY.titleMenuButton);

    form.show(player)
        .then((response) => applyScreenResponse(player, playerId, generation, handlers, response))
        .catch((e) => reportScreenFailure(playerId, name, generation, e));
}

export function dismissDeathScreen(player: Player): void {
    const { id: playerId } = player;
    pendingScreens.delete(playerId);
    if (!player.isValid) return;
    const { name } = player;

    try {
        uiManager.closeAllForms(player);
    } catch (e) {
        reportError({ system: "deathScreen", operation: "dismiss", target: name }, e);
    }
}

eventBus.onPlayerLeave((ev) => {
    pendingScreens.delete(ev.playerId);
});

