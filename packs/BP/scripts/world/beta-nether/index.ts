import { installNetherVisualLab } from "./nether-visual-lab.js";
import { world } from "@minecraft/server";
import { prepareBetaOverworldPortalTerrain, selectedBetaTerrainSeed } from "../terrain/runtime.js";
import { createNetherRegionService } from "./nether-region.js";
import { installBetaPortalController } from "./portal-controller.js";
import { createBetaTransfer } from "./portal-transfer.js";
import { createPortalCatalog } from "./portal-catalog.js";
import { installBetaNetherRules } from "./world-rules.js";
import { BETA_NETHER, BETA_OVERWORLD, portalDestinationFromPoint, type PortalFrame } from "./portal-routing.js";

const regions = createNetherRegionService(selectedBetaTerrainSeed, prepareBetaOverworldPortalTerrain);
const catalog = createPortalCatalog(world);
let warming = false;
function warmPortal(frame: PortalFrame) {
    if (warming || frame.dimension !== BETA_OVERWORLD) return;
    const entry = { x: frame.origin.x + 0.5, y: frame.origin.y, z: frame.origin.z + 0.5 };
    const { near } = portalDestinationFromPoint(frame.dimension, entry);
    if (regions.progress(near, 1) === 9 || catalog.nearby(BETA_NETHER, near, 128).length > 0) return;
    warming = true;
    void regions.withRegion(BETA_NETHER, near, () => Promise.resolve()).then(() => {
        regions.warmPopulation(near);
    }).catch((error: unknown) => {
        console.warn("Goldenrock portal ignition preload: " + String(error));
    }).finally(() => { warming = false; });
}
installBetaPortalController(
    createBetaTransfer(regions.withRegion, catalog, regions.prepareArrival, regions.progress),
    catalog.remember, warmPortal,
);
regions.startBackgroundStreaming();
installBetaNetherRules();

installNetherVisualLab();
