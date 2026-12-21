"""Names and stable, isolated pack identities for new-world Nether previews."""

import os
from uuid import UUID, uuid5

# Separate from the retail pack stack so an import cannot update an existing
# Goldenrock save’s active pack or claim its world dynamic properties.
PREVIEW_NAMESPACE = UUID("2816c9da-5a8f-4a2f-a98b-9c6f7d1ea985")
PREVIEW_LABEL = "Nether Preview (Arrival and Lighting)"


def preview_enabled():
    return os.environ.get("GOLDENROCK_NETHER_PREVIEW") == "1"


def preview_pack_identity(manifest):
    """Give every manifest header/module an ID stable across preview revisions."""
    for entry in [manifest["header"], *manifest["modules"]]:
        entry["uuid"] = str(uuid5(PREVIEW_NAMESPACE, entry["uuid"]))
