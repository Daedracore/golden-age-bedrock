"""Names and stable, isolated pack identities for new-world Nether previews."""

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
