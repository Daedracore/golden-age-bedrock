// Pure reciprocal table and strict, versioned storage codec.
import { BETA_NETHER, BETA_OVERWORLD, sameFrame, type KnownPortalEndpoint, type PortalDimension, type PortalFrame } from "./portal-routing.js";

export const PORTAL_LINKS_MAX_BYTES = 30_000;
type Link = Readonly<{ overworld: PortalFrame; nether: PortalFrame }>;
type RecordShape = Record<string, unknown>;

function record(value: unknown): value is RecordShape {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function validatedFrame(input: unknown): PortalFrame {
  if (!record(input) ||
      (input.dimension !== BETA_OVERWORLD && input.dimension !== BETA_NETHER) ||
      (input.axis !== "x" && input.axis !== "z") || !record(input.origin)) {
    throw new Error("Invalid portal frame");
  }
  const { x, y, z } = input.origin;
  if (!integer(x) || !integer(y) || !integer(z) || y < 1 || y > 124) {
    throw new Error("Invalid portal coordinates");
  }
  return Object.freeze({
    dimension: input.dimension,
    origin: Object.freeze({ x, y, z }),
    axis: input.axis,
  });
}

function originKey(frame: PortalFrame) {
  const { x, y, z } = frame.origin;
  return frame.dimension + ":" + x + "," + y + "," + z;
}
function canonicalLink(a: PortalFrame, b: PortalFrame): Link {
  if (a.dimension === b.dimension) throw new Error("Portal endpoints must be in different Beta dimensions");
  return a.dimension === BETA_OVERWORLD ? { overworld: a, nether: b } : { overworld: b, nether: a };
}

export class PortalLinks {
  private readonly byOrigin = new Map<string, Link>();

  private insert(link: Link) {
    const { overworld, nether } = link;
    const a = originKey(overworld), b = originKey(nether);
    if (this.byOrigin.has(a) || this.byOrigin.has(b)) throw new Error("Portal is already linked");
    this.byOrigin.set(a, link);
    this.byOrigin.set(b, link);
  }

  static decode(raw: unknown): PortalLinks {
    const table = new PortalLinks();
    if (raw === undefined) return table;
    if (typeof raw !== "string" || raw.length > PORTAL_LINKS_MAX_BYTES) throw new Error("Invalid portal link storage");
    let payload: unknown;
    try { payload = JSON.parse(raw); }
    catch { throw new Error("Malformed portal link JSON"); }
    if (!record(payload) || payload.version !== 1 || !Array.isArray(payload.links)) {
      throw new Error("Invalid portal link storage schema");
    }
    for (const link of payload.links) {
      if (!record(link)) throw new Error("Invalid portal link");
      const overworld = validatedFrame(link.overworld), nether = validatedFrame(link.nether);
      if (overworld.dimension !== BETA_OVERWORLD || nether.dimension !== BETA_NETHER) {
        throw new Error("Portal link endpoints are out of order");
      }
      table.insert({ overworld, nether });
    }
    return table;
  }

  encode(): string {
    const links = [...new Set(this.byOrigin.values())];
    links.sort((a, b) => {
      const ak = originKey(a.overworld), bk = originKey(b.overworld);
      return ak < bk ? -1 : ak > bk ? 1 : 0;
    });
    const raw = JSON.stringify({ version: 1, links });
    // The schema serializes only numeric coordinates, fixed ASCII IDs and enums.
    if (raw.length > PORTAL_LINKS_MAX_BYTES) throw new Error("Portal link table is at capacity");
    return raw;
  }

  partner(source: PortalFrame): PortalFrame | undefined {
    const pair = this.byOrigin.get(originKey(source));
    if (!pair) return undefined;
    if (sameFrame(source, pair.overworld)) return pair.nether;
    return sameFrame(source, pair.nether) ? pair.overworld : undefined;
  }

  endpoints(dimension: PortalDimension): readonly KnownPortalEndpoint[] {
    return [...new Set(this.byOrigin.values())].map(({ overworld, nether }) => dimension === BETA_NETHER
      ? Object.freeze({ frame: nether, opposite: overworld })
      : Object.freeze({ frame: overworld, opposite: nether }));
  }

  replaceEndpoint(expected: PortalFrame, retained: PortalFrame, replacement: PortalFrame): boolean {
    const old = validatedFrame(expected), keep = validatedFrame(retained), next = validatedFrame(replacement);
    if (old.dimension !== next.dimension || keep.dimension === next.dimension || sameFrame(old, next)) return false;
    const match = this.partner(old);
    if (!match || !sameFrame(match, keep)) return false;
    const newKey = originKey(next);
    if (newKey !== originKey(old) && this.byOrigin.has(newKey)) return false;
    this.unlink(old);
    this.insert(canonicalLink(next, keep));
    return true;
  }

  pair(a: PortalFrame, b: PortalFrame): boolean {
    const from = validatedFrame(a), to = validatedFrame(b);
    const existing = this.partner(from);
    if (existing && sameFrame(existing, to)) return false;
    this.insert(canonicalLink(from, to));
    return true;
  }

  unlink(frame: PortalFrame): boolean {
    const link = this.byOrigin.get(originKey(frame));
    if (!link || !this.partner(frame)) return false;
    this.byOrigin.delete(originKey(link.overworld));
    this.byOrigin.delete(originKey(link.nether));
    return true;
  }
}