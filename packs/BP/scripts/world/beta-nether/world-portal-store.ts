// Bedrock boundary: all saves/updates are synchronous and contain both ends.
import { PortalLinks } from "./portal-links.js";
import { type KnownPortalEndpoint, type PortalDimension, type PortalFrame, type PortalFrameStatus } from "./portal-routing.js";

export interface WorldPropertyStorage {
  getDynamicProperty(key: string): unknown;
  setDynamicProperty(key: string, value: string): void;
}

export type FrameStatus = PortalFrameStatus;
export type LinkStatus =
  | Readonly<{ kind: "ready"; frame: PortalFrame }>
  | Readonly<{ kind: "missing" | "broken" | "unavailable" }>;

export function createPortalStore(storage: WorldPropertyStorage, key: string) {
  const read = () => PortalLinks.decode(storage.getDynamicProperty(key));
  const save = (links: PortalLinks) => storage.setDynamicProperty(key, links.encode());
  return {
    // For reserving the target chunk only. A route calls inspect before travel.
    lookup: (source: PortalFrame) => read().partner(source),
    knownEndpoints: (dimension: PortalDimension) => read().endpoints(dimension),

    // No awaits: reread saved links and verify all world conditions in the
    // same turn as the single reciprocal save. Failed checks leave it intact.
    replaceEndpoint(expected: PortalFrame, retained: PortalFrame, replacement: PortalFrame,
      stillEligible: (entries: readonly KnownPortalEndpoint[]) => boolean) {
      const current = read();
      const entries = current.endpoints(expected.dimension);
      if (!stillEligible(entries) || !current.replaceEndpoint(expected, retained, replacement)) return false;
      save(current);
      return true;
    },

    connect(a: PortalFrame, b: PortalFrame) {
      const links = read();
      if (links.pair(a, b)) save(links);
    },

    inspect(source: PortalFrame, probe: (endpoint: PortalFrame) => FrameStatus, retainBroken = false): LinkStatus {
      const links = read();
      const destination = links.partner(source);
      if (!destination) return { kind: "missing" };
      // Drop the pair only when its loaded counterpart is definitively broken.
      const status = probe(destination);
      if (status === "unavailable") return { kind: status };
      if (status === "broken") {
        if (!retainBroken) {
          links.unlink(source);
          save(links);
        }
        return { kind: status };
      }
      return { kind: "ready", frame: destination };
    },
  };
}