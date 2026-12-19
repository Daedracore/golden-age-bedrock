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

/**
 * A null contact means the engine confirmed the player is outside an aperture;
 * skip this function entirely if the block could not be read.
 * While a transfer is in progress, do not sample contact. At completion keep
 * the lock until the player physically exits the destination aperture.
 */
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
