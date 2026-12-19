import { system, world, type Dimension, type Player } from "@minecraft/server";
import { lightPortal, readPortalFrame, type TransferPlayer } from "./portal-controller.js";
import { canBuildPortal, frameRim, portalSites, safeStandingPoint } from "./portal-landing.js";
import { BETA_NETHER, BETA_OVERWORLD, localBrokenNetherEndpoint, portalDestinationHint, sameFrame, type BlockPosition, type PortalDimension, type PortalFrame } from "./portal-routing.js";
import { createPortalStore, type FrameStatus } from "./world-portal-store.js";

const PORTAL_LINKS = "goldenrock:beta_nether_portal_links_v1";
const SEARCH_RADIUS = 19;

/** Hold the destination writable for the entire callback, after finishing its terrain. */
export type WithPortalRegion = <T>(
    dimension: PortalDimension,
    center: BlockPosition,
    work: (target: Dimension) => Promise<T>,
) => Promise<T>;

function blockAt(d: Dimension, p: BlockPosition) {
    try { return d.getBlock(p); }
    catch { return undefined; }
}

/** A single missing block does not prove that a frame spanning an unloaded chunk is broken. */
function readLoadedPortalFrame(d: Dimension, frame: PortalFrame): FrameStatus {
    for (const p of frameRim(frame)) {
        try { if (!d.isChunkLoaded(p) || !blockAt(d, p)) return "unavailable"; }
        catch { return "unavailable"; }
    }
    return readPortalFrame(d, frame);
}

function buildFrame(d: Dimension, frame: PortalFrame) {
    const read = (p: BlockPosition) => blockAt(d, p)?.typeId;
    if (!canBuildPortal(frame, read)) return false;
    const rim = Array.from(frameRim(frame), (p) => blockAt(d, p));
    if (!rim.every((block) => block !== undefined)) return false;
    const undo = rim.map((block) => block.permutation);
    try {
        for (const block of rim) block.setType("minecraft:obsidian");
        if (!lightPortal(d, frame)) throw new Error("Portal aperture refused generation");
        return true;
    } catch (error) {
        for (const [i, block] of rim.entries()) block.setPermutation(undo[i]);
        throw error;
    }
}

async function findSite(d: Dimension, hint: BlockPosition, keepSearching: () => boolean) {
    const read = (p: BlockPosition) => blockAt(d, p)?.typeId;
    let deadline = Date.now() + 4;
    for (const site of portalSites(hint, SEARCH_RADIUS)) {
        if (canBuildPortal(site, read)) return site;
        if (Date.now() >= deadline) {
            if (!keepSearching()) return undefined;
            await system.waitTicks(1);
            deadline = Date.now() + 4;
        }
    }
    return undefined;
}

async function arrive(player: Player, d: Dimension, frame: PortalFrame, inOrigin: () => boolean, beforeTeleport?: () => boolean) {
    if (!inOrigin()) return false;
    try {
        player.camera.fade({
            fadeColor: { red: 0, green: 0, blue: 0 },
            fadeTime: { fadeInTime: 0.2, holdTime: 0.5, fadeOutTime: 0.25 },
        });
        await system.waitTicks(4);
    } catch { /* Camera support is optional; safe arrival is not. */ }

    if (!inOrigin()) return false;
    if (readPortalFrame(d, frame) !== "valid") throw new Error("Portal frame is no longer intact");
    const adjacent = safeStandingPoint(frame, (p) => blockAt(d, p)?.typeId);
    // An intact original Overworld frame has an obsidian floor and a clear, non-solid aperture.
    const originalAperture = frame.dimension === BETA_OVERWORLD
        ? { x: frame.origin.x + 0.5, y: frame.origin.y, z: frame.origin.z + 0.5 }
        : undefined;
    const stand = adjacent ?? originalAperture;
    if (beforeTeleport && !beforeTeleport()) return false;
    if (!stand ||
        !player.tryTeleport(stand, { dimension: d, checkForBlocks: true })) {
        throw new Error("Portal landing is no longer safe");
    }
    return true;
}

export function createBetaTransfer(withRegion: WithPortalRegion): TransferPlayer {
    const links = createPortalStore(world, PORTAL_LINKS);
    // Serialize construction and linking. Recheck player contact after waiting.
    let tail: Promise<void> = Promise.resolve();

    return (player, source, inOrigin) => {
        const trip = tail.then(async () => {
            if (!inOrigin()) return;
            player.onScreenDisplay.setActionBar(
                source.dimension === BETA_OVERWORLD ? "Preparing the Beta Nether..." : "Preparing the Beta Overworld...",
            );
            const partner = links.lookup(source);
            let brokenPartner: PortalFrame | undefined;
            if (partner) {
                const reused = await withRegion(partner.dimension, partner.origin, async (d) => {
                    const result = links.inspect(source, (candidate) => readLoadedPortalFrame(d, candidate), true);
                    if (result.kind === "unavailable") throw new Error("Saved portal is temporarily unavailable");
                    if (result.kind === "broken") brokenPartner = partner;
                    if (result.kind !== "ready") return false;
                    await arrive(player, d, result.frame, inOrigin);
                    return true;
                });
                if (reused || !inOrigin()) return;
            }

            if (!partner && source.dimension === BETA_NETHER) {
                const nether = player.dimension;
                const probe = (old: PortalFrame) => readLoadedPortalFrame(nether, old);
                const previous = localBrokenNetherEndpoint(source, links.knownEndpoints(BETA_NETHER), probe);
                if (previous) {
                    const recovered = await withRegion(BETA_OVERWORLD, previous.opposite.origin, async (d) => {
                        if (!inOrigin() || readLoadedPortalFrame(d, previous.opposite) !== "valid") return false;
                        return arrive(player, d, previous.opposite, inOrigin, () =>
                            links.replaceEndpoint(previous.frame, previous.opposite, source, (entries) => {
                                const candidate = localBrokenNetherEndpoint(source, entries, probe);
                                return !!candidate && sameFrame(candidate.frame, previous.frame) &&
                                    sameFrame(candidate.opposite, previous.opposite) &&
                                    readLoadedPortalFrame(d, previous.opposite) === "valid";
                            }));
                    });
                    if (recovered || !inOrigin()) return;
                }
            }

            const target = portalDestinationHint(source);
            await withRegion(target.dimension, target.near, async (d) => {
                const site = await findSite(d, target.near, inOrigin);
                if (!inOrigin()) return;
                if (!site) throw new Error("No local dry portal site");
                const frame = { ...site, dimension: target.dimension };
                if (brokenPartner && readLoadedPortalFrame(d, brokenPartner) !== "broken") {
                    throw new Error("Saved portal was repaired or became unavailable");
                }
                if (!buildFrame(d, frame)) throw new Error("Portal site changed");
                if (brokenPartner) {
                    // Keep the saved pair if site search, building or replacement fails.
                    if (!sameFrame(brokenPartner, frame) &&
                        !links.replaceEndpoint(brokenPartner, source, frame, () => true)) {
                        throw new Error("Saved portal changed during replacement");
                    }
                } else links.connect(source, frame);
                await arrive(player, d, frame, inOrigin);
            });
        });
        tail = trip.catch(() => undefined);
        return trip;
    };
}