import type { GridPoint, PortalFrame as FrameGeometry } from "./portal-frame.js";

export const BETA_OVERWORLD = "goldenrock:beta_live";
export const BETA_NETHER = "goldenrock:beta_nether";
const NETHER_SCALE = 8;

export type PortalDimension = typeof BETA_OVERWORLD | typeof BETA_NETHER;
export type BlockPosition = GridPoint;
export type PortalFrame = FrameGeometry & Readonly<{ dimension: PortalDimension }>;

// An occupied, usable frame keeps its reciprocal partner.
export type ValidatedDestination = Readonly<{
  frame: PortalFrame;
  linkedTo?: PortalFrame;
}>;

export type PortalDestination =
  | Readonly<{ kind: "reuse"; frame: PortalFrame }>
  | Readonly<{ kind: "find-safe-site"; dimension: PortalDimension; near: BlockPosition }>;

export function portalDestinationHint(source: PortalFrame) {
  const { x, y, z } = source.origin;
  if (source.dimension === BETA_OVERWORLD) {
    return {
      dimension: BETA_NETHER,
      near: { x: Math.floor(x / NETHER_SCALE), y, z: Math.floor(z / NETHER_SCALE) },
    } as const;
  }
  return {
    dimension: BETA_OVERWORLD,
    near: { x: x * NETHER_SCALE, y, z: z * NETHER_SCALE },
  } as const;
}

export function sameFrame(a: PortalFrame, b: PortalFrame): boolean {
  return a.dimension === b.dimension && a.axis === b.axis &&
    a.origin.x === b.origin.x && a.origin.y === b.origin.y && a.origin.z === b.origin.z;
}

function byDistanceThenPosition(a: PortalFrame, b: PortalFrame, center: BlockPosition): number {
  const distance = ({ x, y, z }: BlockPosition) =>
    (x - center.x) ** 2 + (y - center.y) ** 2 + (z - center.z) ** 2;
  return distance(a.origin) - distance(b.origin) ||
    a.origin.x - b.origin.x || a.origin.y - b.origin.y || a.origin.z - b.origin.z ||
    (a.axis === b.axis ? 0 : a.axis === "x" ? -1 : 1);
}

// A valid reciprocal link wins; otherwise prefer the closest unclaimed frame.
export function choosePortalDestination(
  source: PortalFrame,
  candidates: ReadonlyArray<ValidatedDestination>,
  searchRadius: number,
): PortalDestination {
  if (!Number.isInteger(searchRadius) || searchRadius < 0) {
    throw new RangeError("Portal search radius must be a non-negative integer");
  }
  const { dimension, near } = portalDestinationHint(source);
  let partner: PortalFrame | undefined;
  let nearest: PortalFrame | undefined;
  for (const { frame, linkedTo } of candidates) {
    if (frame.dimension !== dimension) continue;
    if (linkedTo) {
      if (sameFrame(linkedTo, source) && (!partner || byDistanceThenPosition(frame, partner, near) < 0)) {
        partner = frame;
      }
      continue;
    }
    if (Math.abs(frame.origin.x - near.x) > searchRadius ||
        Math.abs(frame.origin.z - near.z) > searchRadius) continue;
    if (!nearest || byDistanceThenPosition(frame, nearest, near) < 0) nearest = frame;
  }
  const frame = partner ?? nearest;
  return frame ? { kind: "reuse", frame } : { kind: "find-safe-site", dimension, near };
}
export type KnownPortalEndpoint = Readonly<{ frame: PortalFrame; opposite: PortalFrame }>;
export type PortalFrameStatus = "valid" | "broken" | "unavailable";
export const REPAIR_HORIZONTAL_LIMIT = 8;
export const REPAIR_VERTICAL_LIMIT = 4;

/** A replacement is strictly local; ordinary portal discovery uses a different policy. */
export function localBrokenNetherEndpoint(
  source: PortalFrame,
  known: readonly KnownPortalEndpoint[],
  probe: (frame: PortalFrame) => PortalFrameStatus,
): KnownPortalEndpoint | undefined {
  if (source.dimension !== BETA_NETHER) return undefined;
  let replacement: KnownPortalEndpoint | undefined;
  for (const entry of known) {
    const { frame, opposite } = entry;
    if (frame.dimension !== BETA_NETHER || opposite.dimension !== BETA_OVERWORLD || sameFrame(frame, source)) continue;
    const dx = frame.origin.x - source.origin.x, dz = frame.origin.z - source.origin.z;
    if (dx * dx + dz * dz > REPAIR_HORIZONTAL_LIMIT ** 2 ||
        Math.abs(frame.origin.y - source.origin.y) > REPAIR_VERTICAL_LIMIT) continue;
    const status = probe(frame);
    // If a nearby candidate is unreadable, we cannot establish uniqueness.
    if (status === "unavailable") return undefined;
    if (status !== "broken") continue;
    if (replacement) return undefined;
    replacement = entry;
  }
  return replacement;
}
