import { startPortalMovementRecovery } from "./portal-movement-lock.js";
import { world } from "@minecraft/server";
import { prepareBetaOverworldPortalTerrain, selectedBetaTerrainSeed } from "../terrain/runtime.js";
import { createNetherRegionService } from "./nether-region.js";
import { installBetaPortalController } from "./portal-controller.js";
import { createBetaTransfer } from "./portal-transfer.js";
import { createPortalCatalog } from "./portal-catalog.js";
import { installBetaNetherRules } from "./world-rules.js";

const regions = createNetherRegionService(selectedBetaTerrainSeed, prepareBetaOverworldPortalTerrain);
const catalog = createPortalCatalog(world);
installBetaPortalController(createBetaTransfer(regions.withRegion, catalog), catalog.remember);
regions.startBackgroundStreaming();
installBetaNetherRules();

startPortalMovementRecovery();
