import { prepareBetaOverworldPortalTerrain, selectedBetaTerrainSeed } from "../terrain/runtime.js";
import { createNetherRegionService } from "./nether-region.js";
import { installBetaPortalController } from "./portal-controller.js";
import { createBetaTransfer } from "./portal-transfer.js";
import { installBetaNetherRules } from "./world-rules.js";

const regions = createNetherRegionService(selectedBetaTerrainSeed, prepareBetaOverworldPortalTerrain);
installBetaPortalController(createBetaTransfer(regions.withRegion));
regions.startBackgroundStreaming();
installBetaNetherRules();
