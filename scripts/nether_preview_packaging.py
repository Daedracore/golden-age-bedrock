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

# The public label is independent of Bedrock's monotonically increasing pack
# versions. Do not downgrade installed packs sharing these retail identities.
RELEASE_VERSIONS = {"v1.0.0": (5, 21, 0)}
RETAIL_IDS = {
    "BP": "14aefa1b-64d3-4b68-9806-639ceb8633bc",
    "RP": "cf3b3c42-a87f-4f5f-bf13-a09ae2a8b9e1",
}


def release_version():
    label = os.environ.get("GOLDENROCK_RELEASE_VERSION")
    if label is None:
        return None
    if preview_enabled():
        raise ValueError("Release and Nether preview packaging are mutually exclusive")
    if label not in RELEASE_VERSIONS:
        raise ValueError(f"No retail Bedrock pack version assigned to {label!r}")
    return label, list(RELEASE_VERSIONS[label])


def pack_archive_name(kind):
    """Use branded inner package files for the retail release."""
    prefix = "Goldenrock" if release_version() else "Golden-Age"
    return f"{prefix}-{kind}.mcpack"
