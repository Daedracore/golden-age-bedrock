"""Names and stable, isolated pack identities for new-world Nether previews."""

import json
import os
from uuid import UUID, uuid5

# Separate from the retail pack stack so an import cannot update an existing
# Goldenrock save’s active pack or claim its world dynamic properties.
PREVIEW_NAMESPACE = UUID("7352707e-fbed-42f9-8275-bca49394a4ee")
PREVIEW_LABEL = "Nether Preview"


def preview_enabled():
    return os.environ.get("GOLDENROCK_NETHER_PREVIEW") == "1"


def preview_pack_identity(manifest):
    """Give every manifest header/module an ID stable across preview revisions."""
    for entry in [manifest["header"], *manifest["modules"]]:
        entry["uuid"] = str(uuid5(PREVIEW_NAMESPACE, entry["uuid"]))

# Explicitly opt-in to a research build; never enable this for the standard preview.
def apply_ambient_probe(files, manifest):
    if os.environ.get("GOLDENROCK_NETHER_AMBIENT_PROBE") != "1":
        return
    if not preview_enabled():
        raise ValueError("The ambient probe requires a disposable Nether preview")
    light = "lighting/beta_nether_light.json"
    data = json.loads(files[light])
    settings = data["minecraft:lighting_settings"]
    assert settings["description"]["identifier"] == "goldenrock:beta_nether_light"
    # Anchor at stock Bedrock Nether ambient, not Java's dimensionless brightness floor.
    settings["ambient"] = {"illuminance": 0.5, "color": "#FFFFFF"}
    files[light] = json.dumps(data, indent=2).encode()
    capabilities = manifest.setdefault("capabilities", [])
    if "pbr" not in capabilities:
        capabilities.append("pbr")
