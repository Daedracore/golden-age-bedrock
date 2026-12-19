/** A single player's per-tick portal contact. The engine adapter owns travel. */

export type PortalContact =
    | { readonly kind: "clear" }
    | { readonly kind: "dwelling"; readonly frameKey: string; readonly since: number }
    | { readonly kind: "locked" };

export type ContactStep = Readonly<{
    state: PortalContact;
    travel: boolean;
}>;

export const CLEAR: PortalContact = { kind: "clear" };

// Sample only confirmed contacts; after transfer the lock lasts until the player exits.
export function advancePortalContact(
    state: PortalContact,
    frameKey: string | null,
    tick: number,
    dwellTicks: number,
): ContactStep {
    if (frameKey === null) return { state: CLEAR, travel: false };
    if (state.kind === "locked") return { state, travel: false };
    if (state.kind !== "dwelling" || state.frameKey !== frameKey) {
        if (dwellTicks <= 0) return { state: { kind: "locked" }, travel: true };
        return { state: { kind: "dwelling", frameKey, since: tick }, travel: false };
    }
    if (tick - state.since < dwellTicks) return { state, travel: false };
    return { state: { kind: "locked" }, travel: true };
}
