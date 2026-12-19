// Bedrock boundary: all saves/updates are synchronous and contain both ends.
import { PortalLinks } from "./portal-links.js";
import { type PortalFrame } from "./portal-routing.js";

export interface WorldPropertyStorage {
  getDynamicProperty(key: string): unknown;
  setDynamicProperty(key: string, value: string): void;
}

export type FrameStatus = "valid" | "broken" | "unavailable";
export type LinkStatus =
  | Readonly<{ kind: "ready"; frame: PortalFrame }>
  | Readonly<{ kind: "missing" | "broken" | "unavailable" }>;

export function createPortalStore(storage: WorldPropertyStorage, key: string) {
  const read = () => PortalLinks.decode(storage.getDynamicProperty(key));
  const save = (links: PortalLinks) => storage.setDynamicProperty(key, links.encode());
  return {
    // For reserving the target chunk only. A route calls inspect before travel.
    lookup: (source: PortalFrame) => read().partner(source),

    connect(a: PortalFrame, b: PortalFrame) {
      const links = read();
      if (links.pair(a, b)) save(links);
    },

    inspect(source: PortalFrame, probe: (endpoint: PortalFrame) => FrameStatus): LinkStatus {
      const links = read();
      const destination = links.partner(source);
      if (!destination) return { kind: "missing" };
      // A chunk may be unloaded. Never remove a persisted link on missing
      // block information; only a positively loaded, broken frame is stale.
      const status = probe(destination);
      if (status === "unavailable") return { kind: status };
      if (status === "broken") {
        links.unlink(source);
        save(links);
        return { kind: status };
      }
      return { kind: "ready", frame: destination };
    },
  };
}
